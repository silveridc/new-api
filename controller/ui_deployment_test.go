package controller

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupUIDeploymentTestDB(t *testing.T) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	previousDefault, previousAvailable := common.DefaultUiVariant, common.NextUIAvailable
	previousMap := common.OptionMap
	t.Cleanup(func() {
		common.DefaultUiVariant, common.NextUIAvailable = previousDefault, previousAvailable
		common.OptionMap = previousMap
	})
	common.DefaultUiVariant, common.NextUIAvailable = "classic", true
	common.OptionMap = map[string]string{"DefaultUiVariant": "classic"}
	t.Setenv("USE_NGINX", "false")

	dsn := fmt.Sprintf("file:%s?mode=memory&cache=shared", strings.ReplaceAll(t.Name(), "/", "_"))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	previousRedis := common.RedisEnabled
	previousLogDB := model.LOG_DB
	originalDB := model.DB
	t.Cleanup(func() {
		common.RedisEnabled = previousRedis
		model.LOG_DB = previousLogDB
		model.DB = originalDB
		if sqlDB, err := db.DB(); err == nil {
			_ = sqlDB.Close()
		}
	})
	common.RedisEnabled = false
	model.DB, model.LOG_DB = db, db
	require.NoError(t, db.AutoMigrate(&model.Option{}, &model.User{}, &model.Log{}, &model.SystemTask{}))
	require.NoError(t, db.Create(&model.User{
		Id:       1,
		Username: "ui-deployment-admin",
		Role:     common.RoleAdminUser,
		Status:   common.UserStatusEnabled,
	}).Error)
}

func TestUIDeploymentSaveBoundaries(t *testing.T) {
	for _, endpoint := range []struct {
		name, path, key string
		role            int
		handler         gin.HandlerFunc
	}{
		{"dedicated admin", "/api/ui-deployment", "default_ui_variant", common.RoleAdminUser, UpdateUIDeploymentSettings},
		{"general root option", "/api/option/", "value", common.RoleRootUser, UpdateOption},
	} {
		for _, tc := range []struct {
			name, variant, message string
			available, nginx, ok   bool
		}{
			{name: "next", variant: "next", available: true, ok: true},
			{name: "classic without next bundle", variant: "classic", ok: true},
			{name: "normalized next", variant: " NEXT ", available: true, ok: true},
			{name: "invalid", variant: "default", available: true, message: "Interface must be classic or next"},
			{name: "empty", variant: "", available: true, message: "Interface must be classic or next"},
			{name: "unavailable", variant: "next", message: "The new interface is not bundled in this build"},
			{name: "nginx classic", variant: "classic", available: true, nginx: true, message: "With USE_NGINX=true"},
			{name: "nginx next", variant: "next", available: true, nginx: true, message: "With USE_NGINX=true"},
		} {
			t.Run(endpoint.name+"/"+tc.name, func(t *testing.T) {
				setupUIDeploymentTestDB(t)
				common.NextUIAvailable = tc.available
				if tc.nginx {
					t.Setenv("USE_NGINX", "true")
				}
				body := fmt.Sprintf(`{"key":"DefaultUiVariant",%q:%q}`, endpoint.key, tc.variant)
				recorder := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(recorder)
				c.Request = httptest.NewRequest(http.MethodPut, endpoint.path, strings.NewReader(body))
				c.Request.Header.Set("Content-Type", "application/json")
				c.Set("id", 1)
				c.Set("role", endpoint.role)
				endpoint.handler(c)

				require.Equal(t, http.StatusOK, recorder.Code)
				var response struct{ Success bool }
				require.NoError(t, common.Unmarshal(recorder.Body.Bytes(), &response))
				assert.Equal(t, tc.ok, response.Success, recorder.Body.String())
				var stored []model.Option
				require.NoError(t, model.DB.Find(&stored).Error)
				if tc.ok {
					want := common.NormalizeUiVariant(tc.variant)
					assert.Equal(t, want, common.DefaultUiVariant)
					assert.Equal(t, want, common.ResolveUiVariant())
					assert.Equal(t, want, common.OptionMap["DefaultUiVariant"])
					require.Len(t, stored, 1)
					assert.Equal(t, model.Option{Key: "DefaultUiVariant", Value: want}, stored[0])
				} else {
					assert.Contains(t, recorder.Body.String(), tc.message)
					assert.Equal(t, "classic", common.DefaultUiVariant)
					assert.Equal(t, "classic", common.OptionMap["DefaultUiVariant"])
					assert.Empty(t, stored, "rejected settings must not be persisted")
				}
			})
		}
	}
}

