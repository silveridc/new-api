package model

import (
	"errors"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	kitdto "github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestFilterCandidateIDs(t *testing.T) {
	alphaSetting := `{"task_plugin_key":"alpha"}`
	betaSetting := `{"task_plugin_key":"beta"}`
	alpha := &Channel{Id: 900001, Type: constant.ChannelTypeTaskPlugin, Status: common.ChannelStatusEnabled, Setting: &alphaSetting}
	beta := &Channel{Id: 900002, Type: constant.ChannelTypeTaskPlugin, Status: common.ChannelStatusEnabled, Setting: &betaSetting}
	ordinary := &Channel{Id: 900003, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled}
	kling := &Channel{Id: 900004, Type: constant.ChannelTypeKling, Status: common.ChannelStatusEnabled}
	jimeng := &Channel{Id: 900005, Type: constant.ChannelTypeJimeng, Status: common.ChannelStatusEnabled}
	matchingCustom := &Channel{Id: 900010, Type: constant.ChannelTypeAdvancedCustom, Status: common.ChannelStatusEnabled}
	matchingCustom.SetOtherSettings(kitdto.ChannelOtherSettings{
		AdvancedCustom: &kitdto.AdvancedCustomConfig{
			Routes: []kitdto.AdvancedCustomRoute{{
				IncomingPath: "/v1/chat/completions",
				Models:       []string{"gpt-4"},
			}},
		},
	})
	otherCustom := &Channel{Id: 900011, Type: constant.ChannelTypeAdvancedCustom, Status: common.ChannelStatusEnabled}
	otherCustom.SetOtherSettings(kitdto.ChannelOtherSettings{
		AdvancedCustom: &kitdto.AdvancedCustomConfig{
			Routes: []kitdto.AdvancedCustomRoute{{
				IncomingPath: "/v1/responses",
				Models:       []string{"gpt-4"},
			}},
		},
	})

	pathFilter := dto.ChannelFilter{Kind: dto.FilterRequestPath, RequestPath: "/v1/chat/completions"}
	emptyPathFilter := dto.ChannelFilter{Kind: dto.FilterRequestPath, RequestPath: ""}

	tests := []struct {
		name      string
		ids       []int
		modelName string
		filters   []dto.ChannelFilter
		wantKept  []int
		wantEmpty dto.ChannelFilterKind
	}{
		{
			name:      "identity keeps matching type-59 key",
			ids:       []int{900001, 900002},
			modelName: "shared",
			filters:   identityFilters("alpha", nil),
			wantKept:  []int{900001},
		},
		{
			name:      "identity empty key drops all type-59",
			ids:       []int{900001, 900002},
			modelName: "shared",
			filters:   identityFilters("", nil),
			wantKept:  []int{},
			wantEmpty: dto.FilterTaskPluginIdentity,
		},
		{
			name:      "identity empty key keeps ordinary channel",
			ids:       []int{900003},
			modelName: "ordinary",
			filters:   identityFilters("", nil),
			wantKept:  []int{900003},
		},
		{
			name:      "identity keeps matching legacy type",
			ids:       []int{900004, 900005},
			modelName: "legacy",
			filters:   identityFilters("legacy-alpha", []int{constant.ChannelTypeKling}),
			wantKept:  []int{900004},
		},
		{
			name:      "identity keeps all listed legacy types",
			ids:       []int{900004, 900005},
			modelName: "legacy",
			filters:   identityFilters("legacy-alpha", []int{constant.ChannelTypeKling, constant.ChannelTypeJimeng}),
			wantKept:  []int{900004, 900005},
		},
		{
			name:      "identity keyed with no types drops legacy",
			ids:       []int{900004, 900005},
			modelName: "legacy",
			filters:   identityFilters("legacy-alpha", nil),
			wantKept:  []int{},
			wantEmpty: dto.FilterTaskPluginIdentity,
		},
		{
			name:      "identity drops missing cache entry",
			ids:       []int{900004, 999999},
			modelName: "legacy",
			filters:   identityFilters("legacy-alpha", []int{constant.ChannelTypeKling}),
			wantKept:  []int{900004},
		},
		{
			name:      "empty request path is a passthrough including missing ids",
			ids:       []int{900003, 900010, 999999},
			modelName: "gpt-4",
			filters:   []dto.ChannelFilter{emptyPathFilter},
			wantKept:  []int{900003, 900010, 999999},
		},
		{
			name:      "request path keeps missing cache entry for consistency",
			ids:       []int{900003, 999999},
			modelName: "gpt-4",
			filters:   []dto.ChannelFilter{pathFilter},
			wantKept:  []int{900003, 999999},
		},
		{
			name:      "request path keeps matching type-58 and ordinary",
			ids:       []int{900003, 900010, 900011},
			modelName: "gpt-4",
			filters:   []dto.ChannelFilter{pathFilter},
			wantKept:  []int{900003, 900010},
		},
		{
			name:      "request path empties when only unmatched type-58 remains",
			ids:       []int{900011},
			modelName: "gpt-4",
			filters:   []dto.ChannelFilter{pathFilter},
			wantKept:  []int{},
			wantEmpty: dto.FilterRequestPath,
		},
		{
			name:      "intersection attributes empty set to identity after path keeps candidates",
			ids:       []int{900001, 900010},
			modelName: "gpt-4",
			filters:   []dto.ChannelFilter{pathFilter, identityFilters("missing", nil)[0]},
			wantKept:  []int{},
			wantEmpty: dto.FilterTaskPluginIdentity,
		},
		{
			name:      "intersection attributes empty set to path when path runs first",
			ids:       []int{900011},
			modelName: "gpt-4",
			filters:   []dto.ChannelFilter{identityFilters("", nil)[0], pathFilter},
			wantKept:  []int{},
			wantEmpty: dto.FilterRequestPath,
		},
	}

	channelSyncLock.Lock()
	previous := channelsIDM
	channelsIDM = map[int]*Channel{
		900001: alpha,
		900002: beta,
		900003: ordinary,
		900004: kling,
		900005: jimeng,
		900010: matchingCustom,
		900011: otherCustom,
	}
	t.Cleanup(func() {
		channelsIDM = previous
		channelSyncLock.Unlock()
	})

	for _, testCase := range tests {
		t.Run(testCase.name, func(t *testing.T) {
			kept, emptiedBy := filterCandidateIDs(testCase.ids, testCase.modelName, testCase.filters)
			if testCase.wantKept == nil {
				assert.Nil(t, kept)
			} else {
				assert.Equal(t, testCase.wantKept, kept)
			}
			assert.Equal(t, testCase.wantEmpty, emptiedBy)
		})
	}
}

