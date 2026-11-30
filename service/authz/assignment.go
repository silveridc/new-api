package authz

import (
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
)

// resolveSubjectRoles returns the role keys assigned to an administrator.
// Administrators without an explicit RBAC assignment retain the legacy admin
// baseline; the marker keeps an intentionally empty assignment restricted.
var resolveSubjectRoles = func(userID int, systemRole int) []string {
	switch {
	case systemRole >= common.RoleRootUser:
		return []string{BuiltInRoleRoot}
	case systemRole >= common.RoleAdminUser:
		e := currentEnforcer()
		if e == nil {
			return nil
		}
		roles, err := e.GetRolesForUser(UserSubject(userID))
		if err != nil {
			return nil
		}
		if !slices.Contains(roles, RoleSubject(managedRoleMarker)) {
			return []string{BuiltInRoleAdmin}
		}
		result := make([]string, 0, len(roles))
		for _, role := range roles {
			if role == RoleSubject(managedRoleMarker) {
				continue
			}
			key, ok := strings.CutPrefix(role, "role:")
			if ok && key != BuiltInRoleRoot && key != BuiltInRoleAdmin {
				result = append(result, key)
			}
		}
		return result
	default:
		return nil
	}
}
