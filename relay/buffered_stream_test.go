package relay

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/MoeForge/moego/ojson"
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const bufferedResponsesSSE = `data: {"type":"response.output_text.delta","item_id":"msg_1","output_index":0,"content_index":0,"delta":"ok"}

data: {"type":"response.completed","response":{"id":"resp_1","model":"gpt-4o","object":"response","status":"completed","error":null,"metadata":{"source":"test"},"output":[],"usage":{"input_tokens":3,"output_tokens":2,"total_tokens":5}}}

`

func TestPseudoNonStreamRelay(t *testing.T) {
	oldOption := constant.ForceStreamOption
	constant.ForceStreamOption = true
	t.Cleanup(func() { constant.ForceStreamOption = oldOption })
	chat := &dto.GeneralOpenAIRequest{Model: "gpt-4o", Messages: []dto.Message{{Role: "user", Content: "hi"}}}
	claude := &dto.ClaudeRequest{Model: "gpt-4o", Messages: []dto.ClaudeMessage{{Role: "user", Content: "hi"}}}
	for _, tc := range []struct {
		name, path   string
		channelType  int
		format       types.RelayFormat
		request      dto.Request
		viaResponses bool
		events       string
		want         map[string]string
	}{
		{"chat", "/v1/chat/completions", constant.ChannelTypeOpenAI, types.RelayFormatOpenAI, chat, false,
			`data: {"id":"chatcmpl_1","model":"gpt-4o","choices":[{"index":1,"delta":{"role":"assistant","content":"hi"}},{"index":0,"delta":{"role":"assistant","reasoning_content":"think","tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"add","arguments":"{\"x\":"}}]}}]}

data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"2}"}}]},"finish_reason":"tool_calls"},{"index":1,"delta":{"content":"!"},"finish_reason":"stop"}]}

data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":2,"total_tokens":5}}

data: [DONE]

`, map[string]string{"object": "chat.completion", "choices.1.message.content": "hi!", "choices.0.finish_reason": "tool_calls", "choices.0.message.reasoning_content": "think", "choices.0.message.tool_calls.0.function.arguments": `{"x":2}`}},
		{"claude", "/v1/messages", constant.ChannelTypeAnthropic, types.RelayFormatClaude, claude, false,
			`data: {"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"gpt-4o","content":[],"usage":{"input_tokens":3,"output_tokens":1}}}

data: {"type":"content_block_start","index":0,"content_block":{"type":"tool_use","id":"tool_1","name":"add","input":{}}}

data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"{\"x\":"}}

data: {"type":"content_block_delta","index":0,"delta":{"type":"input_json_delta","partial_json":"2}"}}

data: {"type":"content_block_stop","index":0}

data: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":2}}

data: {"type":"message_stop"}

`, map[string]string{"content.0.input.x": "2", "stop_reason": "tool_use", "usage.input_tokens": "3", "usage.output_tokens": "2"}},
		{"responses", "/v1/responses", constant.ChannelTypeNewAPI, types.RelayFormatOpenAIResponses, &dto.OpenAIResponsesRequest{Model: "gpt-4o", Input: []byte(`"hi"`)}, false, bufferedResponsesSSE, map[string]string{"metadata.source": "test", "output.0.content.0.text": "ok", "status": "completed"}},
		{"chat via responses", "/v1/chat/completions", constant.ChannelTypeSub2API, types.RelayFormatOpenAI, chat, true, bufferedResponsesSSE, map[string]string{"choices.0.message.content": "ok"}},
		{"claude via responses", "/v1/messages", constant.ChannelTypeNewAPI, types.RelayFormatClaude, claude, true, bufferedResponsesSSE, map[string]string{"content.0.text": "ok"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				body, err := io.ReadAll(r.Body)
				assert.NoError(t, err)
				path := tc.path
				if tc.viaResponses {
					path = "/v1/responses"
				}
				assert.Equal(t, path, r.URL.Path)
				assert.Equal(t, "text/event-stream", r.Header.Get("Accept"))
				assert.True(t, ojson.GetBytes(body, "stream").Bool())
				if path == "/v1/chat/completions" {
					assert.True(t, ojson.GetBytes(body, "stream_options.include_usage").Bool())
				} else {
					assert.False(t, ojson.GetBytes(body, "stream_options").Exists())
				}
				w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
				_, _ = io.WriteString(w, tc.events)
			}))
			defer server.Close()
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodPost, tc.path, nil)
			c.Request.Header.Set("Content-Type", "application/json")
			c.Request.Header.Set("Accept", "application/json")
			common.SetContextKey(c, constant.ContextKeyOriginalModel, "gpt-4o")
			common.SetContextKey(c, constant.ContextKeyChannelType, tc.channelType)
			common.SetContextKey(c, constant.ContextKeyChannelBaseUrl, server.URL)
			common.SetContextKey(c, constant.ContextKeyChannelKey, "test-key")
			common.SetContextKey(c, constant.ContextKeyPseudoNonStream, true)
			info, err := relaycommon.GenRelayInfo(c, tc.format, tc.request, nil)
			require.NoError(t, err)
			info.InitChannelMeta(c)
			adaptor := GetAdaptor(info.ApiType)
			require.NotNil(t, adaptor)
			adaptor.Init(info)
			var usage any
			var apiErr *types.NewAPIError
			if tc.viaResponses {
				usage, apiErr = textRequestViaResponses(c, info, adaptor, tc.request)
			} else {
				var body io.Reader
				if request, ok := tc.request.(*dto.OpenAIResponsesRequest); ok {
					var closer io.Closer
					adaptor, body, closer, apiErr = PrepareResponsesRequest(c, info, request)
					require.Nil(t, apiErr)
					defer closer.Close()
				} else {
					data, err := common.Marshal(tc.request)
					require.NoError(t, err)
					payload, apiErr := prepareTextEgress(c, info, tc.request, data)
					require.Nil(t, apiErr)
					body = bytes.NewReader(payload)
				}
				var resp *http.Response
				resp, apiErr = doTextRequest(c, info, adaptor, body)
				require.Nil(t, apiErr)
				require.NotNil(t, resp)
				assert.False(t, c.Writer.Written())
				assert.Equal(t, "application/json", resp.Header.Get("Content-Type"))
				usage, apiErr = adaptor.DoResponse(c, resp, info)
			}
			require.Nil(t, apiErr)
			require.IsType(t, &dto.Usage{}, usage)
			assert.Equal(t, 5, usage.(*dto.Usage).TotalTokens)
			assert.False(t, info.IsStream)
			assert.NotContains(t, recorder.Header().Get("Content-Type"), "text/event-stream")
			assert.NotContains(t, recorder.Body.String(), "data:")
			for path, want := range tc.want {
				assert.Equal(t, want, ojson.GetBytes(recorder.Body.Bytes(), path).String(), path)
			}
		})
	}
}

