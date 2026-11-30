package common

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/getsentry/sentry-go"
)

// Sentry error reporting contracts:
//   - ERROR-level server logs are reported with ordinary diagnostics preserved;
//     channel/upstream errors are opt-in through SentryChannelErrorsEnabled;
//   - recovered panics are reported with their panic stack;
//   - request_id is attached when the logging context carries one;
//   - credentials and user dialogue/content are redacted from the copy sent
//     to Sentry, while local logs keep their existing bytes.
const sentryMessageLimit = 8192

var (
	// Headers carry credentials whole-line, so their value is replaced before
	// the narrower key/value rules run.
	sentrySecretHeaderPattern = regexp.MustCompile(`(?i)\b(proxy-authorization|authorization|cookie|set-cookie)\b\s*[:=]\s*[^\r\n]+`)
	// key=value, key: value, "key":"value". The token family is matched with
	// word boundaries so max_tokens/completion_tokens stay readable.
	sentrySecretKeyValuePattern = regexp.MustCompile(`(?i)\b(password|passwd|pwd|secret|client_secret|token|access_token|refresh_token|id_token|auth_token|api_key|apikey|api-key|x-api-key|session_id|session|private_key|credential)\b["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;&}\]]+)`)
	sentryBearerPattern         = regexp.MustCompile(`(?i)\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}`)
	sentryKeyPrefixPattern      = regexp.MustCompile(`\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})`)
	sentrySensitiveQueryPattern = regexp.MustCompile(`(?i)(^|[?&])((?:code|state|ticket|invite|password|token|key|secret|signature)=)[^&\s#]+`)
	sentryPrivateKeyPattern     = regexp.MustCompile(`(?s)-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----.*?-----END [A-Z0-9 ]*PRIVATE KEY-----`)
	sentryEmailPattern          = regexp.MustCompile(`[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}`)
	// A marked body/content dump is user dialogue or upstream model output.
	// The marker starts with the JSON key ("messages":) or a log label
	// (request body:), and the dump keeps going to the end of the message,
	// including embedded newlines.
	sentryContentMarkerPattern = regexp.MustCompile(`(?i)\b(?:(?:request|response|upstream|raw|payload)[ _-]?(?:body|content)|messages?|prompts?|inputs?|content|body)\b["']?\s*[:=]\s*`)
	// Driver errors may inline row values without naming them as secrets, as a
	// SQLite RAISE(ABORT) message or a duplicate-key detail does. SQLite
	// syntax/table/column errors carry no row values, so they stay readable.
	sentryDBErrorKeywordPattern = regexp.MustCompile(`(?i)\b(constraint failed|constraint violation|duplicate entry|duplicate key|database is locked|driver: bad connection)\b`)
	sentrySQLStatePattern       = regexp.MustCompile(`(?i)\b(SQLSTATE [0-9A-Z]{5})\b`)
)

// CaptureError reports an ERROR-level diagnostic line to Sentry. It is a
// no-op when Sentry is not initialized, which keeps an empty SENTRY_DSN
// fully disabled. Callers keep writing their local log line as before.
func CaptureError(ctx context.Context, source string, message string) {
	if source == "channel_error" && !SentryChannelErrorsEnabled() {
		return
	}
	hub := hubForContext(ctx)
	if hub == nil {
		return
	}
	event := sentry.NewEvent()
	event.Level = sentry.LevelError
	event.Logger = "new-api"
	event.Message = SanitizeSentryMessage(message)
	if stack := sentry.NewStacktrace(); stack != nil {
		event.Threads = []sentry.Thread{{Stacktrace: stack, Current: true}}
	}
	reportSentryEvent(hub, ctx, source, event)
}

