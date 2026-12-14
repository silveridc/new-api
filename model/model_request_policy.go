package model

import (
	"database/sql/driver"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/setting/reasoning"
	"gorm.io/gorm"
)

// ModelRequestPolicy is resolved before channel selection and protocol
// conversion. An absent policy inherits any matching metadata rule; an explicit
// empty object clears a policy on that record.
type ModelRequestPolicy struct {
	UserAgentMode     string   `json:"user_agent_mode,omitempty"`
	UserAgentKeywords []string `json:"user_agent_keywords,omitempty"`
	BlockedProtocols  []string `json:"blocked_protocols,omitempty"`
	PseudoNonStream   bool     `json:"pseudo_non_stream,omitempty"`
}

func (policy ModelRequestPolicy) Value() (driver.Value, error) {
	encoded, err := common.Marshal(policy)
	return string(encoded), err
}

func (policy *ModelRequestPolicy) Scan(value any) error {
	*policy = ModelRequestPolicy{}
	switch value := value.(type) {
	case nil:
		return nil
	case string:
		if strings.TrimSpace(value) == "" {
			return nil
		}
		return common.UnmarshalJsonStr(value, policy)
	case []byte:
		if strings.TrimSpace(string(value)) == "" {
			return nil
		}
		return common.Unmarshal(value, policy)
	default:
		return fmt.Errorf("invalid model request policy database value: %T", value)
	}
}

func (policy *ModelRequestPolicy) Normalize() error {
	if policy == nil {
		return nil
	}
	switch policy.UserAgentMode {
	case "", "off", "allowlist", "denylist":
	default:
		return errors.New("Invalid User-Agent policy mode")
	}
	if len(policy.UserAgentKeywords) > 32 {
		return errors.New("Use at most 32 User-Agent keywords of up to 256 characters each")
	}
	keywords := make([]string, 0, len(policy.UserAgentKeywords))
	seen := make(map[string]bool)
	for _, keyword := range policy.UserAgentKeywords {
		keyword = strings.TrimSpace(keyword)
		if utf8.RuneCountInString(keyword) > 256 {
			return errors.New("Use at most 32 User-Agent keywords of up to 256 characters each")
		}
		folded := strings.ToLower(keyword)
		if keyword != "" && !seen[folded] {
			seen[folded] = true
			keywords = append(keywords, keyword)
		}
	}
	if (policy.UserAgentMode == "allowlist" || policy.UserAgentMode == "denylist") && len(keywords) == 0 {
		return errors.New("Enter at least one User-Agent keyword")
	}
	protocols := make([]string, 0, 3)
	for _, protocol := range policy.BlockedProtocols {
		switch protocol {
		case "completions", "messages", "responses":
		default:
			return errors.New("Invalid blocked request protocol")
		}
		if !slices.Contains(protocols, protocol) {
			protocols = append(protocols, protocol)
		}
	}
	policy.UserAgentKeywords = keywords
	policy.BlockedProtocols = protocols
	return nil
}

// ModelRequestProtocol identifies inbound API families, independently of the
// selected channel or the protocol eventually sent upstream.
func ModelRequestProtocol(path string) string {
	switch path {
	case "/v1/chat/completions", "/v1/completions", "/pg/chat/completions":
		return "completions"
	case "/v1/messages":
		return "messages"
	case "/v1/responses", "/v1/responses/compact", "/v1/alpha/search":
		return "responses"
	default:
		return ""
	}
}

type modelRequestPolicySnapshot struct {
	database *gorm.DB
	revision uint64
	expires  time.Time
	records  []Model
}

var (
	modelRequestPolicyCache    atomic.Pointer[modelRequestPolicySnapshot]
	modelRequestPolicyRevision atomic.Uint64
	modelRequestPolicyReloadMu sync.Mutex
)

func invalidateModelRequestPolicies() {
	modelRequestPolicyRevision.Add(1)
}

// RefreshModelRequestPolicies publishes a complete snapshot only after loading
// and validating it. Failed reloads never replace the previous snapshot.
func RefreshModelRequestPolicies() error {
	_, err := loadModelRequestPolicies(true)
	return err
}

func loadModelRequestPolicies(force bool) (*modelRequestPolicySnapshot, error) {
	cached := modelRequestPolicyCache.Load()
	if !force && cached != nil && cached.database == DB && cached.revision == modelRequestPolicyRevision.Load() && time.Now().Before(cached.expires) {
		return cached, nil
	}
	modelRequestPolicyReloadMu.Lock()
	defer modelRequestPolicyReloadMu.Unlock()
	cached = modelRequestPolicyCache.Load()
	if !force && cached != nil && cached.database == DB && cached.revision == modelRequestPolicyRevision.Load() && time.Now().Before(cached.expires) {
		return cached, nil
	}
	if DB == nil {
		return nil, errors.New("model request policy database is unavailable")
	}
	revision := modelRequestPolicyRevision.Load()
	var records []Model
	if err := DB.Select("id", "model_name", "name_rule", "request_policy").Where("request_policy IS NOT NULL").Order("id").Find(&records).Error; err != nil {
		return nil, err
	}
	for i := range records {
		if err := records[i].RequestPolicy.Normalize(); err != nil {
			return nil, fmt.Errorf("model request policy %d: %w", records[i].Id, err)
		}
	}
	fresh := &modelRequestPolicySnapshot{database: DB, revision: revision, expires: time.Now().Add(time.Minute), records: records}
	modelRequestPolicyCache.Store(fresh)
	return fresh, nil
}

type ModelRequestDecision struct {
	Denial          string
	PseudoNonStream bool
}

// CheckModelRequestPolicy returns "user_agent" or "protocol" on denial.
func CheckModelRequestPolicy(modelName, userAgent, protocol string) (string, error) {
	decision, err := EvaluateModelRequestPolicy(modelName, userAgent, protocol)
	return decision.Denial, err
}

// EvaluateModelRequestPolicy uses one snapshot for access and relay settings.
// Public model names and their existing routing-normalized forms must all pass,
// so adding a reasoning modifier cannot bypass the base model's policy.
func EvaluateModelRequestPolicy(modelName, userAgent, protocol string) (ModelRequestDecision, error) {
	var decision ModelRequestDecision
	if modelName == "" {
		return decision, nil
	}
	snapshot, err := loadModelRequestPolicies(false)
	if err != nil {
		return decision, err
	}
	names := []string{modelName}
	for _, name := range []string{reasoning.BaseModelName(modelName), ratio_setting.RoutingMatchModelName(modelName)} {
		if name != "" && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	resolved := resolveModelMetadata(snapshot.records, names)
	userAgent = strings.ToLower(userAgent)
	for _, name := range names {
		record := resolved[name]
		if record == nil || record.RequestPolicy == nil {
			continue
		}
		policy := record.RequestPolicy
		decision.PseudoNonStream = decision.PseudoNonStream || policy.PseudoNonStream
		if protocol != "" && slices.Contains(policy.BlockedProtocols, protocol) {
			return ModelRequestDecision{Denial: "protocol"}, nil
		}
		if policy.UserAgentMode == "" || policy.UserAgentMode == "off" {
			continue
		}
		matched := slices.ContainsFunc(policy.UserAgentKeywords, func(keyword string) bool {
			return strings.Contains(userAgent, strings.ToLower(keyword))
		})
		if policy.UserAgentMode == "allowlist" && !matched || policy.UserAgentMode == "denylist" && matched {
			return ModelRequestDecision{Denial: "user_agent"}, nil
		}
	}
	return decision, nil
}
