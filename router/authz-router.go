package router

import (
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"

	"github.com/gin-gonic/gin"
)

// registerAuthzRoutes mounts the authorization API under its own /authz
// namespace. GET /authz/catalog returns the permission schema (resources,
// actions, and role baselines) used by the client permission editor.
func registerAuthzRoutes(apiRouter *gin.RouterGroup) {
	authzRoute := apiRouter.Group("/authz")
	authzRoute.Use(middleware.AdminAuth(), middleware.DisableCache())
	{
		authzRoute.GET("/catalog", controller.GetPermissionCatalog)
	}
	roleRoute := apiRouter.Group("/authz/roles")
	roleRoute.Use(middleware.RootAuth(), middleware.DisableCache())
	{
		roleRoute.GET("", controller.ListAuthzRoles)
		roleRoute.POST("", middleware.CriticalRateLimit(), controller.CreateAuthzRole)
		roleRoute.PUT("/:key", middleware.CriticalRateLimit(), controller.UpdateAuthzRole)
		roleRoute.DELETE("/:key", middleware.CriticalRateLimit(), controller.DeleteAuthzRole)
	}
	assignmentRoute := apiRouter.Group("/authz/users/:id/roles")
	assignmentRoute.Use(middleware.RootAuth(), middleware.DisableCache())
	{
		assignmentRoute.GET("", controller.GetAdminAuthzAssignment)
		assignmentRoute.PUT("", middleware.CriticalRateLimit(), controller.SetAdminAuthzAssignment)
	}
}
