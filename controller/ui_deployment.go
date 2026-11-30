package controller

import (
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// UIDeploymentSettingsRequest is the admin-editable site-wide interface
// configuration. Personal preferences are intentionally absent: the classic /
// next split is a site-wide deployment decision, not a per-user choice.
type UIDeploymentSettingsRequest struct {
	DefaultUiVariant string `json:"default_ui_variant"`
}

func uiDeploymentSettingsSnapshot() gin.H {
	common.OptionMapRWMutex.RLock()
	saved := common.NormalizeUiVariant(common.DefaultUiVariant)
	common.OptionMapRWMutex.RUnlock()
	effective := saved
	if effective == "" || (effective == "next" && !common.NextUIAvailable) {
		effective = "classic"
	}
	return gin.H{
		"default_ui_variant":         effective,
		"saved_ui_variant":           saved,
		"next_ui_available":          common.NextUIAvailable,
		"use_nginx":                  common.UseNginx(),
		"nginx_config_download_path": "/api/ui-deployment/nginx-config",
	}
}

// GetUIDeploymentSettings exposes the site-wide interface and the bundled
// frontend availability to administrators.
func GetUIDeploymentSettings(c *gin.Context) {
	common.ApiSuccess(c, uiDeploymentSettingsSnapshot())
}

// validateUIDeploymentVariantChange is shared by the dedicated deployment API
// and the general option API. It validates changes served by this process only;
// selecting a downloadable nginx template does not change the site setting.
func validateUIDeploymentVariantChange(value string) (string, error) {
	if common.UseNginx() {
		return "", common.NewMessage("With USE_NGINX=true the interface and its default are served by nginx. Update the nginx configuration instead.")
	}
	variant := common.NormalizeUiVariant(value)
	if variant == "" {
		return "", common.NewMessage("Interface must be classic or next")
	}
	if variant == "next" && !common.NextUIAvailable {
		return "", common.NewMessage("The new interface is not bundled in this build")
	}
	return variant, nil
}

// UpdateUIDeploymentSettings changes the site-wide root interface. Only an
// administrator (role >= 10) reaches this handler through AdminAuth. With
// USE_NGINX=true, applying and reloading nginx configuration selects the UI.
func UpdateUIDeploymentSettings(c *gin.Context) {
	var req UIDeploymentSettingsRequest
	if err := common.DecodeJson(c.Request.Body, &req); err != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	variant, err := validateUIDeploymentVariantChange(req.DefaultUiVariant)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if err := model.UpdateOption("DefaultUiVariant", variant); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "ui_deployment.update", map[string]any{
		"default_ui_variant": variant,
	})
	common.ApiSuccess(c, uiDeploymentSettingsSnapshot())
}

// GetUIDeploymentNginxConfig returns a template for one root-path interface.
// An explicit target describes external files, not binary bundle availability.
func GetUIDeploymentNginxConfig(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	query, err := url.ParseQuery(c.Request.URL.RawQuery)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return
	}
	variant := common.ResolveUiVariant()
	if values, present := query["variant"]; present {
		if len(values) != 1 || (values[0] != "classic" && values[0] != "next") {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Interface must be classic or next"))
			return
		}
		variant = values[0]
	}
	c.Header("Content-Type", "text/plain; charset=utf-8")
	c.Header("Content-Disposition", `attachment; filename="new-api-nginx.conf"`)
	c.String(http.StatusOK, buildUIDeploymentNginxConfig(variant))
}

