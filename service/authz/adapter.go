package authz

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	casbinmodel "github.com/casbin/casbin/v2/model"
	"github.com/casbin/casbin/v2/persist"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type gormAdapter struct {
	db *gorm.DB
}

func newGormAdapter(db *gorm.DB) *gormAdapter {
	return &gormAdapter{db: db}
}

func (a *gormAdapter) LoadPolicy(m casbinmodel.Model) error {
	var roles []model.AuthzRole
	if err := a.db.Select("key", "built_in", "enabled").Find(&roles).Error; err != nil {
		return err
	}
	knownCustomRoles := make(map[string]bool, len(roles))
	enabledCustomRoles := make(map[string]bool, len(roles))
	for _, role := range roles {
		if role.BuiltIn {
			continue
		}
		knownCustomRoles[role.Key] = true
		enabledCustomRoles[role.Key] = role.Enabled
	}
	var rules []model.CasbinRule
	if err := a.db.Order("id asc").Find(&rules).Error; err != nil {
		return err
	}
	for _, rule := range rules {
		if rule.Ptype == "g" {
			if rule.V2 != "" || rule.V3 != "" || rule.V4 != "" || rule.V5 != "" || !validUserSubject(rule.V0) {
				common.SysLog(common.LogText("authorization grouping policy %d is malformed; ignored", rule.Id))
				continue
			}
			key, ok := strings.CutPrefix(rule.V1, "role:")
			if !ok || (key != managedRoleMarker && !knownCustomRoles[key]) {
				common.SysLog(common.LogText("authorization grouping policy %d references an unmanaged role; ignored", rule.Id))
				continue
			}
			if err := persist.LoadPolicyArray([]string{rule.Ptype, rule.V0, rule.V1}, m); err != nil {
				return err
			}
			continue
		}
		if rule.Ptype != "p" {
			continue
		}
		if rule.V0 == "" || rule.V1 == "" || rule.V2 == "" {
			return fmt.Errorf("authorization policy %d is missing a subject, resource or action", rule.Id)
		}
		if roleKey, ok := strings.CutPrefix(rule.V0, "role:"); ok {
			if _, builtIn := roleSpec(roleKey); !builtIn && (!knownCustomRoles[roleKey] || !enabledCustomRoles[roleKey]) {
				continue
			}
		}
		effect := rule.V3
		if effect == "" {
			effect = EffectAllow
		}
		if effect != EffectAllow && effect != EffectDeny {
			return fmt.Errorf("authorization policy %d has an invalid effect", rule.Id)
		}
		if rule.V5 != "" || (rule.V4 != "" && rule.V4 != "all") {
			// The current model cannot enforce legacy own/other scopes. Keep
			// the stored rule for review and deny this permission in memory.
			// Skipping a per-user rule would expose the admin role baseline.
			effect = EffectDeny
			common.SysLog(common.LogText("authorization policy %d has an unsupported legacy scope; loaded as deny; review the stored policy before granting access", rule.Id))
		}
		if err := persist.LoadPolicyArray([]string{rule.Ptype, rule.V0, rule.V1, rule.V2, effect}, m); err != nil {
			return err
		}
	}
	return nil
}

func validUserSubject(subject string) bool {
	id, ok := strings.CutPrefix(subject, "user:")
	if !ok {
		return false
	}
	userID, err := strconv.Atoi(id)
	return err == nil && userID > 0 && strconv.Itoa(userID) == id
}

func (a *gormAdapter) SavePolicy(m casbinmodel.Model) error {
	return a.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("1 = 1").Delete(&model.CasbinRule{}).Error; err != nil {
			return err
		}
		rules := make([]model.CasbinRule, 0)
		for ptype, ast := range m["p"] {
			for _, policy := range ast.Policy {
				rules = append(rules, newRule(ptype, policy))
			}
		}
		for ptype, ast := range m["g"] {
			for _, policy := range ast.Policy {
				rules = append(rules, newRule(ptype, policy))
			}
		}
		if len(rules) == 0 {
			return nil
		}
		return tx.Create(&rules).Error
	})
}

func (a *gormAdapter) AddPolicy(_ string, ptype string, rule []string) error {
	casbinRule := newRule(ptype, rule)
	var count int64
	if err := a.ruleQuery(a.db.Model(&model.CasbinRule{}), ptype, rule).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}
	return a.db.Clauses(clause.OnConflict{DoNothing: true}).Create(&casbinRule).Error
}

func (a *gormAdapter) RemovePolicy(_ string, ptype string, rule []string) error {
	return a.ruleQuery(a.db, ptype, rule).Delete(&model.CasbinRule{}).Error
}

func (a *gormAdapter) RemoveFilteredPolicy(_ string, ptype string, fieldIndex int, fieldValues ...string) error {
	query := a.db.Where("ptype = ?", ptype)
	for i, value := range fieldValues {
		if value == "" {
			continue
		}
		query = query.Where("v"+string(rune('0'+fieldIndex+i))+" = ?", value)
	}
	return query.Delete(&model.CasbinRule{}).Error
}

func (a *gormAdapter) ruleQuery(query *gorm.DB, ptype string, rule []string) *gorm.DB {
	query = query.Where("ptype = ?", ptype)
	for idx := range 6 {
		value := ""
		if idx < len(rule) {
			value = rule[idx]
		}
		query = query.Where("v"+string(rune('0'+idx))+" = ?", value)
	}
	return query
}

func newRule(ptype string, policy []string) model.CasbinRule {
	rule := model.CasbinRule{Ptype: ptype}
	values := []*string{&rule.V0, &rule.V1, &rule.V2, &rule.V3, &rule.V4, &rule.V5}
	for idx, value := range policy {
		if idx >= len(values) {
			break
		}
		*values[idx] = value
	}
	return rule
}
