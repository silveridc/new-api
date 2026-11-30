package controller

import (
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/service/authz"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// GetPermissionCatalog returns the permission schema used by the client to
// render the permission editor: the registry of resources with their actions
// and display label keys, plus the roles with their baseline grant matrices.
// Defining it in the authz package keeps the schema in a single place.
func GetPermissionCatalog(c *gin.Context) {
	roles, err := authz.ListRoles(model.DB)
	if err != nil {
		writeAuthzError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "",
		"data": gin.H{
			"resources": authz.Catalog(),
			"roles":     roles,
		},
	})
}

type createAuthzRoleRequest struct {
	Key         string
	Name        string
	Description string
	Grants      authz.PermissionsMap
}

type updateAuthzRoleRequest struct {
	Name        string
	Description string
	Enabled     bool
	Grants      authz.PermissionsMap
}

func ListAuthzRoles(c *gin.Context) {
	roles, err := authz.ListRoles(model.DB)
	if err != nil {
		writeAuthzError(c, err)
		return
	}
	common.ApiSuccess(c, roles)
}

func CreateAuthzRole(c *gin.Context) {
	var fields map[string]json.RawMessage
	if err := common.DecodeJson(c.Request.Body, &fields); err != nil || !authzJSONFields(fields, "key", "name", "description", "grants") ||
		common.GetJsonType(fields["key"]) != "string" || common.GetJsonType(fields["name"]) != "string" ||
		common.GetJsonType(fields["description"]) != "string" || !validAuthzGrantJSON(fields["grants"]) {
		writeAuthzError(c, authz.ErrRoleNameInvalid)
		return
	}
	var request createAuthzRoleRequest
	if common.Unmarshal(fields["key"], &request.Key) != nil || common.Unmarshal(fields["name"], &request.Name) != nil ||
		common.Unmarshal(fields["description"], &request.Description) != nil || common.Unmarshal(fields["grants"], &request.Grants) != nil {
		writeAuthzError(c, authz.ErrRoleNameInvalid)
		return
	}
	request.Key = strings.TrimSpace(request.Key)
	request.Name = strings.TrimSpace(request.Name)
	request.Description = strings.TrimSpace(request.Description)
	verificationContext := service.AdminAuthzRoleContext{
		Action: "create", RoleKey: request.Key, Name: request.Name, Description: request.Description,
		Enabled: true, Permissions: authzGrantKeys(request.Grants),
	}
	if requireAdminUserProof(c, service.VerificationScopeAdminAuthzRole, verificationContext) == nil {
		return
	}
	if err := authz.CreateRole(model.DB, authz.RoleInput{
		Key: request.Key, Name: request.Name, Description: request.Description, Enabled: true, Grants: request.Grants,
	}); err != nil {
		writeAuthzError(c, err)
		return
	}
	recordManageAudit(c, "authz.role.create", map[string]any{"role_key": request.Key, "name": request.Name, "permissions": authzGrantKeys(request.Grants)})
	common.ApiSuccess(c, nil)
}

func UpdateAuthzRole(c *gin.Context) {
	var fields map[string]json.RawMessage
	if err := common.DecodeJson(c.Request.Body, &fields); err != nil || !authzJSONFields(fields, "name", "description", "enabled", "grants") ||
		common.GetJsonType(fields["name"]) != "string" || common.GetJsonType(fields["description"]) != "string" ||
		common.GetJsonType(fields["enabled"]) != "boolean" || !validAuthzGrantJSON(fields["grants"]) {
		writeAuthzError(c, authz.ErrRoleNameInvalid)
		return
	}
	var request updateAuthzRoleRequest
	if common.Unmarshal(fields["name"], &request.Name) != nil || common.Unmarshal(fields["description"], &request.Description) != nil ||
		common.Unmarshal(fields["enabled"], &request.Enabled) != nil || common.Unmarshal(fields["grants"], &request.Grants) != nil {
		writeAuthzError(c, authz.ErrRoleNameInvalid)
		return
	}
	key := strings.TrimSpace(c.Param("key"))
	request.Name = strings.TrimSpace(request.Name)
	request.Description = strings.TrimSpace(request.Description)
	verificationContext := service.AdminAuthzRoleContext{
		Action: "update", RoleKey: key, Name: request.Name, Description: request.Description,
		Enabled: request.Enabled, Permissions: authzGrantKeys(request.Grants),
	}
	if requireAdminUserProof(c, service.VerificationScopeAdminAuthzRole, verificationContext) == nil {
		return
	}
	if err := authz.UpdateRole(model.DB, authz.RoleInput{
		Key: key, Name: request.Name, Description: request.Description, Enabled: request.Enabled, Grants: request.Grants,
	}); err != nil {
		writeAuthzError(c, err)
		return
	}
	recordManageAudit(c, "authz.role.update", map[string]any{"role_key": key, "name": request.Name, "enabled": request.Enabled, "permissions": authzGrantKeys(request.Grants)})
	common.ApiSuccess(c, nil)
}

