package router

import (
	"bytes"
	"compress/gzip"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/alicebob/miniredis/v2"
	"github.com/gin-gonic/gin"
	"github.com/go-redis/redis/v8"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func rootFrontendAssets() WebAssets {
	modified := time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC)
	classic := fstest.MapFS{
		"index.html":                        {Data: []byte("classic raw index")},
		"static/js/shared.0123456789.js":    {Data: []byte("classic script"), ModTime: modified},
		"assets/shared.abcdef1234.js":       {Data: []byte("classic asset"), ModTime: modified},
		"assets/only-classic.abcdef1234.js": {Data: []byte("classic only")},
		"robots.txt":                        {Data: []byte("classic robots"), ModTime: modified},
		"logo.png":                          {Data: []byte("classic logo"), ModTime: modified},
		"manifest.webmanifest":              {Data: []byte("classic manifest")},
		"assets/public.js":                  {Data: []byte("classic public script")},
		"help/page.html":                    {Data: []byte("classic help")},
		"help/page.abcdef1234.HTM":          {Data: []byte("classic hashed HTML")},
		"api/build.json":                    {Data: []byte("must not shadow an API")},
		"oidc/build.json":                   {Data: []byte("must not shadow OIDC")},
		"v1beta/build.json":                 {Data: []byte("must not shadow a protocol")},
	}
	next := fstest.MapFS{
		"index.html":                        {Data: []byte("next raw index")},
		"static/js/shared.0123456789.js":    {Data: []byte("next script"), ModTime: modified},
		"assets/shared.abcdef1234.js":       {Data: []byte("next asset"), ModTime: modified},
		"static/js/only-next.abcdef1234.js": {Data: []byte("next only")},
		"robots.txt":                        {Data: []byte("next robots"), ModTime: modified},
		"logo.png":                          {Data: []byte("next logo"), ModTime: modified},
		"manifest.webmanifest":              {Data: []byte("next manifest")},
		"assets/public.js":                  {Data: []byte("next public script")},
		"help/page.html":                    {Data: []byte("next help")},
		"help/page.abcdef1234.HTM":          {Data: []byte("next hashed HTML")},
		"api/build.json":                    {Data: []byte("must not shadow an API")},
		"oidc/build.json":                   {Data: []byte("must not shadow OIDC")},
		"v1beta/build.json":                 {Data: []byte("must not shadow a protocol")},
	}
	return WebAssets{
		ClassicFS: classic, DefaultFS: next,
		IndexPage: []byte("classic injected index"), NextIndexPage: []byte("next injected index"),
	}
}

func newRootFrontendRouter(t *testing.T, assets WebAssets) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	previousDefault, previousAvailable := common.DefaultUiVariant, common.NextUIAvailable
	previousWebLimit, previousStaticLimit := common.GlobalWebRateLimitEnable, common.GlobalStaticRateLimitEnable
	common.DefaultUiVariant, common.NextUIAvailable = "classic", true
	common.GlobalWebRateLimitEnable, common.GlobalStaticRateLimitEnable = false, false
	t.Cleanup(func() {
		common.DefaultUiVariant, common.NextUIAvailable = previousDefault, previousAvailable
		common.GlobalWebRateLimitEnable, common.GlobalStaticRateLimitEnable = previousWebLimit, previousStaticLimit
	})
	outer := gin.New()
	SetWebRouter(outer, assets, func(c *gin.Context) { c.Next() })
	return outer
}