func TestPseudoNonStreamRejectsPartialOutput(t *testing.T) {
	for _, tc := range []struct {
		name   string
		format types.RelayFormat
		events string
	}{
		{"partial chat", types.RelayFormatOpenAI, `data: {"choices":[{"delta":{"content":"partial"}}]}`},
		{"chat error", types.RelayFormatOpenAI, `data: {"error":{"message":"rejected"}}`},
		{"failed response", types.RelayFormatOpenAIResponses, `data: {"type":"response.failed","response":{"status":"failed","error":{"message":"rejected"}}}`},
		{"malformed", types.RelayFormatOpenAIResponses, `data: {`},
		{"missing message_stop", types.RelayFormatClaude, `data: {"type":"message_start","message":{"id":"msg_1"}}`},
		{"unfinished block", types.RelayFormatClaude, `data: {"type":"message_start","message":{"id":"msg_1"}}

data: {"type":"content_block_start","index":0,"content_block":{"type":"text"}}

data: {"type":"message_stop"}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/", nil)
			info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{BufferedStreamFormat: tc.format}}
			payload, err := bufferTextStream(c, info, &http.Response{Body: io.NopCloser(strings.NewReader(tc.events))})
			assert.Error(t, err)
			assert.Empty(t, payload)
			assert.False(t, c.Writer.Written())
		})
	}
}

func TestPseudoNonStreamPreservesIncompleteResponse(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
	info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{BufferedStreamFormat: types.RelayFormatOpenAIResponses}}
	events := `data: {"type":"response.incomplete","response":{"id":"resp_2","incomplete_details":{"reason":"max_output_tokens"},"usage":{"output_tokens":12}}}`
	payload, err := bufferTextStream(c, info, &http.Response{Body: io.NopCloser(strings.NewReader(events))})
	require.NoError(t, err)
	assert.Equal(t, "incomplete", ojson.GetBytes(payload, "status").String())
	assert.Equal(t, "max_output_tokens", ojson.GetBytes(payload, "incomplete_details.reason").String())
	assert.Equal(t, int64(12), ojson.GetBytes(payload, "usage.output_tokens").Int())
	assert.Equal(t, "incomplete", info.StreamStatus.ResponseOutcome())
}

func TestPseudoNonStreamBoundsTotalBytes(t *testing.T) {
	oldLimit := constant.StreamScannerMaxBufferMB
	constant.StreamScannerMaxBufferMB = 1
	t.Cleanup(func() { constant.StreamScannerMaxBufferMB = oldLimit })
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
	info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{BufferedStreamFormat: types.RelayFormatOpenAIResponses}}
	// Each line fits the scanner limit, but together they exceed the buffer budget.
	line := ":" + strings.Repeat("x", 512<<10) + "\n"
	events := line + line + bufferedResponsesSSE
	payload, err := bufferTextStream(c, info, &http.Response{Body: io.NopCloser(strings.NewReader(events))})
	require.Error(t, err)
	assert.Empty(t, payload)
	assert.False(t, c.Writer.Written())
}

func TestPseudoNonStreamPreservesOtherRequests(t *testing.T) {
	for _, tc := range []struct {
		name               string
		enabled, streaming bool
		mode               int
	}{
		{"off", false, false, relayconstant.RelayModeChatCompletions},
		{"explicit stream", true, true, relayconstant.RelayModeChatCompletions},
		{"compact", true, false, relayconstant.RelayModeResponsesCompact},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/", nil)
			common.SetContextKey(c, constant.ContextKeyPseudoNonStream, tc.enabled)
			info := &relaycommon.RelayInfo{ChannelMeta: &relaycommon.ChannelMeta{}, IsStream: tc.streaming, RelayMode: tc.mode}
			body := []byte(`{"model":"gpt-4o"}`)
			out, apiErr := prepareTextEgress(c, info, &dto.GeneralOpenAIRequest{}, body)
			require.Nil(t, apiErr)
			assert.Equal(t, body, out)
			assert.Empty(t, info.BufferedStreamFormat)
		})
	}
}
