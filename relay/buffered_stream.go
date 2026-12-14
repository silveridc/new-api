package relay

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/MoeForge/moego/ojson"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/relay/channel"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relay/requestplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/relayconvert"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

// Apply the model policy after conversion and channel overrides, so the egress
// checks see the actual wire body. Pass-through requests never enter this path.
func prepareTextEgress(c *gin.Context, info *relaycommon.RelayInfo, converted any, body []byte) ([]byte, *types.NewAPIError) {
	// Some non-streaming endpoints share a DTO with chat or Responses.
	textEndpoint := info.RelayMode == relayconstant.RelayModeChatCompletions ||
		info.RelayMode == relayconstant.RelayModeResponses || info.RelayFormat == types.RelayFormatClaude
	if !textEndpoint || info.IsStream || !common.GetContextKeyBool(c, constant.ContextKeyPseudoNonStream) {
		return body, requestplugin.Egress(c, info, body)
	}
	format, _ := relaycommon.GuessRelayFormatFromRequest(converted)
	switch format {
	case types.RelayFormatOpenAI, types.RelayFormatOpenAIResponses, types.RelayFormatClaude:
		doc := ojson.NewDoc(body)
		if err := relaycommon.SetJSONMember(doc, "", "stream", true); err != nil {
			return nil, newConvertRequestFailedError(c, info, err)
		}
		if format == types.RelayFormatOpenAI && info.SupportStreamOptions && constant.ForceStreamOption {
			if err := relaycommon.SetJSONMember(doc, "stream_options", "include_usage", true); err != nil {
				return nil, newConvertRequestFailedError(c, info, err)
			}
		}
		body = doc.Bytes()
		info.BufferedStreamFormat = format
	}
	return body, requestplugin.Egress(c, info, body)
}

// Re-enter the normal non-streaming response path before protocol conversion,
// tool accounting and settlement. No bytes have been sent if buffering fails.
func doTextRequest(c *gin.Context, info *relaycommon.RelayInfo, adaptor channel.Adaptor, body io.Reader) (*http.Response, *types.NewAPIError) {
	result, err := adaptor.DoRequest(c, info, body)
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusInternalServerError)
	}
	if result == nil {
		return nil, nil // Some non-HTTP adaptors perform the request in DoResponse.
	}
	resp := result.(*http.Response)
	if resp.StatusCode != http.StatusOK {
		apiErr := service.RelayErrorHandler(c.Request.Context(), resp, false)
		service.ResetStatusCode(apiErr, c.GetString("status_code_mapping"))
		return nil, apiErr
	}
	if !info.HasChannelMeta() || info.BufferedStreamFormat == "" || strings.Contains(strings.ToLower(resp.Header.Get("Content-Type")), "application/json") {
		return resp, nil
	}
	payload, err := bufferTextStream(c, info, resp)
	if err != nil {
		return nil, types.NewOpenAIError(err, types.ErrorCodeBadResponseBody, http.StatusBadGateway)
	}
	resp.Body = io.NopCloser(bytes.NewReader(payload))
	resp.ContentLength = int64(len(payload))
	resp.TransferEncoding = nil
	resp.Header.Del("Content-Length")
	resp.Header.Del("Content-Encoding")
	resp.Header.Del("Transfer-Encoding")
	resp.Header.Set("Content-Type", "application/json")
	return resp, nil
}

type bufferedTextStream interface {
	add([]byte) (bool, error)
	result() ([]byte, error)
}

func bufferTextStream(c *gin.Context, info *relaycommon.RelayInfo, resp *http.Response) ([]byte, error) {
	var stream bufferedTextStream
	switch info.BufferedStreamFormat {
	case types.RelayFormatOpenAI:
		stream = &bufferedChat{}
	case types.RelayFormatClaude:
		stream = &bufferedClaude{}
	case types.RelayFormatOpenAIResponses:
		stream = &bufferedResponses{info: info, output: relayconvert.NewResponsesBufferedAccumulator()}
	default:
		service.CloseResponseBodyGracefully(resp)
		return nil, errors.New("unsupported buffered stream format")
	}
	helper.StreamScannerHandler(c, resp, info, func(data string, sr *helper.StreamResult) {
		done, err := stream.add(common.StringToByteSlice(data))
		if err != nil {
			sr.Stop(err)
		} else if done {
			sr.Done()
		}
	}, helper.WithBufferedStream())
	status := info.StreamStatus
	status.RequireTerminal()
	if status.HasErrors() || !status.IsNormalEnd() {
		return nil, errors.New("upstream stream failed before a complete response was received")
	}
	payload, err := stream.result()
	if err != nil {
		return nil, err
	}
	status.MarkCompleted()
	return payload, nil
}

type bufferedResponses struct {
	info   *relaycommon.RelayInfo
	output *relayconvert.ResponsesBufferedAccumulator
	final  []byte
}

func (b *bufferedResponses) add(data []byte) (bool, error) {
	var event dto.ResponsesStreamResponse
	if err := common.Unmarshal(data, &event); err != nil {
		return false, err
	}
	service.ObserveResponsesOutcome(b.info, &event)
	if b.info.StreamStatus.ResponseFailed() || b.info.StreamStatus.ResponseOutcome() == string(relaycommon.ResponseOutcomeCancelled) {
		return false, errors.New("upstream Responses request failed")
	}
	switch event.Type {
	case "response.completed", "response.done", "response.incomplete":
		if event.Response == nil || event.Response.GetOpenAIError() != nil {
			return false, errors.New("missing or invalid terminal response")
		}
		// Keep the original JSON, including provider-specific metadata and usage.
		doc := ojson.NewDoc([]byte(ojson.GetBytes(data, "response").Raw))
		if len(event.Response.Output) == 0 {
			if err := doc.Set("output", b.output.BuildOutput()); err != nil {
				return false, err
			}
		}
		if event.Type == "response.incomplete" && len(event.Response.Status) == 0 {
			if err := doc.Set("status", "incomplete"); err != nil {
				return false, err
			}
		}
		b.final = doc.Bytes()
		return true, nil
	default:
		b.output.ProcessEvent(&event)
		return false, nil
	}
}

func (b *bufferedResponses) result() ([]byte, error) {
	if b.final == nil {
		return nil, errors.New("Responses stream ended without a terminal response")
	}
	return b.final, nil
}
