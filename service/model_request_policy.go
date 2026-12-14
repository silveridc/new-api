package service

import (
	"errors"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/gin-gonic/gin"
)

const modelRequestUserAgentKey = "model_request_original_user_agent"

// CheckModelRequestPolicy enforces global model limits before channel selection
// or billing. Keep the original inbound UA even if a plugin later changes headers.
func CheckModelRequestPolicy(c *gin.Context, modelName string) *types.NewAPIError {
	userAgent, captured := c.Get(modelRequestUserAgentKey)
	if !captured {
		userAgent = c.Request.UserAgent()
		c.Set(modelRequestUserAgentKey, userAgent)
	}
	originalUA, _ := userAgent.(string)
	decision, err := model.EvaluateModelRequestPolicy(modelName, originalUA, model.ModelRequestProtocol(c.Request.URL.Path))
	if err != nil {
		return types.NewErrorWithStatusCode(errors.New(i18n.T(c, i18n.MsgModelRequestPolicyUnavailable)), types.ErrorCode("model_policy_unavailable"), http.StatusServiceUnavailable, types.ErrOptionWithSkipRetry())
	}
	var message, code string
	switch decision.Denial {
	case "protocol":
		message = i18n.T(c, i18n.MsgModelRequestProtocolForbidden, map[string]any{"Model": modelName})
		code = "model_protocol_forbidden"
	case "user_agent":
		message = i18n.T(c, i18n.MsgModelRequestUserAgentForbidden, map[string]any{"Model": modelName})
		code = "model_user_agent_forbidden"
	default:
		common.SetContextKey(c, constant.ContextKeyPseudoNonStream, decision.PseudoNonStream)
		return nil
	}
	return types.NewErrorWithStatusCode(errors.New(message), types.ErrorCode(code), http.StatusForbidden, types.ErrOptionWithSkipRetry())
}
