package router

import (
	"io/fs"
	"net/http"
	"path"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/controller"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/gin-contrib/gzip"
	"github.com/gin-contrib/static"
	"github.com/gin-gonic/gin"
)

// WebAssets holds two independent, root-based dashboard builds. Explicit
// filesystems are rooted at their dist directory; BuildFS may instead contain
// web/classic/dist and web/default/dist. Index bytes include injected analytics.
// The persisted "next" variant names the build stored in web/default/dist.
type WebAssets struct {
	ClassicFS     fs.FS
	DefaultFS     fs.FS
	BuildFS       fs.FS
	IndexPage     []byte
	NextIndexPage []byte
}

type frontendRuntime struct {
	files     static.ServeFileSystem
	index     []byte
	serve     gin.HandlerFunc
	rateLimit gin.HandlerFunc
	variant   string
	available bool
}

const frontendRuntimeKey = "web.frontend.runtime"

var hashedFrontendFilename = regexp.MustCompile(`(?:^|[.-])[a-fA-F0-9]{8,}(?:[.-]|$)`)

// Only fixed former page URLs migrate. Neither assets nor arbitrary suffixes
// are redirected, and the destination never comes from query parameters.
var legacyNextPageTargets = map[string]string{
	"/next":                         "/",
	"/next/":                        "/",
	"/next/about":                   "/about",
	"/next/pricing":                 "/pricing",
	"/next/rankings":                "/rankings",
	"/next/setup":                   "/setup",
	"/next/sign-in":                 "/sign-in",
	"/next/sign-up":                 "/sign-up",
	"/next/forgot-password":         "/forgot-password",
	"/next/register":                "/register",
	"/next/reset":                   "/reset",
	"/next/user/reset":              "/user/reset",
	"/next/oauth":                   "/oauth",
	"/next/otp":                     "/otp",
	"/next/privacy-policy":          "/privacy-policy",
	"/next/user-agreement":          "/user-agreement",
	"/next/dashboard":               "/dashboard",
	"/next/dashboard/overview":      "/dashboard/overview",
	"/next/dashboard/models":        "/dashboard/models",
	"/next/dashboard/flow":          "/dashboard/flow",
	"/next/dashboard/users":         "/dashboard/users",
	"/next/channels":                "/channels",
	"/next/chat2link":               "/chat2link",
	"/next/keys":                    "/keys",
	"/next/models":                  "/models",
	"/next/models/deployments":      "/models/deployments",
	"/next/playground":              "/playground",
	"/next/profile":                 "/profile",
	"/next/redemption-codes":        "/redemption-codes",
	"/next/request-processing":      "/request-processing",
	"/next/security":                "/security",
	"/next/subscriptions":           "/subscriptions",
	"/next/system-info":             "/system-info",
	"/next/task-plugins":            "/task-plugins",
	"/next/ui-deployment":           "/ui-deployment",
	"/next/usage-logs":              "/usage-logs",
	"/next/usage-logs/audit":        "/usage-logs/audit",
	"/next/usage-logs/drawing":      "/usage-logs/drawing",
	"/next/usage-logs/task":         "/usage-logs/task",
	"/next/users":                   "/users",
	"/next/wallet":                  "/wallet",
	"/next/system-settings":         "/system-settings",
	"/next/system-settings/auth":    "/system-settings/auth",
	"/next/system-settings/billing": "/system-settings/billing",
	"/next/system-settings/billing/model-pricing":   "/system-settings/billing/model-pricing",
	"/next/system-settings/billing/payment":         "/system-settings/billing/payment",
	"/next/system-settings/content":                 "/system-settings/content",
	"/next/system-settings/content/dashboard":       "/system-settings/content/dashboard",
	"/next/system-settings/content/chat":            "/system-settings/content/chat",
	"/next/system-settings/content/drawing":         "/system-settings/content/drawing",
	"/next/system-settings/models":                  "/system-settings/models",
	"/next/system-settings/models/global":           "/system-settings/models/global",
	"/next/system-settings/models/model-deployment": "/system-settings/models/model-deployment",
	"/next/system-settings/operations":              "/system-settings/operations",
	"/next/system-settings/operations/behavior":     "/system-settings/operations/behavior",
	"/next/system-settings/operations/performance":  "/system-settings/operations/performance",
	"/next/system-settings/request-policies":        "/system-settings/request-policies",
	"/next/system-settings/security":                "/system-settings/security",
	"/next/system-settings/security/rate-limit":     "/system-settings/security/rate-limit",
	"/next/system-settings/site":                    "/system-settings/site",
	"/next/system-settings/site/system-info":        "/system-settings/site/system-info",
}

func newFrontendRuntime(variant string, build fs.FS, index []byte) *frontendRuntime {
	files := common.EmbedFolder(build, ".")
	return &frontendRuntime{
		files: files, index: index, variant: variant,
		serve:     middleware.ServeFrontendFiles(files),
		rateLimit: middleware.GlobalWebRateLimit(files),
		available: len(index) > 0 && files.Exists("/", "/index.html"),
	}
}