func TestChannelSatisfiesFilters(t *testing.T) {
	alphaSetting := `{"task_plugin_key":"alpha"}`
	alpha := &Channel{Id: 1, Type: constant.ChannelTypeTaskPlugin, Setting: &alphaSetting}
	ordinary := &Channel{Id: 2, Type: constant.ChannelTypeOpenAI}
	custom := &Channel{Id: 3, Type: constant.ChannelTypeAdvancedCustom}
	custom.SetOtherSettings(kitdto.ChannelOtherSettings{
		AdvancedCustom: &kitdto.AdvancedCustomConfig{
			Routes: []kitdto.AdvancedCustomRoute{{
				IncomingPath: "/v1/chat/completions",
				Models:       []string{"gpt-4"},
			}},
		},
	})

	ok, kind := ChannelSatisfiesFilters(nil, "gpt-4", nil)
	assert.False(t, ok)
	assert.Equal(t, dto.ChannelFilterKind(""), kind)

	ok, kind = ChannelSatisfiesFilters(alpha, "shared", identityFilters("alpha", nil))
	require.True(t, ok)
	assert.Equal(t, dto.ChannelFilterKind(""), kind)

	ok, kind = ChannelSatisfiesFilters(alpha, "shared", identityFilters("beta", nil))
	assert.False(t, ok)
	assert.Equal(t, dto.FilterTaskPluginIdentity, kind)

	ok, kind = ChannelSatisfiesFilters(ordinary, "gpt-4", []dto.ChannelFilter{{
		Kind:        dto.FilterRequestPath,
		RequestPath: "/v1/chat/completions",
	}})
	require.True(t, ok)
	assert.Equal(t, dto.ChannelFilterKind(""), kind)

	ok, kind = ChannelSatisfiesFilters(custom, "gpt-4", []dto.ChannelFilter{{
		Kind:        dto.FilterRequestPath,
		RequestPath: "/v1/responses",
	}})
	assert.False(t, ok)
	assert.Equal(t, dto.FilterRequestPath, kind)
}