// CapturePanic reports a recovered panic to Sentry. The caller must invoke it
// from the deferred recovery function, where the panic stack is still intact,
// so the event points at the panic origin instead of the logger.
func CapturePanic(ctx context.Context, recovered any, source string) {
	hub := hubForContext(ctx)
	if hub == nil {
		return
	}
	message := SanitizeSentryMessage(fmt.Sprintf("panic: %v", recovered))
	event := sentry.NewEvent()
	event.Level = sentry.LevelFatal
	event.Logger = "new-api"
	event.Message = message
	event.Exception = []sentry.Exception{{
		Type:       "panic",
		Value:      message,
		Stacktrace: sentry.NewStacktrace(),
		Mechanism:  &sentry.Mechanism{Type: "panic", Handled: sentry.Pointer(true)},
	}}
	reportSentryEvent(hub, ctx, source, event)
}

// CaptureHTTPPanic reports a panic recovered by a server middleware. The
// server-wide middleware.PanicRecover handles the panic instead of repanicking
// into sentrygin, so this is the only report. Callers that repanic must not
// call it; the outer recovery will.
func CaptureHTTPPanic(ctx context.Context, recovered any) {
	CapturePanic(ctx, recovered, "http_panic")
}

// FlushSentry gives buffered events a bounded chance to leave the process.
// Callers use it before os.Exit, which skips the deferred flush in main.
func FlushSentry(timeout time.Duration) {
	hub := sentry.CurrentHub()
	if hub == nil || hub.Client() == nil {
		return
	}
	hub.Flush(timeout)
}

func reportSentryEvent(hub *sentry.Hub, ctx context.Context, source string, event *sentry.Event) {
	// Work on a clone: the hub's scope may be shared by other goroutines, so
	// pushing tags onto it would mix request_id values between concurrent
	// requests.
	local := hub.Clone()
	local.Scope().SetTag("source", source)
	if requestID := requestIDFromContext(ctx); requestID != "" {
		local.Scope().SetTag("request_id", requestID)
	}
	local.CaptureEvent(event)
}

// hubForContext prefers the hub sentrygin stored on the request context, so
// the event links to the request scope and trace. It returns nil when Sentry is
// not initialized, which keeps an empty SENTRY_DSN fully disabled.
func hubForContext(ctx context.Context) *sentry.Hub {
	if ctx != nil {
		if hub := sentry.GetHubFromContext(ctx); hub != nil && hub.Client() != nil {
			return hub
		}
	}
	hub := sentry.CurrentHub()
	if hub == nil || hub.Client() == nil {
		return nil
	}
	return hub
}

// PrepareSentryEvent is the client-wide BeforeSend hook. It sanitizes every
// event, including the ones sentrygin captures for HTTP panics, and attaches
// the request_id carried by the request context, which the gin middleware
// cannot see at defer-registration time.
func PrepareSentryEvent(event *sentry.Event, hint *sentry.EventHint) *sentry.Event {
	if event == nil {
		return nil
	}
	event.Message = SanitizeSentryMessage(event.Message)
	for i := range event.Exception {
		event.Exception[i].Value = SanitizeSentryMessage(event.Exception[i].Value)
	}
	for _, crumb := range event.Breadcrumbs {
		if crumb == nil {
			continue
		}
		crumb.Message = SanitizeSentryMessage(crumb.Message)
		crumb.Data = nil
	}
	if event.Request != nil {
		event.Request.URL = SanitizeSentryMessage(event.Request.URL)
		if event.Request.QueryString != "" {
			event.Request.QueryString = strings.TrimPrefix(SanitizeSentryMessage("?"+event.Request.QueryString), "?")
		}
		event.Request.Cookies = ""
		event.Request.Data = ""
		for key, value := range event.Request.Headers {
			// Credential headers are identified by name: a JWT or cookie value
			// carries no key= label to match on.
			if isSentrySecretHeader(key) {
				delete(event.Request.Headers, key)
				continue
			}
			event.Request.Headers[key] = SanitizeSentryMessage(value)
		}
	}
	if event.Tags == nil {
		event.Tags = make(map[string]string)
	}
	if _, ok := event.Tags["request_id"]; !ok && hint != nil {
		if requestID := requestIDFromContext(hint.Context); requestID != "" {
			event.Tags["request_id"] = requestID
		}
	}
	return event
}

