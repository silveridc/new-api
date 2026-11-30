package controller

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOfficialAlipayTokenQuoteKeepsExactCreditedQuantity(t *testing.T) {
	setting := operation_setting.GetGeneralSetting()
	previousType, previousQuota, previousPrice := setting.QuotaDisplayType, common.QuotaPerUnit, operation_setting.Price
	setting.QuotaDisplayType = operation_setting.QuotaDisplayTypeTokens
	common.QuotaPerUnit, operation_setting.Price = 1000, 7.3
	t.Cleanup(func() {
		setting.QuotaDisplayType, common.QuotaPerUnit, operation_setting.Price = previousType, previousQuota, previousPrice
	})
	quota, err := alipayOfficialTopUpQuota(1500)
	require.NoError(t, err)
	assert.Equal(t, 1500, quota)
	cents, err := alipayOfficialTopUpAmount(1500, "default")
	require.NoError(t, err)
	assert.EqualValues(t, 1095, cents)
	_, err = alipayOfficialTopUpQuota(common.MaxWalletQuota + 1)
	assert.Error(t, err)
}

func TestOfficialAlipayReturnIsNavigationOnly(t *testing.T) {
	for _, query := range []string{
		"", "?ui=next&trade_status=TRADE_SUCCESS&out_trade_no=fake",
		"?ui=classic&trade_status=TRADE_SUCCESS", "?ui=https://example.invalid",
		"?ui=next&ui=classic&redirect=https://example.invalid&pay=success",
	} {
		t.Run(query, func(t *testing.T) {
			rec := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(rec)
			c.Request = httptest.NewRequest(http.MethodGet, "/api/user/alipay/return"+query, nil)
			AlipayOfficialReturn(c)
			assert.Equal(t, http.StatusSeeOther, rec.Code)
			assert.Equal(t, "/wallet?pay=pending", rec.Header().Get("Location"))
		})
	}
}

func TestOfficialAlipayRejectsAmbiguousNotificationBeforeLookup(t *testing.T) {
	for _, tc := range []struct{ name, target, contentType, body string }{
		{"query parameters", "/api/user/alipay/notify?app_id=duplicate", "application/x-www-form-urlencoded", "app_id=123"},
		{"duplicate form fields", "/api/user/alipay/notify", "application/x-www-form-urlencoded", "app_id=123&app_id=456"},
		{"JSON notification", "/api/user/alipay/notify", "application/json", `{"app_id":"123"}`},
		{"oversized form", "/api/user/alipay/notify", "application/x-www-form-urlencoded", "payload=" + strings.Repeat("a", alipayOfficialBodyLimit+1)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(rec)
			c.Request = httptest.NewRequest(http.MethodPost, tc.target, strings.NewReader(tc.body))
			c.Request.Header.Set("Content-Type", tc.contentType)
			AlipayOfficialNotify(c)
			assert.Equal(t, "failure", rec.Body.String())
		})
	}
}