func TestChannelSatisfiesEndpointAndQuotaFilters(t *testing.T) {
	chatOnly := &Channel{Id: 1, Type: constant.ChannelTypeOpenAI}
	responsesOnly := &Channel{Id: 2, Type: constant.ChannelTypeOpenAIResponses}
	codex := &Channel{Id: 3, Type: constant.ChannelTypeCodex}

	chatFilter := []dto.ChannelFilter{{Kind: dto.FilterEndpointType, EndpointType: constant.EndpointTypeOpenAI}}
	responsesFilter := []dto.ChannelFilter{{Kind: dto.FilterEndpointType, EndpointType: constant.EndpointTypeOpenAIResponse}}

	ok, _ := ChannelSatisfiesFilters(chatOnly, "gpt-4o", chatFilter)
	assert.True(t, ok, "an OpenAI channel serves chat completions")
	ok, kind := ChannelSatisfiesFilters(chatOnly, "gpt-4o", responsesFilter)
	assert.False(t, ok, "an OpenAI channel must not serve the Responses API")
	assert.Equal(t, dto.FilterEndpointType, kind)

	ok, _ = ChannelSatisfiesFilters(responsesOnly, "gpt-4o", responsesFilter)
	assert.True(t, ok, "a Responses channel serves the Responses API")
	ok, _ = ChannelSatisfiesFilters(responsesOnly, "gpt-4o", chatFilter)
	assert.False(t, ok, "a Responses channel must not serve chat completions")

	ok, _ = ChannelSatisfiesFilters(codex, "gpt-5-codex", responsesFilter)
	assert.True(t, ok, "Codex channels keep serving the Responses API")

	autoConvert := &Channel{Id: 7, Type: constant.ChannelTypeOpenAIResponses}
	autoConvert.SetSetting(kitdto.ChannelSettings{AutoConvertChatToResponses: true})
	ok, _ = ChannelSatisfiesFilters(autoConvert, "gpt-4o", chatFilter)
	assert.True(t, ok, "a Responses channel with auto-convert joins chat traffic")
	ok, _ = ChannelSatisfiesFilters(autoConvert, "gpt-4o", responsesFilter)
	assert.True(t, ok, "auto-convert leaves the native Responses route untouched")

	quotaSetting := kitdto.ChannelOtherSettings{
		Quota: &kitdto.ChannelQuotaLimit{
			Enabled:    true,
			DailyLimit: 1,
			DailyUsed:  1,
			DailyStart: 4102444800, // far future start keeps the window active
		},
		ModelQuotas: []kitdto.ChannelModelQuota{{
			Model: "gpt-4o",
			ChannelQuotaLimit: kitdto.ChannelQuotaLimit{
				Enabled:    true,
				DailyLimit: 100,
			},
		}},
	}
	quotaChannel := &Channel{Id: 4, Type: constant.ChannelTypeOpenAI}
	quotaChannel.SetOtherSettings(quotaSetting)
	quotaFilter := []dto.ChannelFilter{{Kind: dto.FilterChannelQuota}}

	ok, kind = ChannelSatisfiesFilters(quotaChannel, "gpt-4.1", quotaFilter)
	assert.False(t, ok, "the exhausted channel gate blocks other models")
	assert.Equal(t, dto.FilterChannelQuota, kind)

	ok, _ = ChannelSatisfiesFilters(quotaChannel, "gpt-4o", quotaFilter)
	assert.True(t, ok, "a per-model override replaces the exhausted channel gate")

	expired := kitdto.ChannelOtherSettings{
		Quota: &kitdto.ChannelQuotaLimit{
			Enabled:    true,
			DailyLimit: 1,
			DailyUsed:  1,
			DailyStart: 1, // long expired rolling window
		},
	}
	expiredChannel := &Channel{Id: 5, Type: constant.ChannelTypeOpenAI}
	expiredChannel.SetOtherSettings(expired)
	ok, _ = ChannelSatisfiesFilters(expiredChannel, "gpt-4.1", quotaFilter)
	assert.True(t, ok, "an expired daily window makes the channel schedulable again")
}