func TestGetUIDeploymentNginxConfigCoversGatewayAndInterfaces(t *testing.T) {
	previousAvailable, previousDefault := common.NextUIAvailable, common.DefaultUiVariant
	t.Cleanup(func() {
		common.NextUIAvailable, common.DefaultUiVariant = previousAvailable, previousDefault
	})
	t.Setenv("HOST", "0.0.0.0")
	t.Setenv("PORT", "3000")
	t.Setenv("UNIX_SOCKET_PATH", "")
	for _, tc := range []struct {
		name, saved, query, directory string
		available                     bool
	}{
		{"effective next", "next", "", "default", true},
		{"effective classic", "classic", "", "classic", true},
		{"effective fallback", "next", "", "classic", false},
		{"invalid saved fallback", "invalid", "", "classic", true},
		{"explicit classic", "next", "?variant=classic", "classic", true},
		{"external next without bundle", "classic", "?variant=next", "default", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			common.NextUIAvailable, common.DefaultUiVariant = tc.available, tc.saved
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodGet, "/api/ui-deployment/nginx-config"+tc.query, nil)
			GetUIDeploymentNginxConfig(c)

			require.Equal(t, http.StatusOK, recorder.Code)
			config := recorder.Body.String()
			assert.Contains(t, recorder.Header().Get("Content-Disposition"), "new-api-nginx.conf")
			assert.Equal(t, "no-store", recorder.Header().Get("Cache-Control"))
			for _, expected := range []string{
				"root /var/www/new-api/web/" + tc.directory + "/dist;",
				"text/html html;", "text/css css;", "text/javascript js mjs;",
				"location = /assets", "location = /static",
				"server 127.0.0.1:3000;",
				"location ^~ /api/", "location ^~ /oidc/", "location = /.well-known/openid-configuration",
				"location ~ ^/(v1|v1beta|v1beta1|pg|mj)/", "location = /v1", "location = /v1beta",
				"proxy_pass http://new_api_backend;", "proxy_buffering off;", "proxy_read_timeout 3600s;",
				"proxy_set_header Upgrade $http_upgrade;", "proxy_set_header Connection $connection_upgrade;",
				"map $http_upgrade $connection_upgrade", "proxy_set_header X-Forwarded-Proto $scheme;",
				"location /assets/", "location /static/", "try_files $uri =404;",
				"try_files $uri $uri/ /index.html;", `add_header Cache-Control "no-store" always;`,
				`add_header Cache-Control "public, max-age=604800, immutable";`,
				"location = /next {", "location = /next/ {", "return 302 /$is_args$args;",
				"location = /next/wallet {", "return 302 /wallet$is_args$args;",
				"location = /next/dashboard/overview {", "return 302 /dashboard/overview$is_args$args;",
				"location = /next/dashboard/models {", "return 302 /dashboard/models$is_args$args;",
				"location = /next/dashboard/flow {", "return 302 /dashboard/flow$is_args$args;",
				"location = /next/dashboard/users {", "return 302 /dashboard/users$is_args$args;",
				"location = /next/system-settings/billing/payment {", "return 302 /system-settings/billing/payment$is_args$args;",
				"location ^~ /next/ {\n        add_header Cache-Control \"no-store\" always;\n        return 404;",
				"USE_NGINX=true", "reload", "does not verify",
			} {
				assert.Contains(t, config, expected)
			}
			assert.NotContains(t, config, "try_files $uri $uri/ /next/index.html")
			assert.NotContains(t, config, "return 302 /next/")
			assert.NotContains(t, config, "not bundled")
			assert.Equal(t, tc.saved, common.DefaultUiVariant, "downloading must not change the saved interface")
		})
	}

	t.Run("unix socket", func(t *testing.T) {
		t.Setenv("UNIX_SOCKET_PATH", "/run/new-api.sock")
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/ui-deployment/nginx-config?variant=next", nil)
		GetUIDeploymentNginxConfig(c)
		require.Equal(t, http.StatusOK, recorder.Code)
		assert.Contains(t, recorder.Body.String(), "server unix:/run/new-api.sock;")
		assert.NotContains(t, recorder.Body.String(), "server 127.0.0.1:3000;")
	})

	t.Run("static suffixes versus dotted page parameters", func(t *testing.T) {
		recorder := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(recorder)
		c.Request = httptest.NewRequest(http.MethodGet, "/api/ui-deployment/nginx-config?variant=next", nil)
		GetUIDeploymentNginxConfig(c)
		require.Equal(t, http.StatusOK, recorder.Code)
		// Exercise the emitted nginx suffix matcher, not a second hard-coded copy.
		location := regexp.MustCompile(`(?m)^\s*location ~(\*)? (/[^ ]+) \{$`).FindStringSubmatch(recorder.Body.String())
		require.Len(t, location, 3)
		pattern := location[2]
		if location[1] == "*" {
			pattern = "(?i)" + pattern
		}
		typedFile, err := regexp.Compile(pattern)
		require.NoError(t, err)
		for _, tc := range []struct {
			path   string
			static bool
		}{
			{"/pricing/gpt-4.1", false}, {"/models/Qwen2.5-Coder", false}, {"/pricing/vendor.model", false},
			{"/index.html", true}, {"/missing.js", true}, {"/missing.mjs", true}, {"/missing.css", true},
			{"/missing.svg", true}, {"/missing.WOFF2", true}, {"/missing.TIFF", true},
			{"/missing.zip", true}, {"/missing.gz", true}, {"/missing.br", true},
		} {
			assert.Equal(t, tc.static, typedFile.MatchString(tc.path), tc.path)
		}
	})
}

func TestGetUIDeploymentNginxConfigRejectsInvalidVariants(t *testing.T) {
	for _, query := range []string{
		"variant", "variant=", "variant=default", "variant=NEXT", "variant=%20next",
		"variant=next&variant=classic", "variant=next&variant=next", "variant=%2Fnext%2F",
		"variant=%ZZ", "variant=next&ignored=%ZZ", "variant=next;variant=classic",
	} {
		t.Run(query, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(recorder)
			c.Request = httptest.NewRequest(http.MethodGet, "/api/ui-deployment/nginx-config?"+query, nil)
			GetUIDeploymentNginxConfig(c)
			assert.Equal(t, http.StatusBadRequest, recorder.Code)
			assert.Contains(t, recorder.Body.String(), `"success":false`)
			assert.Empty(t, recorder.Header().Get("Content-Disposition"))
		})
	}
}
