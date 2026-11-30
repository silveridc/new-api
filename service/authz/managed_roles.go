package authz

import (
	"errors"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var (
	ErrRoleKeyInvalid     = errors.New("role key is invalid")
	ErrRoleNameInvalid    = errors.New("role name is invalid")
	ErrRoleNotFound       = errors.New("role not found")
	ErrRoleBuiltIn        = errors.New("built-in roles cannot be changed")
	ErrRolePermission     = errors.New("role permission is invalid or reserved")
	ErrRoleAssignment     = errors.New("role assignment is invalid")
	ErrRoleTargetNotAdmin = errors.New("roles can only be assigned to non-root administrators")
	ErrRoleAlreadyExists  = errors.New("role already exists")
)

type RoleInput struct {
	Key         string
	Name        string
	Description string
	Enabled     bool
	Grants      PermissionsMap
}

type RoleAssignment struct {
	Managed  bool     `json:"managed"`
	RoleKeys []string `json:"role_keys"`
}

func ListRoles(db *gorm.DB) ([]RoleDescriptor, error) {
	var rows []model.AuthzRole
	if err := db.Order("sort asc").Order("id asc").Find(&rows).Error; err != nil {
		return nil, err
	}
	var rules []model.CasbinRule
	if err := db.Where("ptype = ?", "p").Find(&rules).Error; err != nil {
		return nil, err
	}
	grants := make(map[string]PermissionsMap, len(rows))
	for _, row := range rows {
		if spec, ok := roleSpec(row.Key); ok {
			grants[row.Key] = roleGrants(spec)
			continue
		}
		grants[row.Key] = emptyPermissionMatrix()
	}
	effects := make(map[string]map[Permission]string)
	for _, rule := range rules {
		key, ok := strings.CutPrefix(rule.V0, "role:")
		permission := Permission{Resource: rule.V1, Action: rule.V2}
		if !ok || !isKnownPermission(permission) || isRootOnlyPermission(permission) || grants[key] == nil || isSuperuserRole(key) {
			continue
		}
		effect := rule.V3
		if effect == "" {
			effect = EffectAllow
		}
		if effect != EffectAllow && effect != EffectDeny {
			effect = EffectDeny
		}
		if (rule.V4 != "" && rule.V4 != "all") || rule.V5 != "" {
			effect = EffectDeny
		}
		if effects[key] == nil {
			effects[key] = make(map[Permission]string)
		}
		if current := effects[key][permission]; current != EffectDeny || effect == EffectDeny {
			effects[key][permission] = effect
		}
	}
	for key, roleEffects := range effects {
		for permission, effect := range roleEffects {
			grants[key][permission.Resource][permission.Action] = effect == EffectAllow
		}
	}
	result := make([]RoleDescriptor, 0, len(rows))
	for _, row := range rows {
		spec, builtIn := roleSpec(row.Key)
		result = append(result, RoleDescriptor{
			Key:         row.Key,
			Name:        row.Name,
			Description: row.Description,
			BuiltIn:     row.BuiltIn,
			Superuser:   builtIn && spec.Superuser,
			Enabled:     row.Enabled,
			Grants:      grants[row.Key],
		})
	}
	return result, nil
}

func CreateRole(db *gorm.DB, input RoleInput) error {
	input.Key = strings.TrimSpace(input.Key)
	input.Name = strings.TrimSpace(input.Name)
	input.Description = strings.TrimSpace(input.Description)
	if !validCustomRoleKey(input.Key) {
		return ErrRoleKeyInvalid
	}
	if !validRoleName(input.Name, input.Description) {
		return ErrRoleNameInvalid
	}
	permissions, err := normalizeRoleGrants(input.Grants)
	if err != nil {
		return err
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		var count int64
		if err := tx.Model(&model.AuthzRole{}).Where(&model.AuthzRole{Key: input.Key}).Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return ErrRoleAlreadyExists
		}
		role := model.AuthzRole{Key: input.Key, Name: input.Name, Description: input.Description, Enabled: true, Sort: 100}
		if err := tx.Create(&role).Error; err != nil {
			return err
		}
		if err := replaceRolePolicies(tx, input.Key, permissions); err != nil {
			return err
		}
		return model.BumpSyncTopicInTx(tx, model.SyncTopicAuthz)
	})
	if err != nil {
		return err
	}
	return ReloadPolicy()
}