// A task plugin channel takes a Responses WebSocket session when the switch
// is on and its plugin's /v1/responses route for the model has no converter,
// the rule an Advanced Custom channel follows.
func TestTaskPluginChannelResponsesWebSocket(t *testing.T) {
	for key, relay := range map[string]string{
		"ws-native":    `[{incoming_path: "/v1/responses", upstream_path: "/responses", models: ["m1"]}]`,
		"ws-converted": `[{incoming_path: "/v1/responses", upstream_path: "/responses", converter: "plugin"}]`,
	} {
		source := `export const meta = {apiVersion: 1, key: "` + key + `", name: "WS", version: "1.0.0", author: {name: "Test"}, relay: ` + relay + `};`
		if key == "ws-converted" {
			source += `export function convertRequest(ctx, req) { return {body: req.body}; } export function convertResponse(ctx, res) { return {body: res.body}; } export function convertStreamEvent() { return {}; }`
		}
		_, err := jsplugin.DefaultRegistry.Register(source, jsplugin.Options{})
		require.NoError(t, err)
		t.Cleanup(func() { _ = jsplugin.DefaultRegistry.Unregister(key) })
	}
	channel := func(key string, enabled bool) *Channel {
		ch := &Channel{Id: 1, Type: constant.ChannelTypeTaskPlugin}
		ch.SetSetting(kitdto.ChannelSettings{TaskPluginKey: key, ResponsesWebSocketEnabled: enabled})
		return ch
	}
	filters := []dto.ChannelFilter{{Kind: dto.FilterResponsesWebSocket}}

	ok, _ := ChannelSatisfiesFilters(channel("ws-native", true), "m1", filters)
	assert.True(t, ok)
	ok, kind := ChannelSatisfiesFilters(channel("ws-native", false), "m1", filters)
	assert.False(t, ok, "the channel switch is off")
	assert.Equal(t, dto.FilterResponsesWebSocket, kind)
	ok, _ = ChannelSatisfiesFilters(channel("ws-native", true), "m2", filters)
	assert.False(t, ok, "the route does not serve the model")
	ok, _ = ChannelSatisfiesFilters(channel("ws-converted", true), "m1", filters)
	assert.False(t, ok, "a converted route cannot forward native events")
	ok, _ = ChannelSatisfiesFilters(channel("ws-missing", true), "m1", filters)
	assert.False(t, ok)
}

