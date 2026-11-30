package controller

import (
	"context"
	"errors"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/alipayofficial"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

// reconcileAlipayOfficialPayment resolves only authenticated gateway facts.
// Generating a checkout does not create an Alipay trade, so a not-found query
// is never enough to release an outstanding, still-payable signed handoff.
func reconcileAlipayOfficialPayment(ctx context.Context, payment *model.AlipayPayment, callerIP string) (string, error) {
	if payment.Status == common.TopUpStatusSuccess {
		return "completed", nil
	}
	if payment.Status == common.TopUpStatusExpired {
		return "closed", nil
	}
	settings := operation_setting.GetAlipayOfficialSetting()
	if settings.AppID != payment.AppId || settings.Sandbox != payment.Sandbox {
		return "pending", common.NewMessage("Official Alipay payment reconciliation is temporarily unavailable")
	}
	privateKey, err := alipayofficial.ParsePrivateKey(settings.MerchantPrivateKey)
	if err != nil {
		return "pending", common.NewMessage("Official Alipay payment reconciliation is temporarily unavailable")
	}
	publicKey, err := alipayofficial.ParsePublicKey(payment.AlipayPublicKey)
	if err != nil {
		return "pending", common.NewMessage("Official Alipay payment reconciliation is temporarily unavailable")
	}
	query := alipayofficial.QueryRequest{AppID: payment.AppId, OutTradeNo: payment.TradeNo, Sandbox: payment.Sandbox, Now: time.Now(), PrivateKey: privateKey, AlipayPublicKey: publicKey}
	trade, err := alipayofficial.QueryTrade(ctx, query, nil)
	if errors.Is(err, alipayofficial.ErrTradeNotFound) {
		// The handoff has an immutable, gateway-enforced absolute deadline.
		// Add a five-minute margin and two signed observations before resolving
		// a handoff that was never submitted. Network/verification errors never
		// become nonexistence, and a fresh form never reuses this trade number.
		if payment.ExpireTime <= 0 || time.Now().Unix() < payment.ExpireTime+5*60 {
			return "pending", nil
		}
		_, again := alipayofficial.QueryTrade(ctx, query, nil)
		if !errors.Is(again, alipayofficial.ErrTradeNotFound) {
			return "pending", nil
		}
		if err := model.CancelAlipayPayment(payment.TradeNo, payment.UserId); err != nil {
			return "pending", err
		}
		return "closed", nil
	}
	if err != nil || trade.OutTradeNo != payment.TradeNo || trade.AmountCents != payment.ExpectedAmountCents ||
		(trade.SellerID != "" && trade.SellerID != payment.SellerId) {
		return "pending", common.NewMessage("Official Alipay payment reconciliation is temporarily unavailable")
	}
	if trade.TradeStatus == "WAIT_BUYER_PAY" {
		if time.Now().Unix() < payment.ExpireTime {
			return "pending", nil
		}
		_ = alipayofficial.CloseTrade(ctx, query, nil)
		// A close response/status error can race successful payment. A fresh,
		// signed query, not the close response, decides what happened.
		resolved, queryErr := alipayofficial.QueryTrade(ctx, query, nil)
		if queryErr != nil || resolved.OutTradeNo != payment.TradeNo || resolved.TradeNo != trade.TradeNo || resolved.AmountCents != payment.ExpectedAmountCents {
			return "pending", common.NewMessage("Official Alipay payment reconciliation is temporarily unavailable")
		}
		trade = resolved
	}
	switch trade.TradeStatus {
	case "TRADE_SUCCESS", "TRADE_FINISHED":
		if _, err := model.CompleteAlipayPayment(payment.TradeNo, trade.TradeNo, trade.AmountCents, payment.AppId, payment.SellerId, callerIP); err != nil {
			return "pending", err
		}
		return "completed", nil
	case "TRADE_CLOSED":
		if err := model.CancelAlipayPayment(payment.TradeNo, payment.UserId); err != nil {
			return "pending", err
		}
		return "closed", nil
	default:
		return "pending", nil
	}
}

func ReconcileAlipayOfficialPayments(c *gin.Context) {
	if middleware.RequireSecurityProof(c, service.VerificationOperation{Scope: service.VerificationScopeAlipayConfigure}) == nil {
		return
	}
	var payments []model.AlipayPayment
	if err := model.DB.Where("status = ? AND expire_time <= ?", common.TopUpStatusPending, common.GetTimestamp()).Order("id").Limit(20).Find(&payments).Error; err != nil {
		common.ApiErrorT(c, "Official Alipay payment reconciliation is temporarily unavailable")
		return
	}
	result := gin.H{"checked": len(payments), "completed": 0, "closed": 0, "pending": 0, "failed": 0}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 45*time.Second)
	defer cancel()
	for _, payment := range payments {
		outcome, err := reconcileAlipayOfficialPayment(ctx, &payment, c.ClientIP())
		if err != nil {
			result["failed"] = result["failed"].(int) + 1
			continue
		}
		result[outcome] = result[outcome].(int) + 1
	}
	recordManageAudit(c, "option.update", map[string]any{"key": "alipay_official.reconcile"})
	common.ApiSuccess(c, result)
}

// Owners can reconcile only their own checkout; order identifiers alone never
// grant access. This endpoint never marks a still-payable order as cancelled.
func ReconcileAlipayOfficialOrder(c *gin.Context) {
	var req struct {
		TradeNo string `json:"trade_no"`
	}
	if common.DecodeJson(c.Request.Body, &req) != nil {
		common.ApiErrorT(c, "Invalid parameters")
		return
	}
	payment, err := model.GetAlipayPaymentByTradeNo(req.TradeNo)
	if err != nil || payment.UserId != c.GetInt("id") {
		common.ApiErrorT(c, "Order not found")
		return
	}
	status, err := reconcileAlipayOfficialPayment(c.Request.Context(), payment, c.ClientIP())
	if err != nil {
		common.ApiErrorT(c, "Official Alipay payment reconciliation is temporarily unavailable")
		return
	}
	common.ApiSuccess(c, gin.H{"status": status})
}