func UpdateRole(db *gorm.DB, input RoleInput) error {
	input.Key = strings.TrimSpace(input.Key)
	input.Name = strings.TrimSpace(input.Name)
	input.Description = strings.TrimSpace(input.Description)
	if !validCustomRoleKey(input.Key) {
		return ErrRoleKeyInvalid
	}
	if !validRoleName(input.Name, input.Description) {
		return ErrRoleNameInvalid
	}
	permissions, err := normalizeRoleGrants(input.Grants)
	if err != nil {
		return err
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		var role model.AuthzRole
		if err := model.LockForUpdate(tx).Where(&model.AuthzRole{Key: input.Key}).Take(&role).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrRoleNotFound
			}
			return err
		}
		if role.BuiltIn || isBuiltInRole(input.Key) {
			return ErrRoleBuiltIn
		}
		if err := tx.Model(&role).Updates(map[string]any{
			"name": input.Name, "description": input.Description, "enabled": input.Enabled,
		}).Error; err != nil {
			return err
		}
		if err := replaceRolePolicies(tx, input.Key, permissions); err != nil {
			return err
		}
		return model.BumpSyncTopicInTx(tx, model.SyncTopicAuthz)
	})
	if err != nil {
		return err
	}
	return ReloadPolicy()
}

func DeleteRole(db *gorm.DB, key string) error {
	key = strings.TrimSpace(key)
	if !validCustomRoleKey(key) {
		return ErrRoleKeyInvalid
	}
	err := db.Transaction(func(tx *gorm.DB) error {
		var role model.AuthzRole
		if err := model.LockForUpdate(tx).Where(&model.AuthzRole{Key: key}).Take(&role).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrRoleNotFound
			}
			return err
		}
		if role.BuiltIn || isBuiltInRole(key) {
			return ErrRoleBuiltIn
		}
		if err := tx.Where("ptype = ? AND v0 = ?", "p", RoleSubject(key)).Delete(&model.CasbinRule{}).Error; err != nil {
			return err
		}
		if err := tx.Where("ptype = ? AND v1 = ?", "g", RoleSubject(key)).Delete(&model.CasbinRule{}).Error; err != nil {
			return err
		}
		if err := tx.Delete(&role).Error; err != nil {
			return err
		}
		return model.BumpSyncTopicInTx(tx, model.SyncTopicAuthz)
	})
	if err != nil {
		return err
	}
	return ReloadPolicy()
}

func GetUserRoleAssignment(db *gorm.DB, userID int) (RoleAssignment, error) {
	if userID <= 0 {
		return RoleAssignment{}, ErrRoleAssignment
	}
	var rules []model.CasbinRule
	if err := db.Where("ptype = ? AND v0 = ?", "g", UserSubject(userID)).Order("v1 asc").Find(&rules).Error; err != nil {
		return RoleAssignment{}, err
	}
	assignment := RoleAssignment{RoleKeys: []string{}}
	for _, rule := range rules {
		key, ok := strings.CutPrefix(rule.V1, "role:")
		if !ok {
			continue
		}
		if key == managedRoleMarker {
			assignment.Managed = true
			continue
		}
		if !isBuiltInRole(key) {
			assignment.RoleKeys = append(assignment.RoleKeys, key)
		}
	}
	return assignment, nil
}