func TestDescribeNoAvailableChannel(t *testing.T) {
	quotaFilter := []dto.ChannelFilter{{Kind: dto.FilterChannelQuota}}
	exhaustedQuota := kitdto.ChannelOtherSettings{
		Quota: &kitdto.ChannelQuotaLimit{
			Enabled:    true,
			DailyLimit: 1,
			DailyUsed:  1,
			DailyStart: 4102444800, // far future start keeps the window active
		},
	}

	t.Run("memory cache", func(t *testing.T) {
		originalMemoryCache := common.MemoryCacheEnabled
		common.MemoryCacheEnabled = true
		t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCache })

		quotaDefault := &Channel{Id: 920001, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "default", Models: "m1"}
		quotaDefault.SetOtherSettings(exhaustedQuota)
		otherQuotaDefault := &Channel{Id: 920004, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "default", Models: "m1"}
		otherQuotaDefault.SetOtherSettings(exhaustedQuota)
		channels := map[int]*Channel{
			920001: quotaDefault,
			920002: {Id: 920002, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusAutoDisabled, Group: "svip", Models: "m1"},
			920003: {Id: 920003, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "svip", Models: "m2"},
			920004: otherQuotaDefault,
			920007: {Id: 920007, Type: constant.ChannelTypeOpenAIResponses, Status: common.ChannelStatusEnabled, Group: "default", Models: "m1@effort:max"},
		}
		model2channels := map[string]map[string][]int{
			"svip":    {"m2": {920003}},
			"default": {"m1": {920001, 920004}, "m1@effort:max": {920007}},
		}

		channelSyncLock.Lock()
		previousIDM := channelsIDM
		previousGroupMap := group2model2channels
		channelsIDM = channels
		group2model2channels = model2channels
		channelSyncLock.Unlock()
		t.Cleanup(func() {
			channelSyncLock.Lock()
			channelsIDM = previousIDM
			group2model2channels = previousGroupMap
			channelSyncLock.Unlock()
		})

		tests := []struct {
			name    string
			group   string
			model   string
			filters []dto.ChannelFilter
			want    string
		}{
			{
				name:  "disabled channel and other groups are reported",
				group: "svip", model: "m1",
				want: "reason=no_enabled_channel channels_with_model=3 enabled_other_groups=1 other_groups=\"default\" disabled_with_model=1",
			},
			{
				name: "model configured nowhere", group: "svip", model: "m3",
				want: "reason=model_not_configured channels_with_model=0",
			},
			{
				name: "unknown group", group: "ghost", model: "m1",
				want: "reason=group_not_configured",
			},
			{
				name: "filter empties candidates", group: "default", model: "m1", filters: quotaFilter,
				want: "reason=rejected_by_filter filter=channel_quota candidates=2",
			},
			{
				name: "endpoint mismatch", group: "default", model: "m1",
				filters: []dto.ChannelFilter{{Kind: dto.FilterEndpointType, EndpointType: constant.EndpointTypeOpenAIResponse}},
				want:    "reason=rejected_by_filter filter=endpoint_type candidates=2",
			},
			{
				name: "normalized fallback has its own rejection", group: "default", model: "m1@effort:max",
				filters: []dto.ChannelFilter{{Kind: dto.FilterEndpointType, EndpointType: constant.EndpointTypeOpenAI}, {Kind: dto.FilterChannelQuota}},
				want:    "reason=rejected_by_filter filter=endpoint_type candidates=1 fallback_filter=channel_quota fallback_candidates=2",
			},
		}
		for _, testCase := range tests {
			t.Run(testCase.name, func(t *testing.T) {
				assert.Equal(t, testCase.want, DescribeNoAvailableChannel(testCase.group, testCase.model, testCase.filters))
			})
		}
	})

	t.Run("memory cache reports lookup mismatch", func(t *testing.T) {
		originalMemoryCache := common.MemoryCacheEnabled
		common.MemoryCacheEnabled = true
		t.Cleanup(func() { common.MemoryCacheEnabled = originalMemoryCache })

		channelSyncLock.Lock()
		previousIDM := channelsIDM
		previousGroupMap := group2model2channels
		channelsIDM = map[int]*Channel{
			920005: {Id: 920005, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "svip", Models: "m1"},
			920006: {Id: 920006, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "svip", Models: "m2"},
		}
		group2model2channels = map[string]map[string][]int{"svip": {"m2": {920006}}}
		channelSyncLock.Unlock()
		t.Cleanup(func() {
			channelSyncLock.Lock()
			channelsIDM = previousIDM
			group2model2channels = previousGroupMap
			channelSyncLock.Unlock()
		})

		assert.Equal(t, "reason=cache_lookup_mismatch channels_with_model=1 enabled_for_group=1 disabled_with_model=0",
			DescribeNoAvailableChannel("svip", "m1", nil))
	})

	t.Run("database", func(t *testing.T) {
		t.Run("disabled channel and other groups are reported", func(t *testing.T) {
			useScheduledChannelDatabase(t)
			common.MemoryCacheEnabled = false
			require.NoError(t, (&Channel{Id: 920101, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "default", Models: "m1"}).Insert())
			require.NoError(t, (&Channel{Id: 920102, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusAutoDisabled, Group: "svip", Models: "m1"}).Insert())
			require.NoError(t, (&Channel{Id: 920103, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "default", Models: "m1"}).Insert())

			assert.Equal(t, "reason=no_enabled_channel abilities_other_groups=2 disabled_abilities=1",
				DescribeNoAvailableChannel("svip", "m1", nil))
		})

		t.Run("filter empties abilities", func(t *testing.T) {
			useScheduledChannelDatabase(t)
			common.MemoryCacheEnabled = false
			quotaChannel := &Channel{Id: 920104, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "svip", Models: "m1"}
			quotaChannel.SetOtherSettings(exhaustedQuota)
			require.NoError(t, quotaChannel.Insert())

			assert.Equal(t, "reason=rejected_by_filter filter=channel_quota abilities=1",
				DescribeNoAvailableChannel("svip", "m1", quotaFilter))
		})

		t.Run("normalized fallback has its own rejection", func(t *testing.T) {
			useScheduledChannelDatabase(t)
			common.MemoryCacheEnabled = false
			exactChannel := &Channel{Type: constant.ChannelTypeOpenAIResponses, Status: common.ChannelStatusEnabled, Group: "svip", Models: "m1@effort:max"}
			quotaChannel := &Channel{Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "svip", Models: "m1"}
			quotaChannel.SetOtherSettings(exhaustedQuota)
			require.NoError(t, exactChannel.Insert())
			require.NoError(t, quotaChannel.Insert())
			filters := []dto.ChannelFilter{{Kind: dto.FilterEndpointType, EndpointType: constant.EndpointTypeOpenAI}, {Kind: dto.FilterChannelQuota}}
			assert.Equal(t, "reason=rejected_by_filter filter=endpoint_type abilities=1 fallback_filter=channel_quota fallback_abilities=1",
				DescribeNoAvailableChannel("svip", "m1@effort:max", filters))
		})

		t.Run("model configured nowhere", func(t *testing.T) {
			useScheduledChannelDatabase(t)
			common.MemoryCacheEnabled = false
			require.NoError(t, (&Channel{Id: 920105, Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "svip", Models: "m2"}).Insert())

			assert.Equal(t, "reason=model_not_configured channels_with_model=0",
				DescribeNoAvailableChannel("svip", "m9", nil))
		})

		t.Run("unknown group", func(t *testing.T) {
			useScheduledChannelDatabase(t)
			common.MemoryCacheEnabled = false

			assert.Equal(t, "reason=group_not_configured", DescribeNoAvailableChannel("ghost", "m1", nil))
		})
	})
}