func requestIDFromContext(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	// RequestIdKey is a string, so gin.Context.Value resolves it through
	// c.Get even when ContextWithFallback is off.
	requestID, _ := ctx.Value(RequestIdKey).(string)
	return requestID
}

func isSentrySecretHeader(name string) bool {
	normalized := strings.ToLower(strings.TrimSpace(name))
	switch normalized {
	case "authorization", "proxy-authorization", "cookie", "set-cookie",
		"x-api-key", "api-key", "apikey", "x-goog-api-key", "x-upstream-api-key":
		return true
	}
	return strings.Contains(normalized, "token") ||
		strings.Contains(normalized, "secret") ||
		strings.Contains(normalized, "api-key") ||
		strings.Contains(normalized, "apikey")
}

// SanitizeSentryMessage prepares a log line for the Sentry copy. Ordinary
// diagnostic text is preserved; credentials, URLs query values, IP addresses,
// email local parts, driver-inlined values, and user/model content dumps are
// redacted.
func SanitizeSentryMessage(message string) string {
	if message == "" {
		return ""
	}
	message = MaskSensitiveInfo(message)
	message = sentrySecretHeaderPattern.ReplaceAllString(message, "${1}: ***")
	message = sentrySecretKeyValuePattern.ReplaceAllString(message, "${1}: ***")
	message = sentryBearerPattern.ReplaceAllString(message, "${1} ***")
	message = sentryKeyPrefixPattern.ReplaceAllString(message, "***")
	message = sentrySensitiveQueryPattern.ReplaceAllString(message, "${1}${2}***")
	message = sentryPrivateKeyPattern.ReplaceAllString(message, "[private key redacted]")
	message = sentryEmailPattern.ReplaceAllStringFunc(message, MaskEmail)
	message = redactSentryDBDriverDetail(message)
	for _, loc := range sentryContentMarkerPattern.FindAllStringIndex(message, -1) {
		marker := strings.ToLower(strings.TrimSpace(message[loc[0]:loc[1]]))
		prefix := message[:loc[0]]
		// A read-error diagnostic describes the body operation, not a body
		// dump. Recognize its context, never the payload length, and keep
		// scanning for explicit content markers later in the diagnostic.
		if (marker == "body:" || marker == "response body:") &&
			strings.HasSuffix(strings.ToLower(strings.TrimSpace(prefix)), "failed to read") {
			continue
		}
		// Explicit input labels are sensitive even for short unquoted values.
		prefix = strings.TrimRight(prefix, " \t\r\n{[,\"")
		if prefix != "" && !strings.HasSuffix(prefix, " ") {
			prefix += " "
		}
		message = prefix + "[content redacted]"
		break
	}
	if runes := []rune(message); len(runes) > sentryMessageLimit {
		message = string(runes[:sentryMessageLimit]) + "... [truncated]"
	}
	return message
}

// redactSentryDBDriverDetail converges a driver error that reached a log line
// as text. sanitizeDBError does this for errors reported through the database
// callback; this covers application code that formats a raw driver error.
func redactSentryDBDriverDetail(message string) string {
	loc := sentryDBErrorKeywordPattern.FindStringIndex(message)
	if loc == nil {
		return message
	}
	state := ""
	if match := sentrySQLStatePattern.FindString(message[loc[0]:]); match != "" {
		state = " (" + strings.TrimSpace(match) + ")"
	}
	// Keep a leading driver classification ("sqlite error 1:") for triage;
	// only the detail that may carry row values is dropped.
	prefix := message[:loc[0]]
	if cut := strings.LastIndexAny(prefix, ":;"); cut >= 0 {
		prefix = prefix[:cut+1] + " "
	} else {
		prefix = ""
	}
	return prefix + "database driver error" + state + ": [detail redacted]"
}
