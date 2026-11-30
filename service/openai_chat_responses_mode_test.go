package service

import (
	"testing"

	"github.com/QuantumNous/new-api/setting/model_setting"
	"github.com/stretchr/testify/assert"
)

func TestShouldChatCompletionsUseResponses(t *testing.T) {
	policy := &model_setting.GetGlobalSettings().ChatCompletionsToResponsesPolicy
	original := *policy
	t.Cleanup(func() { *policy = original })

	*policy = model_setting.ChatCompletionsToResponsesPolicy{}
	assert.False(t, ShouldChatCompletionsUseResponses(1, 1, "gpt-4o", false))
	assert.True(t, ShouldChatCompletionsUseResponses(1, 1, "gpt-4o", true), "the channel switch converts without the global policy")

	*policy = model_setting.ChatCompletionsToResponsesPolicy{Enabled: true, ChannelIDs: []int{7}, ModelPatterns: []string{"^gpt-4o$"}}
	assert.True(t, ShouldChatCompletionsUseResponses(7, 1, "gpt-4o", false), "the global policy still applies")
	assert.False(t, ShouldChatCompletionsUseResponses(1, 1, "gpt-4o", false), "channels outside the policy are untouched")
}