func TestWebRouterUsesIndependentRootAssetsAndGzipCaches(t *testing.T) {
	outer := newRootFrontendRouter(t, rootFrontendAssets())
	for _, variant := range []string{"classic", "next", "classic", "next"} {
		common.DefaultUiVariant = variant
		for _, tc := range []struct{ path, suffix string }{
			{path: "/", suffix: "injected index"},
			{path: "/index.html", suffix: "injected index"},
			{path: "/wallet?from=payment", suffix: "injected index"},
			{path: "/static/js/shared.0123456789.js", suffix: "script"},
			{path: "/assets/shared.abcdef1234.js", suffix: "asset"},
			{path: "/robots.txt", suffix: "robots"},
			{path: "/logo.png", suffix: "logo"},
		} {
			for _, encoding := range []string{"", "gzip"} {
				request := httptest.NewRequest(http.MethodGet, tc.path, nil)
				request.Header.Set("Accept-Encoding", encoding)
				response := httptest.NewRecorder()
				outer.ServeHTTP(response, request)
				require.Equal(t, http.StatusOK, response.Code, variant+" "+tc.path)
				body := response.Body.Bytes()
				if encoding == "gzip" && tc.suffix != "logo" {
					require.Equal(t, "gzip", response.Header().Get("Content-Encoding"), tc.path)
					reader, err := gzip.NewReader(bytes.NewReader(body))
					require.NoError(t, err)
					body, err = io.ReadAll(reader)
					require.NoError(t, err)
					require.NoError(t, reader.Close())
				}
				assert.Equal(t, variant+" "+tc.suffix, string(body), tc.path)
				assert.Empty(t, response.Header().Get("Location"), tc.path)
			}
		}
	}
}

func TestWebRouterCachePolicyAndValidatorsFollowSelectedBuild(t *testing.T) {
	outer := newRootFrontendRouter(t, rootFrontendAssets())
	for _, variant := range []string{"classic", "next"} {
		common.DefaultUiVariant = variant
		for _, path := range []string{"/", "/index.html", "/pricing?model=example", "/pricing/gpt-4.1", "/robots.txt", "/logo.png", "/manifest.webmanifest", "/assets/public.js", "/help/page.html", "/help/page.abcdef1234.HTM"} {
			response := performPluginRequest(outer, http.MethodGet, path)
			require.Equal(t, http.StatusOK, response.Code, path)
			assert.Contains(t, response.Header().Get("Cache-Control"), "no-store", variant+" "+path)
		}
		for _, path := range []string{"/static/js/shared.0123456789.js", "/assets/shared.abcdef1234.js"} {
			response := performPluginRequest(outer, http.MethodGet, path)
			require.Equal(t, http.StatusOK, response.Code, path)
			assert.Contains(t, response.Header().Get("Cache-Control"), "max-age=", path)
			assert.NotContains(t, response.Header().Get("Cache-Control"), "no-store", path)
		}
	}

	// Even matching modification dates cannot return a previous interface's 304.
	common.DefaultUiVariant = "classic"
	classic := performPluginRequest(outer, http.MethodGet, "/assets/shared.abcdef1234.js")
	common.DefaultUiVariant = "next"
	request := httptest.NewRequest(http.MethodGet, "/assets/shared.abcdef1234.js", nil)
	request.Header.Set("If-Modified-Since", time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC).Format(http.TimeFormat))
	if tag := classic.Header().Get("ETag"); tag != "" {
		request.Header.Set("If-None-Match", tag)
	}
	next := httptest.NewRecorder()
	outer.ServeHTTP(next, request)
	require.Equal(t, http.StatusOK, next.Code)
	assert.Equal(t, "next asset", next.Body.String())
	assert.NotEqual(t, classic.Header().Get("Cache-Version"), next.Header().Get("Cache-Version"))
}