func SetUserRoleAssignment(db *gorm.DB, userID int, assignment RoleAssignment) error {
	if userID <= 0 || (!assignment.Managed && len(assignment.RoleKeys) > 0) {
		return ErrRoleAssignment
	}
	keys := slices.Clone(assignment.RoleKeys)
	slices.Sort(keys)
	if len(slices.Compact(keys)) != len(keys) {
		return ErrRoleAssignment
	}
	for _, key := range keys {
		if !validCustomRoleKey(key) {
			return ErrRoleAssignment
		}
	}
	err := db.Transaction(func(tx *gorm.DB) error {
		var user model.User
		if err := model.LockForUpdate(tx).Select("id", "role").Where("id = ?", userID).Take(&user).Error; err != nil {
			return err
		}
		if user.Role != common.RoleAdminUser {
			return ErrRoleTargetNotAdmin
		}
		if assignment.Managed && len(keys) > 0 {
			var roles []model.AuthzRole
			if err := model.LockForUpdate(tx).Select("id", "key").
				Where(map[string]any{"key": keys, "built_in": false, "enabled": true}).
				Order(clause.OrderByColumn{Column: clause.Column{Name: "key"}}).Find(&roles).Error; err != nil {
				return err
			}
			if len(roles) != len(keys) {
				return ErrRoleAssignment
			}
		}
		if err := tx.Where("ptype = ? AND v0 = ?", "g", UserSubject(userID)).Delete(&model.CasbinRule{}).Error; err != nil {
			return err
		}
		if assignment.Managed {
			rules := []model.CasbinRule{newRule("g", []string{UserSubject(userID), RoleSubject(managedRoleMarker)})}
			for _, key := range keys {
				rules = append(rules, newRule("g", []string{UserSubject(userID), RoleSubject(key)}))
			}
			if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&rules).Error; err != nil {
				return err
			}
		}
		return model.BumpSyncTopicInTx(tx, model.SyncTopicAuthz)
	})
	if err != nil {
		return err
	}
	return ReloadPolicy()
}

func replaceRolePolicies(tx *gorm.DB, key string, permissions []Permission) error {
	if err := tx.Where("ptype = ? AND v0 = ?", "p", RoleSubject(key)).
		Where("(v4 = ? OR v4 IS NULL) AND (v5 = ? OR v5 IS NULL)", "", "").
		Delete(&model.CasbinRule{}).Error; err != nil {
		return err
	}
	if len(permissions) == 0 {
		return nil
	}
	rules := make([]model.CasbinRule, 0, len(permissions))
	for _, permission := range permissions {
		rules = append(rules, newRule("p", []string{RoleSubject(key), permission.Resource, permission.Action, EffectAllow}))
	}
	return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&rules).Error
}

func normalizeRoleGrants(grants PermissionsMap) ([]Permission, error) {
	permissions := make([]Permission, 0)
	for resource, actions := range grants {
		if !isKnownResource(resource) {
			return nil, ErrRolePermission
		}
		for action, allowed := range actions {
			permission := Permission{Resource: resource, Action: action}
			if !isKnownPermission(permission) || (allowed && isRootOnlyPermission(permission)) {
				return nil, ErrRolePermission
			}
			if allowed {
				permissions = append(permissions, permission)
			}
		}
	}
	slices.SortFunc(permissions, func(a, b Permission) int {
		if order := strings.Compare(a.Resource, b.Resource); order != 0 {
			return order
		}
		return strings.Compare(a.Action, b.Action)
	})
	return permissions, nil
}

func emptyPermissionMatrix() PermissionsMap {
	grants := make(PermissionsMap, len(registry))
	for _, resource := range registry {
		actions := make(map[string]bool, len(resource.Actions))
		for _, action := range resource.Actions {
			actions[action.Action] = false
		}
		grants[resource.Resource] = actions
	}
	return grants
}

func validCustomRoleKey(key string) bool {
	if key == BuiltInRoleRoot || key == BuiltInRoleAdmin || key == managedRoleMarker || len(key) == 0 || len(key) > 64 {
		return false
	}
	for index, char := range key {
		valid := char >= 'a' && char <= 'z' || (index > 0 && (char >= '0' && char <= '9' || char == '-' || char == '_'))
		if !valid {
			return false
		}
	}
	return true
}

func validRoleName(name, description string) bool {
	return name != "" && utf8.RuneCountInString(name) <= 100 && utf8.RuneCountInString(description) <= 1000
}

func isBuiltInRole(key string) bool {
	_, ok := roleSpec(key)
	return ok
}