func DeleteAuthzRole(c *gin.Context) {
	key := strings.TrimSpace(c.Param("key"))
	if requireAdminUserProof(c, service.VerificationScopeAdminAuthzRole, service.AdminAuthzRoleDeleteContext{Action: "delete", RoleKey: key}) == nil {
		return
	}
	if err := authz.DeleteRole(model.DB, key); err != nil {
		writeAuthzError(c, err)
		return
	}
	recordManageAudit(c, "authz.role.delete", map[string]any{"role_key": key})
	common.ApiSuccess(c, nil)
}

func GetAdminAuthzAssignment(c *gin.Context) {
	userID, err := strconv.Atoi(c.Param("id"))
	if err != nil || userID <= 0 {
		writeAuthzError(c, authz.ErrRoleAssignment)
		return
	}
	assignment, err := authz.GetUserRoleAssignment(model.DB, userID)
	if err != nil {
		writeAuthzError(c, err)
		return
	}
	common.ApiSuccess(c, assignment)
}

func SetAdminAuthzAssignment(c *gin.Context) {
	userID, err := strconv.Atoi(c.Param("id"))
	if err != nil || userID <= 0 {
		writeAuthzError(c, authz.ErrRoleAssignment)
		return
	}
	var fields map[string]json.RawMessage
	if err := common.DecodeJson(c.Request.Body, &fields); err != nil || !authzJSONFields(fields, "managed", "role_keys") ||
		common.GetJsonType(fields["managed"]) != "boolean" || !validAuthzRoleKeysJSON(fields["role_keys"]) {
		writeAuthzError(c, authz.ErrRoleAssignment)
		return
	}
	var assignment authz.RoleAssignment
	if common.Unmarshal(fields["managed"], &assignment.Managed) != nil || common.Unmarshal(fields["role_keys"], &assignment.RoleKeys) != nil {
		writeAuthzError(c, authz.ErrRoleAssignment)
		return
	}
	roleKeys := slices.Clone(assignment.RoleKeys)
	slices.Sort(roleKeys)
	if requireAdminUserProof(c, service.VerificationScopeAdminAuthzAssignment, service.AdminAuthzAssignmentContext{
		UserID: userID, Managed: assignment.Managed, RoleKeys: roleKeys,
	}) == nil {
		return
	}
	if err := authz.SetUserRoleAssignment(model.DB, userID, assignment); err != nil {
		writeAuthzError(c, err)
		return
	}
	recordManageAuditFor(c, userID, "authz.role.assign", map[string]any{"managed": assignment.Managed, "role_keys": roleKeys})
	common.ApiSuccess(c, nil)
}

func authzJSONFields(fields map[string]json.RawMessage, names ...string) bool {
	if len(fields) != len(names) {
		return false
	}
	for _, name := range names {
		if fields[name] == nil {
			return false
		}
	}
	return true
}

func validAuthzGrantJSON(raw json.RawMessage) bool {
	if common.GetJsonType(raw) != "object" {
		return false
	}
	var resources map[string]json.RawMessage
	if common.Unmarshal(raw, &resources) != nil {
		return false
	}
	for _, rawActions := range resources {
		if common.GetJsonType(rawActions) != "object" {
			return false
		}
		var actions map[string]json.RawMessage
		if common.Unmarshal(rawActions, &actions) != nil {
			return false
		}
		for _, allowed := range actions {
			if common.GetJsonType(allowed) != "boolean" {
				return false
			}
		}
	}
	return true
}

func validAuthzRoleKeysJSON(raw json.RawMessage) bool {
	if common.GetJsonType(raw) != "array" {
		return false
	}
	var keys []json.RawMessage
	if common.Unmarshal(raw, &keys) != nil {
		return false
	}
	for _, key := range keys {
		if common.GetJsonType(key) != "string" {
			return false
		}
	}
	return true
}

func authzGrantKeys(grants authz.PermissionsMap) []string {
	keys := make([]string, 0)
	for resource, actions := range grants {
		for action, allowed := range actions {
			if allowed {
				keys = append(keys, resource+":"+action)
			}
		}
	}
	slices.Sort(keys)
	return keys
}

func writeAuthzError(c *gin.Context, err error) {
	status, code, message := http.StatusInternalServerError, "AUTHZ_INTERNAL_ERROR", "Please try again later."
	switch {
	case errors.Is(err, authz.ErrRoleKeyInvalid), errors.Is(err, authz.ErrRoleNameInvalid), errors.Is(err, authz.ErrRolePermission), errors.Is(err, authz.ErrRoleAssignment):
		status, code, message = http.StatusBadRequest, "AUTHZ_INVALID_REQUEST", "The authorization request is invalid."
	case errors.Is(err, authz.ErrRoleNotFound), errors.Is(err, gorm.ErrRecordNotFound):
		status, code, message = http.StatusNotFound, "AUTHZ_ROLE_NOT_FOUND", "The role or administrator was not found."
	case errors.Is(err, authz.ErrRoleBuiltIn), errors.Is(err, authz.ErrRoleAlreadyExists), errors.Is(err, authz.ErrRoleTargetNotAdmin):
		status, code, message = http.StatusConflict, "AUTHZ_CHANGE_REJECTED", "The authorization change was rejected."
	default:
		_ = c.Error(err)
	}
	common.ApiErrorStatus(c, status, common.NewMessage(message), gin.H{"code": code})
}
