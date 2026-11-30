package common

import (
	"crypto/tls"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

var StartTime = time.Now().Unix() // unit: second
var Version = "v0.0.0-zhaoyj"     // this hard coding will be replaced automatically when building, no need to manually change
var SystemName = "New API"
var Footer = ""
var Logo = ""
var TopUpLink = ""

// var ChatLink = ""
// var ChatLink2 = ""
var QuotaPerUnit = 500 * 1000.0 // $0.002 / 1K tokens
// 保留旧变量以兼容历史逻辑，实际展示由 general_setting.quota_display_type 控制
var DisplayInCurrencyEnabled = true
var DisplayTokenStatEnabled = true
var DrawingEnabled = true
var TaskEnabled = true
var DataExportEnabled = true
var DataExportInterval = 5         // unit: minute
var DataExportDefaultTime = "hour" // unit: minute
var DefaultCollapseSidebar = false // default value of collapse sidebar

// zhaoyj add: 系统默认界面，所有页面与静态资源按同一站点设置选择。
var DefaultUiVariant = "classic"

// NextUIAvailable 表示二进制是否包含新版根路径产物（web/default/dist），由 main 在启动时赋值。
var NextUIAvailable = false

// UseNginx 表示前端静态文件由外部 nginx 提供（USE_NGINX=true），进程只服务网关接口。
// 与 router/main.go 的取值规则保持一致。
func UseNginx() bool {
	return strings.EqualFold(strings.TrimSpace(os.Getenv("USE_NGINX")), "true")
}

// Any options with "Secret", "Token" in its key won't be return by GetOptions

var SessionSecret = uuid.New().String()
var CryptoSecret = uuid.New().String()
var SessionCookieSecure = false

// DefaultLanguage is the DEFAULT_LANGUAGE environment variable: the language of
// server log lines and of text for a reader who states no language: en, zh-CN
// or zh-TW. English when empty.
var DefaultLanguage string
var SessionCookieTrustedURLs []string

const (
	DefaultUserSessionActiveLimit           = 50
	DefaultUserSessionIssuanceLimit         = 100
	DefaultUserSessionIssuanceWindowSeconds = 24 * 60 * 60
	DefaultUserSessionRevokedRetentionDays  = 7
	DefaultUserSessionHourlyAlertThreshold  = 5000
)

var (
	UserSessionActiveLimit           = DefaultUserSessionActiveLimit
	UserSessionIssuanceLimit         = DefaultUserSessionIssuanceLimit
	UserSessionIssuanceWindowSeconds = int64(DefaultUserSessionIssuanceWindowSeconds)
	UserSessionRevokedRetentionDays  = DefaultUserSessionRevokedRetentionDays
	UserSessionHourlyAlertThreshold  = DefaultUserSessionHourlyAlertThreshold
)

var OptionMap map[string]string
var OptionMapRWMutex sync.RWMutex

var ItemsPerPage = 10
var MaxRecentItems = 1000

var PasswordLoginEnabled = true
var PasswordLoginEncryptionEnabled = false
var PasswordRegisterEnabled = true
var EmailVerificationEnabled = false
var GitHubOAuthEnabled = false
var LinuxDOOAuthEnabled = false
var WeChatAuthEnabled = false
var TelegramOAuthEnabled = false

// 每个 OAuth 提供商的注册开关，默认开启以保持历史行为：
// 提供商启用但注册关闭时，已绑定账号仍可登录，只是不再自动建号。
var GitHubOAuthRegisterEnabled = true
var LinuxDOOAuthRegisterEnabled = true
var WeChatAuthRegisterEnabled = true
var TelegramOAuthRegisterEnabled = true
var TurnstileCheckEnabled = false
var RecaptchaCheckEnabled = false
var RegisterEnabled = true

var EmailDomainRestrictionEnabled = false // 是否启用邮箱域名限制
var EmailAliasRestrictionEnabled = false  // 是否启用邮箱别名限制
var EmailDomainWhitelist = []string{
	"gmail.com",
	"163.com",
	"126.com",
	"qq.com",
	"outlook.com",
	"hotmail.com",
	"icloud.com",
	"yahoo.com",
	"foxmail.com",
}
var EmailLoginAuthServerList = []string{
	"smtp.sendcloud.net",
	"smtp.azurecomm.net",
}

var DebugEnabled bool
var MemoryCacheEnabled bool

var LogConsumeEnabled = true

// RecordIpLogEnabled 为管理员全局开关：开启后无视用户自身的 record_ip_log
// 设置，强制在消费/错误日志中记录客户端 IP（合规或风控场景使用）。
var RecordIpLogEnabled = false

var TLSInsecureSkipVerify bool
var InsecureTLSConfig = &tls.Config{InsecureSkipVerify: true}

var SMTPServer = ""
var SMTPPort = 587
var SMTPSSLEnabled = false
var SMTPStartTLSEnabled = false
var SMTPInsecureSkipVerify = false
var SMTPForceAuthLogin = false
var SMTPAccount = ""
var SMTPFrom = ""
var SMTPToken = ""

var GitHubClientId = ""
var GitHubClientSecret = ""
var LinuxDOClientId = ""
var LinuxDOClientSecret = ""
var LinuxDOMinimumTrustLevel = 0

var WeChatServerAddress = ""
var WeChatServerToken = ""
var WeChatAccountQRCodeImageURL = ""

var TurnstileSiteKey = ""
var TurnstileSecretKey = ""

var RecaptchaSiteKey = ""
var RecaptchaSecretKey = ""

var TelegramBotToken = ""
var TelegramBotName = ""

var QuotaForNewUser = 0
var QuotaForInviter = 0
var QuotaForInvitee = 0
var ChannelDisableThreshold = 5.0
var AutomaticDisableChannelEnabled = false
var AutomaticEnableChannelEnabled = false
var QuotaRemindEnabled = true
var QuotaRemindThreshold = 1000

// PreConsumedQuota is retained for old option clients; token reservations now
// use quota_setting.pre_consume_multiplier and the estimated input cost.
var PreConsumedQuota = 500

var RetryTimes = 0

//var RootUserEmail = ""

var IsMasterNode bool

const (
	NodeNameSourceManual   = "manual"
	NodeNameSourceHostname = "hostname"
)

// NodeName 节点名称，优先从 NODE_NAME 环境变量读取，未配置时回退主机名。
// 用于审计日志和后台任务中标识节点身份；多实例部署时建议显式配置稳定 NODE_NAME。
var NodeName = ""

// NodeNameSource records how NodeName was chosen so future instance-management
// reporting can distinguish operator-configured names from automatic fallback.
var NodeNameSource = NodeNameSourceHostname

var NodeNameManuallyConfigured bool

var requestInterval int
var RequestInterval time.Duration

var SyncFrequency int // unit is second

var BatchUpdateEnabled = false
var BatchUpdateInterval int

var RelayTimeout int // unit is second

var RelayIdleConnTimeout int // unit is second

var RelayHTTP2PingIdleTimeout int // seconds without incoming frames before probing; 0 disables probes
var RelayHTTP2PingTimeout int     // seconds to wait for a PING acknowledgement

// RelayResponseHeaderTimeout limits how long the relay transport waits for the
// upstream response headers after the request has been fully written.
// 0 disables it (previous behaviour: wait forever).
//
// Note this is NOT the same as RelayTimeout (http.Client.Timeout), which covers
// the whole response read and therefore breaks legitimate long streaming calls.
// ResponseHeaderTimeout only bounds the wait for the response headers; once the
// headers arrive, streaming is unaffected.
var RelayResponseHeaderTimeout int // unit is second
var RelayMaxIdleConns int
var RelayMaxIdleConnsPerHost int

var GeminiSafetySetting string

// https://docs.cohere.com/docs/safety-modes Type; NONE/CONTEXTUAL/STRICT
var CohereSafetySetting string

const (
	RequestIdKey         = "X-Oneapi-Request-Id"
	UpstreamRequestIdKey = "X-Upstream-Request-Id"
)

const (
	RoleGuestUser  = 0
	RoleCommonUser = 1
	RoleAdminUser  = 10
	RoleRootUser   = 100
)

func IsValidateRole(role int) bool {
	return role == RoleGuestUser || role == RoleCommonUser || role == RoleAdminUser || role == RoleRootUser
}

var (
	FileUploadPermission    = RoleGuestUser
	FileDownloadPermission  = RoleGuestUser
	ImageUploadPermission   = RoleGuestUser
	ImageDownloadPermission = RoleGuestUser
)

// All duration's unit is seconds
// Shouldn't larger then RateLimitKeyExpirationDuration
var (
	GlobalApiRateLimitEnable   bool
	GlobalApiRateLimitNum      int
	GlobalApiRateLimitDuration int64

	GlobalWebRateLimitEnable   bool
	GlobalWebRateLimitNum      int
	GlobalWebRateLimitDuration int64

	GlobalStaticRateLimitEnable   bool
	GlobalStaticRateLimitNum      int
	GlobalStaticRateLimitDuration int64

	CriticalRateLimitEnable   bool
	CriticalRateLimitNum            = 20
	CriticalRateLimitDuration int64 = 20 * 60

	// 会话刷新限流（POST /api/user/auth/refresh）的独立 IP 预算。刷新凭 HttpOnly cookie 与
	// Origin 守卫鉴权，不是可以拿来猜凭据的入口，但共用 CriticalRateLimit 的「每 IP 20 次 /
	// 20 分钟」会被正常浏览自己耗光：访问令牌只有 15 分钟寿命，前端每次整页加载还要恢复一次
	// 会话，同一出口 IP 上几个标签页（或 NAT 后的几个用户）就能超限。一旦超限，刷新被拒，
	// 首个 401 就再也没机会补回令牌，前端会把它当成「登录已过期」并把有效的会话踢回登录页。
	// 登录、注册等真正的凭据入口继续留在 Critical 桶里。
	AuthRefreshRateLimitEnable         = true
	AuthRefreshRateLimitNum            = 60
	AuthRefreshRateLimitDuration int64 = 15 * 60

	UploadRateLimitNum            = 10
	UploadRateLimitDuration int64 = 60

	DownloadRateLimitNum            = 10
	DownloadRateLimitDuration int64 = 60

	// Per-user search rate limit (applies after authentication, keyed by user ID)
	SearchRateLimitEnable         = true
	SearchRateLimitNum            = 10
	SearchRateLimitDuration int64 = 60

	// 邮件发送限流（无鉴权接口的反滥用）。
	// 与 CriticalRateLimit 的区别：后者是「全站共享」的 IP 预算，被登录/注册等
	// 高频接口消耗后，同一 IP 的邮件接口会连带被拒；这里给发信独立的 IP 预算，
	// 并额外按目标邮箱与全站总量收口，三者任一超限即拒绝，避免第三方邮箱被轰炸
	// 或发件域信誉被滥用（邮件轰炸无需登录，是最容易被放大的入口）。
	EmailSendRateLimitEnable = true

	// 每 IP 发信预算：默认 20 次 / 20 分钟（与 CriticalRateLimit 同量级，但独立计数）
	EmailSendIPRateLimitNum            = 20
	EmailSendIPRateLimitDuration int64 = 20 * 60

	// 单邮箱上限：默认 1 小时内最多 5 次（OWASP 忘记密码建议的 3-5 次/小时）。
	// 窗口要足够长才有反轰炸意义：短窗口（如 60 秒 2 次）仍允许每天向同一
	// 受害者投递上千封邮件，而这里把最坏情况压到 120 封/天。
	EmailSendTargetRateLimitNum            = 5
	EmailSendTargetRateLimitDuration int64 = 60 * 60

	// 全站发信总量熔断：默认 100 次 / 10 分钟，防止分布式 IP 换邮箱绕过前两层
	EmailSendGlobalRateLimitNum            = 100
	EmailSendGlobalRateLimitDuration int64 = 10 * 60
)

var RateLimitKeyExpirationDuration = 20 * time.Minute

const (
	UserStatusEnabled  = 1 // don't use 0, 0 is the default value!
	UserStatusDisabled = 2 // also don't use 0
)

const (
	TokenStatusEnabled   = 1 // don't use 0, 0 is the default value!
	TokenStatusDisabled  = 2 // also don't use 0
	TokenStatusExpired   = 3
	TokenStatusExhausted = 4
)

const (
	RedemptionCodeStatusEnabled  = 1 // don't use 0, 0 is the default value!
	RedemptionCodeStatusDisabled = 2 // also don't use 0
	RedemptionCodeStatusUsed     = 3 // also don't use 0
)

const (
	ChannelStatusUnknown          = 0
	ChannelStatusEnabled          = 1 // don't use 0, 0 is the default value!
	ChannelStatusManuallyDisabled = 2 // also don't use 0
	ChannelStatusAutoDisabled     = 3
)

const (
	TopUpStatusPending = "pending"
	TopUpStatusSuccess = "success"
	TopUpStatusFailed  = "failed"
	TopUpStatusExpired = "expired"
)
