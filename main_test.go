package main

import (
	"os"
	"testing"

	"github.com/getsentry/sentry-go"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestInitSentryDSN(t *testing.T) {
	for _, tc := range []struct {
		name       string
		configured bool
		dsn        string
		wantDSN    string
		wantError  bool
	}{
		{
			name:    "unset uses deployment default",
			wantDSN: "http://f0b4c0a13c5e212101a29aac545cdba9@sentry.silveridc.internal/9",
		},
		{
			name: "environment overrides default", configured: true,
			dsn: "http://other@127.0.0.1/42", wantDSN: "http://other@127.0.0.1/42",
		},
		{name: "explicit empty disables reporting", configured: true},
		{name: "invalid override reports initialization failure", configured: true, dsn: "invalid-dsn", wantError: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("SENTRY_DSN", tc.dsn)
			if !tc.configured {
				require.NoError(t, os.Unsetenv("SENTRY_DSN"))
			}
			hub := sentry.CurrentHub()
			previousClient, previousEnabled := hub.Client(), sentryEnabled
			hub.BindClient(nil)
			t.Cleanup(func() {
				if client := hub.Client(); client != nil {
					client.Close()
				}
				hub.BindClient(previousClient)
				sentryEnabled = previousEnabled
			})
			err := initSentry()
			if tc.wantError {
				require.Error(t, err)
				assert.False(t, sentryEnabled)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tc.wantDSN != "", sentryEnabled)
			if tc.wantDSN == "" {
				assert.Nil(t, hub.Client())
				return
			}
			require.NotNil(t, hub.Client())
			assert.Equal(t, tc.wantDSN, hub.Client().Options().Dsn)
		})
	}
}
