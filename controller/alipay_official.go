package controller

import (
	"math"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/alipayofficial"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

const alipayOfficialBodyLimit = 32 << 10

func alipayOfficialConfigView(s operation_setting.AlipayOfficialSetting) gin.H {
	return gin.H{
		"enabled": s.Enabled, "sandbox": s.Sandbox, "product": s.Product,
		"app_id": s.AppID, "seller_id": s.SellerID, "alipay_public_key": s.AlipayPublicKey,
		"exchange_rate": s.ExchangeRate, "merchant_private_key_configured": s.MerchantPrivateKey != "",
	}
}

func GetAlipayOfficialConfig(c *gin.Context) {
	common.ApiSuccess(c, alipayOfficialConfigView(operation_setting.GetAlipayOfficialSetting()))
}

func UpdateAlipayOfficialConfig(c *gin.Context) {
	var req struct {
		Enabled                 *bool   `json:"enabled"`
		Sandbox                 *bool   `json:"sandbox"`
		Product                 *string `json:"product"`
		AppID                   *string `json:"app_id"`
		SellerID                *string `json:"seller_id"`
		AlipayPublicKey         *string `json:"alipay_public_key"`
		ExchangeRate            *string `json:"exchange_rate"`
		MerchantPrivateKey      string  `json:"merchant_private_key"`
		ClearMerchantPrivateKey bool    `json:"clear_merchant_private_key"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, alipayOfficialBodyLimit)
	if common.DecodeJson(c.Request.Body, &req) != nil || req.Enabled == nil || req.Sandbox == nil || req.Product == nil ||
		req.AppID == nil || req.SellerID == nil || req.AlipayPublicKey == nil || req.ExchangeRate == nil {
		common.ApiErrorT(c, "Invalid official Alipay configuration")
		return
	}
	if middleware.RequireSecurityProof(c, service.VerificationOperation{Scope: service.VerificationScopeAlipayConfigure}) == nil {
		return
	}
	candidate := operation_setting.AlipayOfficialSetting{
		Enabled: *req.Enabled, Sandbox: *req.Sandbox, Product: *req.Product,
		AppID: *req.AppID, SellerID: *req.SellerID, AlipayPublicKey: *req.AlipayPublicKey,
		ExchangeRate: *req.ExchangeRate, MerchantPrivateKey: req.MerchantPrivateKey,
	}
	if candidate.Enabled && !requirePaymentCompliance(c) {
		return
	}
	if err := model.UpdateAlipayOfficialSetting(candidate, req.ClearMerchantPrivateKey); err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "option.update", map[string]any{"key": "alipay_official"})
	common.ApiSuccess(c, alipayOfficialConfigView(operation_setting.GetAlipayOfficialSetting()))
}

func isAlipayOfficialTopUpEnabled() bool {
	return operation_setting.IsPaymentComplianceConfirmed() && operation_setting.GetAlipayOfficialSetting().Enabled
}

// alipayOfficialTopUpAmount uses the same historical amount/discount semantics
// as the existing wallet, but rounds to an exact, bounded CNY cent amount.
func alipayOfficialTopUpAmount(amount int64, group string) (int64, error) {
	if amount <= 0 {
		return 0, common.NewMessage("Invalid top-up amount")
	}
	value := decimal.NewFromInt(amount)
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		if common.QuotaPerUnit <= 0 {
			return 0, common.NewMessage("Invalid top-up amount")
		}
		value = value.Div(decimal.NewFromFloat(common.QuotaPerUnit))
	}
	ratio := common.GetTopupGroupRatio(group)
	if ratio == 0 {
		ratio = 1
	}
	price := operation_setting.Price
	if math.IsNaN(price) || math.IsInf(price, 0) || price <= 0 || math.IsNaN(ratio) || math.IsInf(ratio, 0) || ratio <= 0 {
		return 0, common.NewMessage("Invalid top-up amount")
	}
	discount := 1.0
	if preset, ok := operation_setting.GetPaymentSetting().AmountDiscount[int(amount)]; ok && preset > 0 {
		discount = preset
	}
	if math.IsNaN(discount) || math.IsInf(discount, 0) {
		return 0, common.NewMessage("Invalid top-up amount")
	}
	cents := value.Mul(decimal.NewFromFloat(price)).Mul(decimal.NewFromFloat(ratio)).Mul(decimal.NewFromFloat(discount)).Round(2).Shift(2)
	if !cents.IsPositive() || cents.GreaterThan(decimal.NewFromInt(alipayofficial.MaxAmountCents)) {
		return 0, common.NewMessage("Invalid top-up amount")
	}
	return cents.IntPart(), nil
}

func alipayOfficialTopUpQuota(amount int64) (int, error) {
	if operation_setting.GetQuotaDisplayType() != operation_setting.QuotaDisplayTypeTokens {
		return validateTopUpQuota(amount)
	}
	// The existing Epay whole-unit conversion loses fractional USD token
	// top-ups. Official checkout credits the exact quantity it prices.
	quota, err := common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(amount))
	if err != nil || quota <= 0 {
		return 0, common.NewMessage("Invalid top-up amount")
	}
	return quota, nil
}

func GetAlipayOfficialAmount(c *gin.Context) {
	var req AmountRequest
	if !isAlipayOfficialTopUpEnabled() {
		paymentError(c, common.NewMessage("Official Alipay is not configured or enabled"))
		return
	}
	if c.ShouldBindJSON(&req) != nil || req.Amount < getMinTopup() {
		paymentError(c, common.NewMessage("Invalid top-up amount"))
		return
	}
	quota, err := alipayOfficialTopUpQuota(req.Amount)
	if err == nil {
		err = model.ValidateTopUpQuotaCapacity(c.GetInt("id"), quota)
	}
	if err != nil {
		paymentError(c, err)
		return
	}
	group, err := model.GetUserGroup(c.GetInt("id"), true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return
	}
	cents, err := alipayOfficialTopUpAmount(req.Amount, group)
	if err != nil {
		paymentError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "data": float64(cents) / 100})
}

func alipayOfficialCallbackURLs(variant string) (notify, returned string, err error) {
	base, parseErr := url.Parse(service.GetCallbackAddress())
	if parseErr != nil || (base.Scheme != "https" && base.Scheme != "http") || base.Host == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" {
		return "", "", common.NewMessage("Callback URL configuration error")
	}
	base.Path = strings.TrimRight(base.Path, "/") + "/api/user/alipay/notify"
	base.RawPath = ""
	notify = base.String()
	base.Path = strings.TrimSuffix(base.Path, "/notify") + "/return"
	base.RawQuery = url.Values{"ui": {variant}}.Encode()
	return notify, base.String(), nil
}

func alipayOfficialCheckout(c *gin.Context, settings operation_setting.AlipayOfficialSetting, payment *model.AlipayPayment, variant, subject string) (string, map[string]string, error) {
	if variant == "" {
		variant = "classic"
	}
	if variant != "classic" && variant != "next" {
		return "", nil, common.NewMessage("Invalid parameters")
	}
	notify, returned, err := alipayOfficialCallbackURLs(variant)
	if err != nil {
		return "", nil, err
	}
	privateKey, err := alipayofficial.ParsePrivateKey(settings.MerchantPrivateKey)
	if err != nil {
		return "", nil, common.NewMessage("The official Alipay application private key is missing or invalid")
	}
	now := time.Now()
	if payment.CreateTime == 0 {
		payment.CreateTime = now.Unix()
		payment.ExpireTime = payment.CreateTime + model.AlipayPaymentLifetimeSeconds
	}
	gateway, params, err := alipayofficial.BuildCheckout(alipayofficial.Checkout{
		AppID: settings.AppID, TradeNo: payment.TradeNo, Subject: subject,
		NotifyURL: notify, ReturnURL: returned, Product: settings.Product,
		AmountCents: payment.ExpectedAmountCents, Sandbox: settings.Sandbox, Now: now, ExpiresAt: time.Unix(payment.ExpireTime, 0), PrivateKey: privateKey,
	})
	if err != nil {
		return "", nil, common.NewMessage("Failed to start official Alipay payment")
	}
	return gateway, params, nil
}

func RequestAlipayOfficial(c *gin.Context) {
	var req struct {
		Amount    int64  `json:"amount"`
		UIVariant string `json:"ui_variant"`
	}
	settings := operation_setting.GetAlipayOfficialSetting()
	if !isAlipayOfficialTopUpEnabled() {
		paymentError(c, common.NewMessage("Official Alipay is not configured or enabled"))
		return
	}
	if c.ShouldBindJSON(&req) != nil || req.Amount < getMinTopup() {
		paymentError(c, common.NewMessage("Invalid top-up amount"))
		return
	}
	quota, err := alipayOfficialTopUpQuota(req.Amount)
	if err != nil {
		paymentError(c, err)
		return
	}
	if err := model.ValidateTopUpQuotaCapacity(c.GetInt("id"), quota); err != nil {
		paymentError(c, err)
		return
	}
	group, err := model.GetUserGroup(c.GetInt("id"), true)
	if err != nil {
		paymentError(c, common.NewMessage("Failed to get the user group"))
		return
	}
	cents, err := alipayOfficialTopUpAmount(req.Amount, group)
	if err != nil {
		paymentError(c, err)
		return
	}
	payment := &model.AlipayPayment{
		TradeNo: "ALI" + strings.ReplaceAll(common.GetUUID(), "-", ""), UserId: c.GetInt("id"),
		Kind: model.AlipayPaymentKindTopUp, ExpectedAmountCents: cents, CreditedQuota: int64(quota),
		AppId: settings.AppID, SellerId: settings.SellerID, AlipayPublicKey: settings.AlipayPublicKey,
		Sandbox: settings.Sandbox, Product: settings.Product,
		SigningConfigFingerprint: operation_setting.AlipayOfficialSettingFingerprint(settings),
	}
	gateway, params, err := alipayOfficialCheckout(c, settings, payment, req.UIVariant, "New API wallet top-up")
	if err != nil {
		paymentError(c, err)
		return
	}
	storedAmount := req.Amount
	if operation_setting.GetQuotaDisplayType() == operation_setting.QuotaDisplayTypeTokens {
		storedAmount = decimal.NewFromInt(req.Amount).Div(decimal.NewFromFloat(common.QuotaPerUnit)).IntPart()
	}
	order := &model.TopUp{UserId: payment.UserId, Amount: storedAmount, Money: float64(cents) / 100,
		TradeNo: payment.TradeNo, PaymentMethod: model.PaymentMethodAlipayOfficial, PaymentProvider: model.PaymentProviderAlipayOfficial}
	if err := model.InsertAlipayTopUp(order, payment); err != nil {
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "url": gateway, "data": params})
}

func SubscriptionRequestAlipayOfficial(c *gin.Context) {
	var req struct {
		PlanID    int    `json:"plan_id"`
		UIVariant string `json:"ui_variant"`
	}
	settings := operation_setting.GetAlipayOfficialSetting()
	if !isAlipayOfficialTopUpEnabled() {
		paymentError(c, common.NewMessage("Official Alipay is not configured or enabled"))
		return
	}
	if c.ShouldBindJSON(&req) != nil || req.PlanID <= 0 {
		paymentError(c, common.NewMessage("Invalid parameters"))
		return
	}
	plan, err := model.GetSubscriptionPlanById(req.PlanID)
	if err != nil || plan == nil || !plan.Enabled || plan.Currency != "USD" {
		paymentError(c, common.NewMessage("Subscription plan is not enabled"))
		return
	}
	if plan.MaxPurchasePerUser > 0 {
		count, err := model.CountUserSubscriptionsByPlan(c.GetInt("id"), plan.Id)
		if err != nil || count >= int64(plan.MaxPurchasePerUser) {
			paymentError(c, common.NewMessage("Purchase limit for this plan has been reached"))
			return
		}
	}
	rate, err := decimal.NewFromString(settings.ExchangeRate)
	if err != nil || !rate.IsPositive() || math.IsNaN(plan.PriceAmount) || math.IsInf(plan.PriceAmount, 0) || plan.PriceAmount <= 0 {
		paymentError(c, common.NewMessage("Plan amount is too low"))
		return
	}
	cents := decimal.NewFromFloat(plan.PriceAmount).Mul(rate).Round(2).Shift(2)
	if !cents.IsPositive() || cents.GreaterThan(decimal.NewFromInt(alipayofficial.MaxAmountCents)) {
		paymentError(c, common.NewMessage("Plan amount is too low"))
		return
	}
	payment := &model.AlipayPayment{
		TradeNo: "ALISUB" + strings.ReplaceAll(common.GetUUID(), "-", ""), UserId: c.GetInt("id"),
		Kind: model.AlipayPaymentKindSubscription, ExpectedAmountCents: cents.IntPart(),
		AppId: settings.AppID, SellerId: settings.SellerID, AlipayPublicKey: settings.AlipayPublicKey,
		Sandbox: settings.Sandbox, Product: settings.Product,
		SigningConfigFingerprint: operation_setting.AlipayOfficialSettingFingerprint(settings), ExchangeRate: settings.ExchangeRate,
	}
	gateway, params, err := alipayOfficialCheckout(c, settings, payment, req.UIVariant, "New API subscription")
	if err != nil {
		paymentError(c, err)
		return
	}
	order := &model.SubscriptionOrder{UserId: payment.UserId, PlanId: plan.Id, Money: plan.PriceAmount,
		TradeNo: payment.TradeNo, PaymentMethod: model.PaymentMethodAlipayOfficial, PaymentProvider: model.PaymentProviderAlipayOfficial}
	if err := model.InsertAlipaySubscriptionOrder(order, payment, plan); err != nil {
		paymentError(c, common.NewMessage("Failed to create order"))
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "success", "url": gateway, "data": params})
}

// Only asynchronous verified notifications can fulfill an official payment.
// Browser returns contain no trusted authority to mutate wallet or plan state.
func AlipayOfficialReturn(c *gin.Context) {
	c.Redirect(http.StatusSeeOther, "/wallet?pay=pending")
}

func AlipayOfficialNotify(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Header("Content-Type", "text/plain; charset=utf-8")
	fail := func() { c.String(http.StatusOK, "failure") }
	mediaType, _, err := mime.ParseMediaType(c.ContentType())
	if err != nil || mediaType != "application/x-www-form-urlencoded" || c.Request.URL.RawQuery != "" {
		fail()
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, alipayOfficialBodyLimit)
	if c.Request.ParseForm() != nil || len(c.Request.PostForm) == 0 || len(c.Request.PostForm) > 128 {
		fail()
		return
	}
	params := make(map[string]string, len(c.Request.PostForm))
	for key, values := range c.Request.PostForm {
		if len(values) != 1 || len(key) > 128 || len(values[0]) > 8192 {
			fail()
			return
		}
		params[key] = values[0]
	}
	payment, err := model.GetAlipayPaymentByTradeNo(params["out_trade_no"])
	if err != nil || payment == nil {
		fail()
		return
	}
	publicKey, err := alipayofficial.ParsePublicKey(payment.AlipayPublicKey)
	if err != nil || alipayofficial.VerifyNotification(params, publicKey) != nil || params["app_id"] != payment.AppId ||
		params["seller_id"] != payment.SellerId || (params["auth_app_id"] != "" && params["auth_app_id"] != payment.AppId) ||
		(params["trade_status"] != "TRADE_SUCCESS" && params["trade_status"] != "TRADE_FINISHED") {
		fail()
		return
	}
	cents, err := alipayofficial.ParseAmount(params["total_amount"])
	if err != nil || cents != payment.ExpectedAmountCents || params["trade_no"] == "" {
		fail()
		return
	}
	// A known, already-granted trade is acknowledged only after verifying all
	// signed facts again. Other cases are confirmed with a signed server query.
	if payment.Status == common.TopUpStatusSuccess && payment.GatewayTradeNo != nil && *payment.GatewayTradeNo == params["trade_no"] {
		c.String(http.StatusOK, "success")
		return
	}
	settings := operation_setting.GetAlipayOfficialSetting()
	if settings.AppID != payment.AppId || settings.Sandbox != payment.Sandbox {
		fail()
		return
	}
	privateKey, err := alipayofficial.ParsePrivateKey(settings.MerchantPrivateKey)
	if err != nil {
		fail()
		return
	}
	trade, err := alipayofficial.QueryTrade(c.Request.Context(), alipayofficial.QueryRequest{
		AppID: payment.AppId, OutTradeNo: payment.TradeNo, Sandbox: payment.Sandbox, Now: time.Now(),
		PrivateKey: privateKey, AlipayPublicKey: publicKey,
	}, nil)
	if err != nil || trade.OutTradeNo != payment.TradeNo || trade.TradeNo != params["trade_no"] || trade.AmountCents != cents ||
		(trade.SellerID != "" && trade.SellerID != payment.SellerId) ||
		(trade.TradeStatus != "TRADE_SUCCESS" && trade.TradeStatus != "TRADE_FINISHED") {
		fail()
		return
	}
	if _, err := model.CompleteAlipayPayment(payment.TradeNo, trade.TradeNo, cents, payment.AppId, payment.SellerId, c.ClientIP()); err != nil {
		fail()
		return
	}
	c.String(http.StatusOK, "success")
}