func TestChannelRoutingDiagnosticsDatabaseFailure(t *testing.T) {
	useScheduledChannelDatabase(t)
	channel := &Channel{Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled, Group: "svip", Models: "cached-model"}
	require.NoError(t, channel.Insert())
	InitChannelCache()

	const callback = "routing:fail-read"
	require.NoError(t, DB.Callback().Query().Before("gorm:query").Register(callback, func(tx *gorm.DB) {
		tx.AddError(errors.New("forced routing read failure"))
	}))
	t.Cleanup(func() { require.NoError(t, DB.Callback().Query().Remove(callback)) })

	common.MemoryCacheEnabled = false
	assert.Contains(t, DescribeNoAvailableChannel("svip", "cached-model", nil), "reason=diagnostic_query_failed")
	common.MemoryCacheEnabled = true
	InitChannelCache()
	selected, err := GetRandomSatisfiedChannel("svip", "cached-model", 0, nil)
	require.NoError(t, err)
	require.NotNil(t, selected)
	assert.Equal(t, channel.Id, selected.Id)
}

func TestChannelCacheMatchesDatabaseRouting(t *testing.T) {
	useScheduledChannelDatabase(t)

	channel := &Channel{
		Type: constant.ChannelTypeOpenAI, Status: common.ChannelStatusEnabled,
		Group: "default, vip", Models: "spaced-model, routed-model, base-model, case-model,CASE-MODEL",
	}
	channel.SetOtherSettings(kitdto.ChannelOtherSettings{
		ModelGroups: kitdto.ChannelModelGroups{"routed-model": {"svip"}},
	})
	require.NoError(t, channel.Insert())

	for _, mode := range []struct {
		name  string
		cache bool
	}{{"database", false}, {"memory cache", true}} {
		t.Run(mode.name, func(t *testing.T) {
			common.MemoryCacheEnabled = mode.cache
			InitChannelCache()
			for _, testCase := range []struct {
				group, model string
				available    bool
			}{
				{"default", "spaced-model", true},
				{"vip", "base-model", true},
				{"default", "case-model", true},
				{"default", "CASE-MODEL", true},
				{"svip", "routed-model", true},
				{"default", "routed-model", false},
				{"vip", "routed-model", false},
			} {
				selected, err := GetRandomSatisfiedChannel(testCase.group, testCase.model, 0, nil)
				require.NoError(t, err)
				if testCase.available {
					require.NotNil(t, selected, "%s / %s", testCase.group, testCase.model)
					assert.Equal(t, channel.Id, selected.Id)
				} else {
					assert.Nil(t, selected, "%s / %s", testCase.group, testCase.model)
					assert.Contains(t, DescribeNoAvailableChannel(testCase.group, testCase.model, nil), "reason=no_enabled_channel")
				}
			}
		})
	}
}