// buildUIDeploymentNginxConfig generates a self-contained http-context template
// for the requested root application, without assuming external files exist.
func buildUIDeploymentNginxConfig(variant string) string {
	directory := "classic"
	if variant == "next" {
		directory = "default"
	}
	useUnixSocket := strings.TrimSpace(os.Getenv("UNIX_SOCKET_PATH")) != ""
	var b strings.Builder
	writeLine := func(format string, args ...any) {
		fmt.Fprintf(&b, format+"\n", args...)
	}
	writeLine("# new-api nginx configuration for USE_NGINX=true")
	writeLine("#")
	writeLine("# Prerequisites:")
	writeLine("#   1. Build both interfaces and preserve their separate output directories:")
	writeLine("#        ./build-both-frontends.sh")
	writeLine("#        mkdir -p /var/www/new-api/web/default /var/www/new-api/web/classic")
	writeLine("#        cp -r web/default/dist /var/www/new-api/web/default/")
	writeLine("#        cp -r web/classic/dist /var/www/new-api/web/classic/")
	writeLine("#      Only the selected root below is served; install its files before applying this template.")
	writeLine("#   2. Run new-api with USE_NGINX=true so the process only serves the gateway routes.")
	writeLine("#      The backend block below matches this process's listener; update it if you change")
	writeLine("#      PORT, HOST or UNIX_SOCKET_PATH.")
	writeLine("#   3. Replace server_name, root and the listen port, then validate, apply and reload nginx.")
	writeLine("#      Downloading a template does not switch the running interface.")
	writeLine("#      The backend does not verify external files or the active nginx configuration.")
	writeLine("#   4. Point TRUSTED_PROXIES at this nginx where it is not on a trusted private network.")
	writeLine("#   5. Clear old CDN entry-page caches when switching roots; refresh already-open browser tabs.")
	writeLine("#")
	writeLine("# Requested root interface: %s (web/%s/dist).", variant, directory)
	writeLine("")
	writeLine("upstream new_api_backend {")
	if useUnixSocket {
		writeLine("    server unix:%s;", strings.TrimSpace(os.Getenv("UNIX_SOCKET_PATH")))
	} else {
		host := strings.TrimSpace(os.Getenv("HOST"))
		if host == "" || host == "0.0.0.0" || host == "::" {
			host = "127.0.0.1"
		}
		port := strings.TrimSpace(os.Getenv("PORT"))
		if port == "" {
			port = "3000"
		}
		writeLine("    server %s:%s;", host, port)
	}
	writeLine("    keepalive 32;")
	writeLine("}")
	writeLine("")
	writeLine("server {")
	writeLine("    listen 80;")
	writeLine("    server_name new-api.example.com;")
	writeLine("")
	writeLine("    root /var/www/new-api/web/%s/dist;", directory)
	writeLine("    index index.html;")
	writeLine("    client_max_body_size 64m;")
	writeLine("")
	writeLine("    # MIME types required by the browser, without a distro-specific mime.types include.")
	writeLine("    types {")
	for _, mimeType := range []string{
		"text/html html;", "text/css css;", "text/javascript js mjs;", "application/json json map;",
		"application/wasm wasm;", "text/plain txt;", "application/xml xml;", "application/manifest+json webmanifest;",
		"image/png png;", "image/jpeg jpg jpeg;", "image/gif gif;", "image/svg+xml svg;", "image/webp webp;",
		"image/avif avif;", "image/x-icon ico;", "font/woff woff;", "font/woff2 woff2;", "font/ttf ttf;",
		"font/otf otf;", "application/vnd.ms-fontobject eot;",
	} {
		writeLine("        %s", mimeType)
	}
	writeLine("    }")
	writeLine("    default_type application/octet-stream;")
	writeLine("")
	// Shared proxy headers, inlined so the file works without distro snippets.
	writeLine("    # Shared proxy settings (no distro-specific include).")
	writeLine("    proxy_http_version 1.1;")
	writeLine("    proxy_set_header Host $host;")
	writeLine("    proxy_set_header X-Real-IP $remote_addr;")
	writeLine("    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;")
	writeLine("    proxy_set_header X-Forwarded-Proto $scheme;")
	writeLine("    proxy_set_header Upgrade $http_upgrade;")
	writeLine("    proxy_set_header Connection $connection_upgrade;")
	writeLine("    proxy_buffering off;")
	writeLine("    proxy_read_timeout 3600s;")
	writeLine("")
	writeLine("    # Management API (including streamed responses).")
	writeLine("    location ^~ /api/ {")
	writeLine("        proxy_pass http://new_api_backend;")
	writeLine("    }")
	writeLine("")
	writeLine("    # OIDC provider endpoints live at the root by protocol convention.")
	writeLine("    location = /.well-known/openid-configuration {")
	writeLine("        proxy_pass http://new_api_backend;")
	writeLine("    }")
	writeLine("    location ^~ /oidc/ {")
	writeLine("        proxy_pass http://new_api_backend;")
	writeLine("    }")
	writeLine("")
	writeLine("    # Gateway protocols, including SSE and websocket relay.")
	writeLine("    location ~ ^/(v1|v1beta|v1beta1|pg|mj)/ {")
	writeLine("        proxy_pass http://new_api_backend;")
	writeLine("    }")
	writeLine("")
	for _, prefix := range []string{"api", "oidc", "v1", "v1beta", "v1beta1", "pg", "mj"} {
		writeLine("    location = /%s {", prefix)
		writeLine("        proxy_pass http://new_api_backend;")
		writeLine("    }")
		writeLine("")
	}
	writeLine("    # Fixed former page URLs only; keep this allowlist aligned with the Go web router.")
	for _, target := range []string{
		"", "/", "/about", "/pricing", "/rankings", "/setup", "/sign-in", "/sign-up", "/forgot-password",
		"/register", "/reset", "/user/reset", "/oauth", "/otp", "/privacy-policy", "/user-agreement",
		"/dashboard", "/dashboard/overview", "/dashboard/models", "/dashboard/flow", "/dashboard/users",
		"/channels", "/chat2link", "/keys", "/models", "/models/deployments", "/playground",
		"/profile", "/redemption-codes", "/request-processing", "/security", "/subscriptions", "/system-info",
		"/task-plugins", "/ui-deployment", "/usage-logs", "/usage-logs/audit", "/usage-logs/drawing",
		"/usage-logs/task", "/users", "/wallet", "/system-settings", "/system-settings/auth",
		"/system-settings/billing", "/system-settings/billing/model-pricing", "/system-settings/billing/payment",
		"/system-settings/content", "/system-settings/content/dashboard", "/system-settings/content/chat",
		"/system-settings/content/drawing", "/system-settings/models", "/system-settings/models/global",
		"/system-settings/models/model-deployment", "/system-settings/operations", "/system-settings/operations/behavior",
		"/system-settings/operations/performance", "/system-settings/request-policies", "/system-settings/security",
		"/system-settings/security/rate-limit", "/system-settings/site", "/system-settings/site/system-info",
	} {
		writeLine("    location = /next%s {", target)
		writeLine(`        add_header Cache-Control "no-store" always;`)
		if target == "" {
			target = "/"
		}
		writeLine("        return 302 %s$is_args$args;", target)
		writeLine("    }")
	}
	writeLine("    location ^~ /next/ {")
	writeLine(`        add_header Cache-Control "no-store" always;`)
	writeLine("        return 404;")
	writeLine("    }")
	writeLine("")
	writeLine("    # Only content-hashed build assets may be cached across reloads.")
	writeLine(`    location ~ "^/(?:assets|static)/.+[.-][0-9a-fA-F]{8,}\.(?:js|css|wasm|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|avif|ico)(?:\.map)?$" {`)
	writeLine("        try_files $uri =404;")
	writeLine(`        add_header Cache-Control "public, max-age=604800, immutable";`)
	writeLine("    }")
	writeLine("")
	for _, prefix := range []string{"assets", "static"} {
		writeLine("    location = /%s {", prefix)
		writeLine("        return 404;")
		writeLine("    }")
		writeLine("    location /%s/ {", prefix)
		writeLine("        try_files $uri =404;")
		writeLine(`        add_header Cache-Control "no-store" always;`)
		writeLine("        etag off;")
		writeLine("        if_modified_since off;")
		writeLine("    }")
		writeLine("")
	}
	writeLine("    # Known public-file suffixes return 404 when missing; dotted page parameters remain SPA routes.")
	writeLine(`    location ~* /[^/]+\.(?:html?|js|mjs|cjs|css|map|json|xml|txt|webmanifest|wasm|ico|png|jpe?g|gif|svg|webp|avif|bmp|tiff?|woff2?|ttf|otf|eot|pdf|zip|gz|br|mp4|webm|mp3|wav|ogg)$ {`)
	writeLine("        try_files $uri =404;")
	writeLine(`        add_header Cache-Control "no-store" always;`)
	writeLine("        etag off;")
	writeLine("        if_modified_since off;")
	writeLine("    }")
	writeLine("")
	writeLine("    # Root application and history routes; entry pages are not stored.")
	writeLine("    location / {")
	writeLine("        try_files $uri $uri/ /index.html;")
	writeLine(`        add_header Cache-Control "no-store" always;`)
	writeLine("        etag off;")
	writeLine("        if_modified_since off;")
	writeLine("    }")
	writeLine("")
	writeLine("    # Backend failures stay JSON instead of falling back to a static page.")
	writeLine("    error_page 502 503 504 = @backend_unavailable;")
	writeLine("    location @backend_unavailable {")
	writeLine("        default_type application/json;")
	writeLine("        return 503 '{\"success\":false,\"message\":\"gateway unavailable\"}';")
	writeLine("    }")
	writeLine("}")
	writeLine("")
	writeLine("# Map used by the gateway location; \"upgrade\" only for websocket handshakes.")
	writeLine("map $http_upgrade $connection_upgrade {")
	writeLine("    default upgrade;")
	writeLine("    ''      close;")
	writeLine("}")
	writeLine("")
	return b.String()
}