func TestWebRouterDoesNotCrossFallbackOrSwallowMissingResources(t *testing.T) {
	outer := newRootFrontendRouter(t, rootFrontendAssets())
	for _, variant := range []string{"classic", "next"} {
		common.DefaultUiVariant = variant
		paths := []string{
			"/assets", "/assets/", "/static", "/static/", "/static/js/", "/help/",
			"/assets/missing.abcdef1234.js", "/static/js/missing.js", "/missing.js", "/missing.mjs", "/missing.css", "/missing.map", "/missing.png", "/missing.json", "/missing.wasm", "/missing.webmanifest", "/missing.woff2", "/missing.html", "/missing.txt",
			"/api/missing", "/api/build.json", "/v1/missing", "/v1beta/build.json", "/v2/missing", "/pg/missing", "/mj/missing", "/fast/mj/missing",
			"/oidc/build.json", "/.well-known/missing", "/next/assets/shared.abcdef1234.js", "/next/static/js/shared.0123456789.js",
		}
		if variant == "classic" {
			paths = append(paths, "/static/js/only-next.abcdef1234.js")
		} else {
			paths = append(paths, "/assets/only-classic.abcdef1234.js")
		}
		for _, path := range paths {
			t.Run(variant+path, func(t *testing.T) {
				response := performPluginRequest(outer, http.MethodGet, path)
				require.Equal(t, http.StatusNotFound, response.Code)
				assert.Contains(t, response.Header().Get("Content-Type"), "application/json")
				assert.Contains(t, response.Header().Get("Cache-Control"), "no-store")
				assert.Contains(t, response.Body.String(), "Invalid URL")
				assert.Empty(t, response.Header().Get("Location"))
			})
		}
	}
	for _, method := range []string{http.MethodPost, http.MethodPut, http.MethodOptions} {
		response := performPluginRequest(outer, method, "/unknown-page")
		assert.Equal(t, http.StatusNotFound, response.Code, method)
		assert.Contains(t, response.Header().Get("Cache-Control"), "no-store", method)
	}
}

func TestWebRouterMissingDefaultBuildFallsBackAsAWhole(t *testing.T) {
	assets := rootFrontendAssets()
	outer := newRootFrontendRouter(t, assets)
	common.DefaultUiVariant, common.NextUIAvailable = "next", false
	assert.Equal(t, "classic injected index", performPluginRequest(outer, http.MethodGet, "/").Body.String())
	assert.Equal(t, "classic asset", performPluginRequest(outer, http.MethodGet, "/assets/shared.abcdef1234.js").Body.String())

	for _, missing := range []string{"filesystem", "index"} {
		t.Run(missing, func(t *testing.T) {
			incomplete := rootFrontendAssets()
			if missing == "filesystem" {
				incomplete.DefaultFS = nil
			} else {
				incomplete.NextIndexPage = nil
			}
			fallback := newRootFrontendRouter(t, incomplete)
			common.DefaultUiVariant, common.NextUIAvailable = "next", true
			assert.Equal(t, "classic injected index", performPluginRequest(fallback, http.MethodGet, "/wallet").Body.String())
			assert.Equal(t, "classic script", performPluginRequest(fallback, http.MethodGet, "/static/js/shared.0123456789.js").Body.String())
		})
	}

	// Old single-index fixtures remain usable without any embedded filesystem.
	empty := newRootFrontendRouter(t, WebAssets{IndexPage: []byte("classic")})
	assert.Equal(t, "classic", performPluginRequest(empty, http.MethodGet, "/pricing").Body.String())
	assert.Equal(t, http.StatusNotFound, performPluginRequest(empty, http.MethodGet, "/assets/missing.js").Code)
}

type switchingRootFrontendFS struct {
	fs.FS
	onOpen func()
}

func (f *switchingRootFrontendFS) Open(name string) (fs.File, error) {
	if f.onOpen != nil {
		f.onOpen()
	}
	return f.FS.Open(name)
}

func TestWebRouterPinsVariantBeforeAnyFilesystemChecks(t *testing.T) {
	for _, tc := range []struct{ path, body string }{
		{path: "/security", body: "classic injected index"},
		{path: "/assets/shared.abcdef1234.js", body: "classic asset"},
	} {
		t.Run(tc.path, func(t *testing.T) {
			assets := rootFrontendAssets()
			filesystem := &switchingRootFrontendFS{FS: assets.ClassicFS}
			assets.ClassicFS = filesystem
			outer := newRootFrontendRouter(t, assets)
			filesystem.onOpen = func() { common.DefaultUiVariant = "next" }
			response := performPluginRequest(outer, http.MethodGet, tc.path)
			require.Equal(t, http.StatusOK, response.Code)
			assert.Equal(t, "next", common.DefaultUiVariant, "the setting changed during this request")
			assert.Equal(t, tc.body, response.Body.String())
			assert.Equal(t, "next injected index", performPluginRequest(outer, http.MethodGet, "/").Body.String())
		})
	}
}