// isFrontendProtocolPath keeps unclaimed API/protocol requests out of the SPA,
// even when a build accidentally contains a file with the same path. Real
// plugin routes have already had their opportunity to handle the request.
func isFrontendProtocolPath(urlPath string) bool {
	first, rest, _ := strings.Cut(strings.TrimPrefix(urlPath, "/"), "/")
	switch first {
	case "api", "oidc", ".well-known", "pg", "mj":
		return true
	}
	if len(first) > 1 && first[0] == 'v' && first[1] >= '0' && first[1] <= '9' {
		return true
	}
	// Midjourney also exposes /:mode/mj/... protocol routes.
	return rest == "mj" || strings.HasPrefix(rest, "mj/")
}

func isFrontendStaticFile(urlPath string) bool {
	switch strings.ToLower(path.Ext(urlPath)) {
	case ".js", ".mjs", ".cjs", ".css", ".map", ".json", ".html", ".htm", ".txt", ".xml", ".webmanifest", ".wasm",
		".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".avif", ".ico", ".bmp", ".tif", ".tiff",
		".woff", ".woff2", ".ttf", ".otf", ".eot", ".pdf", ".zip", ".gz", ".br", ".mp3", ".mp4", ".webm", ".ogg", ".wav":
		return true
	default:
		return false
	}
}

func SetWebRouter(router *gin.Engine, assets WebAssets, pluginDispatcher gin.HandlerFunc) {
	classicFS, defaultFS := assets.ClassicFS, assets.DefaultFS
	if assets.BuildFS != nil {
		if classicFS == nil {
			classicFS, _ = fs.Sub(assets.BuildFS, "web/classic/dist")
		}
		if defaultFS == nil {
			defaultFS, _ = fs.Sub(assets.BuildFS, "web/default/dist")
		}
	}
	classic := newFrontendRuntime("classic", classicFS, assets.IndexPage)
	next := newFrontendRuntime("next", defaultFS, assets.NextIndexPage)
	compress := gzip.Gzip(gzip.DefaultCompression)

	router.NoRoute(
		pluginDispatcher,
		middleware.RouteTag("web"),
		func(c *gin.Context) {
			// Resolve exactly once, then pin the FS, HTML, compression cache and
			// limiter together for the rest of this request.
			selected := classic
			if common.ResolveUiVariant() == "next" && next.available {
				selected = next
			}
			c.Set(frontendRuntimeKey, selected)
			c.Header("Cache-Control", "no-store")
			if c.Request.Method != http.MethodHead && (c.Request.URL.Path == "/index.html" || !selected.files.Exists("/", c.Request.URL.Path)) {
				compress(c)
			}
		},
		middleware.AccessTokenAudit(),
		func(c *gin.Context) {
			c.MustGet(frontendRuntimeKey).(*frontendRuntime).rateLimit(c)
		},
		middleware.Cache(),
		func(c *gin.Context) {
			selected := c.MustGet(frontendRuntimeKey).(*frontendRuntime)
			c.Header("Cache-Version", c.Writer.Header().Get("Cache-Version")+"-"+selected.variant)
			c.Header("Cache-Control", "no-store")
			urlPath := c.Request.URL.Path
			if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
				controller.RelayNotFound(c)
				return
			}
			// Reject traversal and duplicate-slash aliases before the file
			// server can normalize them into a different namespace.
			if urlPath != "/" && path.Clean(urlPath) != strings.TrimSuffix(urlPath, "/") {
				controller.RelayNotFound(c)
				return
			}
			if target, ok := legacyNextPageTargets[urlPath]; ok {
				if c.Request.URL.RawQuery != "" {
					target += "?" + c.Request.URL.RawQuery
				}
				c.Redirect(http.StatusFound, target)
				return
			}
			if isFrontendProtocolPath(urlPath) || urlPath == "/next" || strings.HasPrefix(urlPath, "/next/") {
				controller.RelayNotFound(c)
				return
			}
			// Do not hand index.html to http.FileServer: it redirects to ./ and
			// would bypass the analytics-injected HTML chosen for this request.
			if urlPath != "/" && urlPath != "/index.html" {
				if selected.files.Exists("/", urlPath) {
					extension := strings.ToLower(path.Ext(urlPath))
					if extension != ".html" && extension != ".htm" && hashedFrontendFilename.MatchString(path.Base(urlPath)) {
						c.Header("Cache-Control", "public, max-age=604800, immutable")
					}
					// Dates alone cannot identify a build at a shared root URL.
					// Ignore date validators so switching interfaces with matching
					// mtimes cannot produce a 304 for the previous interface.
					request := c.Request.Clone(c.Request.Context())
					request.Header.Del("If-Modified-Since")
					request.Header.Del("If-Unmodified-Since")
					request.Header.Del("If-Range")
					c.Request = request
					selected.serve(c)
					return
				}
				// Never expose a build directory listing or FileServer redirect.
				if file, err := selected.files.Open(path.Clean(urlPath)); err == nil {
					info, statErr := file.Stat()
					_ = file.Close()
					if statErr == nil && info.IsDir() {
						controller.RelayNotFound(c)
						return
					}
				}
				if urlPath == "/assets" || strings.HasPrefix(urlPath, "/assets/") || urlPath == "/static" || strings.HasPrefix(urlPath, "/static/") || isFrontendStaticFile(urlPath) {
					controller.RelayNotFound(c)
					return
				}
			}
			if c.Request.Method == http.MethodHead {
				c.Header("Content-Type", "text/html; charset=utf-8")
				c.Status(http.StatusOK)
				return
			}
			c.Data(http.StatusOK, "text/html; charset=utf-8", selected.index)
		},
	)
}
