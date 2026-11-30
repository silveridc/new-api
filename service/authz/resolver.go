package authz

import "slices"

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/casbin/casbin/v2"
)

// Can reports whether the subject may perform the permission. A superuser role
// short-circuits to allow. Otherwise a per-user override wins, then assigned
// role baselines are combined with deny taking precedence.
func Can(userID int, systemRole int, permission Permission) bool {
	if !isKnownPermission(permission) {
		return false
	}
	if systemRole >= common.RoleRootUser {
		return true
	}
	if systemRole < common.RoleAdminUser || isRootOnlyPermission(permission) {
		return false
	}

	e := currentEnforcer()
	if e == nil {
		return false
	}
	if effect, ok := explicitSubjectEffect(e, UserSubject(userID), permission); ok {
		return effect == EffectAllow
	}
	roles := resolveSubjectRoles(userID, systemRole)
	if slices.ContainsFunc(roles, isSuperuserRole) {
		return true
	}
	return rolesBaselineAllow(e, roles, permission)
}

// Capabilities returns the full resource/action matrix the subject is allowed.
func Capabilities(userID int, systemRole int) PermissionsMap {
	result := make(PermissionsMap, len(registry))
	for _, resource := range registry {
		actions := make(map[string]bool, len(resource.Actions))
		for _, action := range resource.Actions {
			actions[action.Action] = Can(userID, systemRole, Permission{
				Resource: resource.Resource,
				Action:   action.Action,
			})
		}
		result[resource.Resource] = actions
	}
	return result
}

func rolesBaselineAllow(e *casbin.SyncedEnforcer, roles []string, permission Permission) bool {
	hasAllow := false
	for _, role := range roles {
		if isSuperuserRole(role) {
			return true
		}
		effect, ok := explicitSubjectEffect(e, RoleSubject(role), permission)
		if !ok {
			continue
		}
		if effect == EffectDeny {
			return false
		}
		if effect == EffectAllow {
			hasAllow = true
		}
	}
	return hasAllow
}

func explicitSubjectEffect(e *casbin.SyncedEnforcer, subject string, permission Permission) (string, bool) {
	policies, err := e.GetFilteredPolicy(0, subject, permission.Resource, permission.Action)
	if err != nil {
		return "", false
	}
	hasAllow := false
	for _, policy := range policies {
		switch policyEffect(policy) {
		case EffectDeny:
			return EffectDeny, true
		case EffectAllow:
			hasAllow = true
		}
	}
	if hasAllow {
		return EffectAllow, true
	}
	return "", false
}

func policyEffect(policy []string) string {
	if len(policy) < 4 || policy[3] == "" {
		return EffectAllow
	}
	return policy[3]
}