func TestWebRouterBuildFSKeepsIndependentDistRoots(t *testing.T) {
	assets := rootFrontendAssets()
	build := fstest.MapFS{}
	for _, item := range []struct {
		prefix string
		files  fs.FS
	}{
		{prefix: "web/classic/dist/", files: assets.ClassicFS},
		{prefix: "web/default/dist/", files: assets.DefaultFS},
	} {
		for name, file := range item.files.(fstest.MapFS) {
			build[item.prefix+name] = file
		}
	}
	assets.ClassicFS, assets.DefaultFS, assets.BuildFS = nil, nil, build
	outer := newRootFrontendRouter(t, assets)
	for _, variant := range []string{"classic", "next"} {
		common.DefaultUiVariant = variant
		response := performPluginRequest(outer, http.MethodGet, "/assets/shared.abcdef1234.js")
		require.Equal(t, http.StatusOK, response.Code)
		assert.Equal(t, variant+" asset", response.Body.String())
	}
}

func TestWebRouterKeepsPageAndStaticRateLimitBudgets(t *testing.T) {
	previousRedis, previousClient := common.RedisEnabled, common.RDB
	previousWeb, previousStatic := common.GlobalWebRateLimitEnable, common.GlobalStaticRateLimitEnable
	previousWebNum, previousStaticNum := common.GlobalWebRateLimitNum, common.GlobalStaticRateLimitNum
	previousWebDuration, previousStaticDuration := common.GlobalWebRateLimitDuration, common.GlobalStaticRateLimitDuration
	t.Cleanup(func() {
		common.RedisEnabled, common.RDB = previousRedis, previousClient
		common.GlobalWebRateLimitEnable, common.GlobalStaticRateLimitEnable = previousWeb, previousStatic
		common.GlobalWebRateLimitNum, common.GlobalStaticRateLimitNum = previousWebNum, previousStaticNum
		common.GlobalWebRateLimitDuration, common.GlobalStaticRateLimitDuration = previousWebDuration, previousStaticDuration
	})
	server := miniredis.RunT(t)
	client := redis.NewClient(&redis.Options{Addr: server.Addr()})
	t.Cleanup(func() { require.NoError(t, client.Close()) })
	common.RedisEnabled, common.RDB = true, client
	common.GlobalWebRateLimitEnable, common.GlobalStaticRateLimitEnable = true, true
	common.GlobalWebRateLimitNum, common.GlobalStaticRateLimitNum = 1, 1
	common.GlobalWebRateLimitDuration, common.GlobalStaticRateLimitDuration = 60, 60

	// Build after enabling the limiters; the regular fixture disables them.
	assets := rootFrontendAssets()
	previousDefault, previousAvailable := common.DefaultUiVariant, common.NextUIAvailable
	common.DefaultUiVariant, common.NextUIAvailable = "classic", true
	t.Cleanup(func() { common.DefaultUiVariant, common.NextUIAvailable = previousDefault, previousAvailable })
	outer := gin.New()
	require.NoError(t, outer.SetTrustedProxies(nil))
	SetWebRouter(outer, assets, func(c *gin.Context) { c.Next() })
	for _, tc := range []struct {
		path   string
		status int
	}{
		{path: "/assets/shared.abcdef1234.js", status: http.StatusOK},
		{path: "/security", status: http.StatusOK},
		{path: "/assets/shared.abcdef1234.js", status: http.StatusTooManyRequests},
		{path: "/security", status: http.StatusTooManyRequests},
	} {
		response := performPluginRequest(outer, http.MethodGet, tc.path)
		assert.Equal(t, tc.status, response.Code, tc.path)
	}
}

func TestWebRouterHeadDoesNotWriteHTMLBody(t *testing.T) {
	outer := newRootFrontendRouter(t, rootFrontendAssets())
	for _, path := range []string{"/", "/index.html", "/assets/shared.abcdef1234.js"} {
		response := performPluginRequest(outer, http.MethodHead, path)
		assert.Equal(t, http.StatusOK, response.Code, path)
		assert.Empty(t, strings.TrimSpace(response.Body.String()), path)
	}
}
