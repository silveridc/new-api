package common

import "sync/atomic"

// sentryChannelErrorsEnabled controls only Sentry copies of channel/upstream
// failures. Local logs, usage logs, database errors, and panic reports are not
// affected. It intentionally defaults to false to avoid noisy deployments.
var sentryChannelErrorsEnabled atomic.Bool

func SentryChannelErrorsEnabled() bool {
	return sentryChannelErrorsEnabled.Load()
}

func SetSentryChannelErrorsEnabled(enabled bool) {
	sentryChannelErrorsEnabled.Store(enabled)
}
