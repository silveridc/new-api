package model

import (
	"bytes"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/pkg/alipayofficial"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

const (
	AlipayPaymentKindTopUp              = "topup"
	AlipayPaymentKindSubscription       = "subscription"
	AlipayPaymentProductPage            = "page"
	AlipayPaymentProductWap             = "wap"
	AlipayPaymentLifetimeSeconds  int64 = 30 * 60
)

var (
	ErrAlipayPaymentNotFound      = errors.New("official Alipay payment not found")
	ErrAlipayPaymentInvalid       = errors.New("invalid official Alipay payment")
	ErrAlipayPaymentMismatch      = errors.New("official Alipay payment facts mismatch")
	ErrAlipayPaymentStatusInvalid = errors.New("official Alipay payment status invalid")
)

// AlipayPayment holds request-time settlement facts, independently of mutable
// gateway settings and plan prices. It contains only the provider's PUBLIC key.
// Internal settlement/configuration metadata must never enter order-history JSON.
type AlipayPayment struct {
	Id                  int     `json:"id"`
	TradeNo             string  `json:"trade_no" gorm:"type:varchar(64);not null;uniqueIndex"`
	UserId              int     `json:"user_id" gorm:"not null;index"`
	Kind                string  `json:"kind" gorm:"type:varchar(16);not null"`
	ExpectedAmountCents int64   `json:"-" gorm:"type:bigint;not null"` // CNY, including subscriptions priced in USD
	CreditedQuota       int64   `json:"-" gorm:"type:bigint;not null"`
	PlanId              int     `json:"-" gorm:"not null"`
	AppId               string  `json:"-" gorm:"type:varchar(32);not null"`
	SellerId            string  `json:"-" gorm:"type:varchar(32);not null"`
	AlipayPublicKey     string  `json:"-" gorm:"type:text;not null"`
	Sandbox             bool    `json:"-" gorm:"not null"`
	Product             string  `json:"-" gorm:"type:varchar(8);not null"`
	ExchangeRate        string  `json:"-" gorm:"type:varchar(64);not null"` // CNY per USD, required for subscriptions
	PlanSnapshot        string  `json:"-" gorm:"type:text;not null"`
	Status              string  `json:"status" gorm:"type:varchar(16);not null"`
	GatewayTradeNo      *string `json:"-" gorm:"type:varchar(64);uniqueIndex"`
	CreateTime          int64   `json:"create_time" gorm:"type:bigint;not null"`
	ExpireTime          int64   `json:"expire_time" gorm:"type:bigint;not null"`
	CompleteTime        int64   `json:"complete_time" gorm:"type:bigint;not null"`
	// Request-only binding to the configuration used to sign checkout. Never
	// stored or exposed; it includes no usable signing credential.
	SigningConfigFingerprint string `json:"-" gorm:"-"`
}

func validAlipayTradeNo(value string) bool {
	if len(value) == 0 || len(value) > 64 {
		return false
	}
	for _, c := range value {
		if c >= '0' && c <= '9' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c == '_' || c == '-' || c == '.' {
			continue
		}
		return false
	}
	return true
}

func validAlipayNumericID(value string, maxLength int) bool {
	if len(value) == 0 || len(value) > maxLength {
		return false
	}
	for _, c := range value {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

func validateAlipayPaymentSnapshot(payment *AlipayPayment) error {
	if payment == nil || !validAlipayTradeNo(payment.TradeNo) || payment.UserId <= 0 ||
		payment.ExpectedAmountCents <= 0 || payment.ExpectedAmountCents > alipayofficial.MaxAmountCents ||
		!validAlipayNumericID(payment.AppId, 32) || !validAlipayNumericID(payment.SellerId, 32) ||
		len(payment.AlipayPublicKey) > 16384 ||
		payment.Product != AlipayPaymentProductPage && payment.Product != AlipayPaymentProductWap {
		return ErrAlipayPaymentInvalid
	}
	if _, err := alipayofficial.ParsePublicKey(payment.AlipayPublicKey); err != nil {
		return ErrAlipayPaymentInvalid
	}
	if payment.Status != common.TopUpStatusPending && payment.Status != common.TopUpStatusSuccess && payment.Status != common.TopUpStatusExpired {
		return ErrAlipayPaymentStatusInvalid
	}
	if payment.GatewayTradeNo != nil && !validAlipayNumericID(*payment.GatewayTradeNo, 64) {
		return ErrAlipayPaymentInvalid
	}
	if payment.ExchangeRate != "" {
		if len(payment.ExchangeRate) > 64 {
			return ErrAlipayPaymentInvalid
		}
		// Plain decimals only: exponent notation can request an enormous
		// intermediate allocation despite a very small input string.
		integer, fractional, hasPoint := strings.Cut(payment.ExchangeRate, ".")
		if !validAlipayNumericID(integer, 64) || hasPoint && !validAlipayNumericID(fractional, 64) {
			return ErrAlipayPaymentInvalid
		}
		rate, err := decimal.NewFromString(payment.ExchangeRate)
		if err != nil || !rate.IsPositive() {
			return ErrAlipayPaymentInvalid
		}
	}
	switch payment.Kind {
	case AlipayPaymentKindTopUp:
		if payment.PlanId != 0 || payment.PlanSnapshot != "" || payment.CreditedQuota <= 0 {
			return ErrAlipayPaymentInvalid
		}
		if _, err := common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(payment.CreditedQuota)); err != nil {
			return ErrInvalidTopUpQuota
		}
	case AlipayPaymentKindSubscription:
		if payment.PlanId <= 0 || payment.PlanSnapshot == "" || payment.CreditedQuota != 0 {
			return ErrAlipayPaymentInvalid
		}
	default:
		return ErrAlipayPaymentInvalid
	}
	return nil
}

// validateAlipaySubscriptionSnapshot checks the server-side USD plan and the
// exact CNY exchange-rate snapshot. Never derive settlement money from floats.
func validateAlipaySubscriptionSnapshot(payment *AlipayPayment, plan *SubscriptionPlan) error {
	if plan == nil || plan.Id != payment.PlanId || !plan.Enabled || plan.Currency != "USD" ||
		math.IsNaN(plan.PriceAmount) || math.IsInf(plan.PriceAmount, 0) || plan.PriceAmount <= 0 ||
		plan.TotalAmount < 0 || plan.MaxPurchasePerUser < 0 {
		return ErrAlipayPaymentInvalid
	}
	// Bound fixed-duration multipliers before the shared helper converts them
	// into nanoseconds. Calendar durations are stored as database INT values.
	maxSeconds := int64(math.MaxInt64 / int64(time.Second))
	switch plan.DurationUnit {
	case SubscriptionDurationYear, SubscriptionDurationMonth:
		if plan.DurationValue <= 0 || int64(plan.DurationValue) > math.MaxInt32 {
			return ErrAlipayPaymentInvalid
		}
	case SubscriptionDurationDay:
		if plan.DurationValue <= 0 || int64(plan.DurationValue) > maxSeconds/(24*60*60) {
			return ErrAlipayPaymentInvalid
		}
	case SubscriptionDurationHour:
		if plan.DurationValue <= 0 || int64(plan.DurationValue) > maxSeconds/(60*60) {
			return ErrAlipayPaymentInvalid
		}
	case SubscriptionDurationCustom:
		if plan.CustomSeconds <= 0 || plan.CustomSeconds > maxSeconds {
			return ErrAlipayPaymentInvalid
		}
	default:
		return ErrAlipayPaymentInvalid
	}
	if NormalizeResetPeriod(plan.QuotaResetPeriod) == SubscriptionResetCustom &&
		(plan.QuotaResetCustomSeconds <= 0 || plan.QuotaResetCustomSeconds > maxSeconds) {
		return ErrAlipayPaymentInvalid
	}
	if payment.ExchangeRate == "" {
		return ErrAlipayPaymentInvalid
	}
	// Syntax and positivity are already checked by snapshot validation.
	rate, err := decimal.NewFromString(payment.ExchangeRate)
	if err != nil {
		return ErrAlipayPaymentInvalid
	}
	cents := decimal.NewFromFloat(plan.PriceAmount).Mul(rate).Round(2).Shift(2)
	if !cents.Equal(decimal.NewFromInt(payment.ExpectedAmountCents)) {
		return ErrAlipayPaymentMismatch
	}
	return nil
}

// lockAlipayOfficialSnapshotTx serializes checkout creation with configuration
// changes across instances before any ordinary reads establish an MVCC view.
// Private credentials are compared only in memory and never copied to payment.
func lockAlipayOfficialSnapshotTx(tx *gorm.DB, payment *AlipayPayment) error {
	if err := lockAlipayOfficialConfigTx(tx); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrAlipayPaymentInvalid
		}
		return err
	}
	current := operation_setting.GetAlipayOfficialSetting()
	optionKeys := make([]string, 0, 9)
	for key := range current.Options() {
		optionKeys = append(optionKeys, key)
	}
	var options []Option
	if err := lockForUpdate(tx).Where(map[string]any{"key": optionKeys}).Find(&options).Error; err != nil {
		return err
	}
	values := make(map[string]string, len(options))
	for _, option := range options {
		values[option.Key] = option.Value
	}
	persisted, err := operation_setting.AlipayOfficialSettingFromOptions(values)
	if err != nil || persisted != current || !persisted.Enabled || payment.SigningConfigFingerprint == "" ||
		payment.SigningConfigFingerprint != operation_setting.AlipayOfficialSettingFingerprint(current) ||
		payment.SigningConfigFingerprint != operation_setting.AlipayOfficialSettingFingerprint(persisted) ||
		payment.AppId != persisted.AppID || payment.SellerId != persisted.SellerID || payment.Sandbox != persisted.Sandbox ||
		payment.Product != persisted.Product || payment.AlipayPublicKey != persisted.AlipayPublicKey ||
		payment.Kind == AlipayPaymentKindSubscription && payment.ExchangeRate == "" ||
		payment.ExchangeRate != "" && payment.ExchangeRate != persisted.ExchangeRate {
		return ErrAlipayPaymentInvalid
	}
	return nil
}

// InsertAlipayTopUp creates both records atomically. CreditedQuota is the
// already-validated request-time quota; neither creation nor settlement reads
// the current QuotaPerUnit to reinterpret it. Amount is only the legacy whole-USD
// display value and may be zero for a fractional-USD token-denominated request.
func InsertAlipayTopUp(topUp *TopUp, payment *AlipayPayment) error {
	if topUp == nil || payment == nil {
		return ErrAlipayPaymentInvalid
	}
	row, snapshot := *topUp, *payment
	alipayOfficialOptionMu.Lock()
	defer alipayOfficialOptionMu.Unlock()
	if row.Id != 0 || snapshot.Id != 0 || snapshot.GatewayTradeNo != nil || row.CompleteTime != 0 || snapshot.CompleteTime != 0 ||
		row.UserId != snapshot.UserId || row.TradeNo != snapshot.TradeNo || snapshot.Kind != AlipayPaymentKindTopUp ||
		row.Amount < 0 || math.IsNaN(row.Money) || math.IsInf(row.Money, 0) || row.Money <= 0 {
		return ErrAlipayPaymentInvalid
	}
	if row.PaymentProvider != PaymentProviderAlipayOfficial || row.PaymentMethod != PaymentMethodAlipayOfficial {
		return ErrPaymentMethodMismatch
	}
	if row.Status != "" && row.Status != common.TopUpStatusPending || snapshot.Status != "" && snapshot.Status != common.TopUpStatusPending {
		return ErrAlipayPaymentStatusInvalid
	}
	row.Status, snapshot.Status = common.TopUpStatusPending, common.TopUpStatusPending
	if row.CreateTime == 0 {
		row.CreateTime = snapshot.CreateTime
		if row.CreateTime == 0 {
			row.CreateTime = common.GetTimestamp()
		}
	}
	if row.CreateTime <= 0 || row.CreateTime > math.MaxInt64-AlipayPaymentLifetimeSeconds ||
		snapshot.CreateTime != 0 && snapshot.CreateTime != row.CreateTime {
		return ErrAlipayPaymentInvalid
	}
	if snapshot.ExpireTime == 0 {
		snapshot.ExpireTime = row.CreateTime + AlipayPaymentLifetimeSeconds
	}
	if snapshot.ExpireTime != row.CreateTime+AlipayPaymentLifetimeSeconds {
		return ErrAlipayPaymentInvalid
	}
	snapshot.CreateTime = row.CreateTime
	if err := validateAlipayPaymentSnapshot(&snapshot); err != nil {
		return err
	}
	if !decimal.NewFromFloat(row.Money).Shift(2).Equal(decimal.NewFromInt(snapshot.ExpectedAmountCents)) {
		return ErrAlipayPaymentMismatch
	}
	quota, err := common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(snapshot.CreditedQuota))
	if err != nil || quota <= 0 {
		return ErrInvalidTopUpQuota
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := lockAlipayOfficialSnapshotTx(tx, &snapshot); err != nil {
			return err
		}
		var user User
		if err := lockForUpdate(tx).Select("id", "quota").Where("id = ?", row.UserId).First(&user).Error; err != nil {
			return err
		}
		maxCurrentQuota, err := topUpQuotaMaxCurrent(quota)
		if err != nil {
			return err
		}
		if user.Quota > maxCurrentQuota {
			return ErrTopUpQuotaLimitExceeded
		}
		var conflictingOrders int64
		if err := tx.Model(&SubscriptionOrder{}).Where("trade_no = ?", row.TradeNo).Count(&conflictingOrders).Error; err != nil {
			return err
		}
		if conflictingOrders != 0 {
			return ErrAlipayPaymentMismatch
		}
		if err := tx.Create(&row).Error; err != nil {
			return err
		}
		return tx.Create(&snapshot).Error
	})
	if err == nil {
		*topUp, *payment = row, snapshot
	}
	return err
}

// InsertAlipaySubscriptionOrder keeps ordinary order/history Money in USD.
// Only ExpectedAmountCents contains the amount charged by the CNY gateway.
// The supplied plan must still match the persisted server-side plan exactly.
// Pending official orders reserve purchase slots until verified cancellation;
// passing their checkout deadline does not release an unpaid reservation.
// The purchase cap is enforced here, not a second time after a reserved order
// has been paid; fulfillment must honor the accepted request-time entitlement.
func InsertAlipaySubscriptionOrder(order *SubscriptionOrder, payment *AlipayPayment, plan *SubscriptionPlan) error {
	if order == nil || payment == nil || plan == nil {
		return ErrAlipayPaymentInvalid
	}
	row, snapshot, requestedPlan := *order, *payment, *plan
	alipayOfficialOptionMu.Lock()
	defer alipayOfficialOptionMu.Unlock()
	if row.Id != 0 || snapshot.Id != 0 || snapshot.GatewayTradeNo != nil || row.CompleteTime != 0 || snapshot.CompleteTime != 0 ||
		row.UserId != snapshot.UserId || row.TradeNo != snapshot.TradeNo || snapshot.Kind != AlipayPaymentKindSubscription ||
		row.PlanId <= 0 || row.PlanId != requestedPlan.Id || snapshot.PlanId != 0 && snapshot.PlanId != row.PlanId ||
		snapshot.PlanSnapshot != "" || row.ProviderPayload != "" || math.IsNaN(row.Money) || math.IsInf(row.Money, 0) || row.Money <= 0 {
		return ErrAlipayPaymentInvalid
	}
	if row.PaymentProvider != PaymentProviderAlipayOfficial || row.PaymentMethod != PaymentMethodAlipayOfficial {
		return ErrPaymentMethodMismatch
	}
	if row.Status != "" && row.Status != common.TopUpStatusPending || snapshot.Status != "" && snapshot.Status != common.TopUpStatusPending {
		return ErrAlipayPaymentStatusInvalid
	}
	row.Status, snapshot.Status = common.TopUpStatusPending, common.TopUpStatusPending
	if row.CreateTime == 0 {
		row.CreateTime = snapshot.CreateTime
		if row.CreateTime == 0 {
			row.CreateTime = common.GetTimestamp()
		}
	}
	if row.CreateTime <= 0 || row.CreateTime > math.MaxInt64-AlipayPaymentLifetimeSeconds ||
		snapshot.CreateTime != 0 && snapshot.CreateTime != row.CreateTime {
		return ErrAlipayPaymentInvalid
	}
	if snapshot.ExpireTime == 0 {
		snapshot.ExpireTime = row.CreateTime + AlipayPaymentLifetimeSeconds
	}
	if snapshot.ExpireTime != row.CreateTime+AlipayPaymentLifetimeSeconds {
		return ErrAlipayPaymentInvalid
	}
	snapshot.CreateTime, snapshot.PlanId = row.CreateTime, row.PlanId
	requestedPlan.NormalizeDefaults()
	requestedJSON, err := common.Marshal(&requestedPlan)
	if err != nil {
		return ErrAlipayPaymentInvalid
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := lockAlipayOfficialSnapshotTx(tx, &snapshot); err != nil {
			return err
		}
		var persistedPlan SubscriptionPlan
		if err := lockForUpdate(tx).Where("id = ?", row.PlanId).First(&persistedPlan).Error; err != nil {
			return err
		}
		persistedPlan.NormalizeDefaults()
		planJSON, err := common.Marshal(&persistedPlan)
		if err != nil {
			return ErrAlipayPaymentInvalid
		}
		if !bytes.Equal(planJSON, requestedJSON) || !decimal.NewFromFloat(row.Money).Equal(decimal.NewFromFloat(persistedPlan.PriceAmount)) {
			return ErrAlipayPaymentMismatch
		}
		snapshot.PlanSnapshot = string(planJSON)
		if err := validateAlipayPaymentSnapshot(&snapshot); err != nil {
			return err
		}
		if err := validateAlipaySubscriptionSnapshot(&snapshot, &persistedPlan); err != nil {
			return err
		}
		var user User
		if err := lockForUpdate(tx).Select("id").Where("id = ?", row.UserId).First(&user).Error; err != nil {
			return err
		}
		if persistedPlan.MaxPurchasePerUser > 0 {
			// The first ordinary read occurs only after the user lock. This also
			// gives MySQL repeatable-read counts a post-predecessor snapshot.
			var used, reserved int64
			if err := tx.Model(&UserSubscription{}).Where("user_id = ? AND plan_id = ?", row.UserId, row.PlanId).Count(&used).Error; err != nil {
				return err
			}
			if err := tx.Model(&AlipayPayment{}).
				Where("user_id = ? AND plan_id = ? AND kind = ? AND status = ?", row.UserId, row.PlanId, AlipayPaymentKindSubscription, common.TopUpStatusPending).
				Count(&reserved).Error; err != nil {
				return err
			}
			limit := int64(persistedPlan.MaxPurchasePerUser)
			if used >= limit || reserved >= limit-used {
				return common.NewMessage("A subscription purchase is already pending or the purchase limit has been reached")
			}
		}
		var conflictingTopUps int64
		if err := tx.Model(&TopUp{}).Where("trade_no = ?", row.TradeNo).Count(&conflictingTopUps).Error; err != nil {
			return err
		}
		if conflictingTopUps != 0 {
			return ErrAlipayPaymentMismatch
		}
		if err := tx.Create(&row).Error; err != nil {
			return err
		}
		return tx.Create(&snapshot).Error
	})
	if err == nil {
		*order, *payment = row, snapshot
	}
	return err
}

// GetAlipayPaymentByTradeNo is an internal callback lookup: callers must verify
// the signature with this order's key before invoking CompleteAlipayPayment.
// Returning this object as JSON never exposes the verification snapshots.
func GetAlipayPaymentByTradeNo(tradeNo string) (*AlipayPayment, error) {
	if !validAlipayTradeNo(tradeNo) {
		return nil, ErrAlipayPaymentInvalid
	}
	var payment AlipayPayment
	if err := DB.Where("trade_no = ?", tradeNo).First(&payment).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAlipayPaymentNotFound
		}
		return nil, err
	}
	if payment.TradeNo != tradeNo {
		return nil, ErrAlipayPaymentMismatch
	}
	return &payment, nil
}

// CancelAlipayPayment is an internal settlement operation. The caller MUST first
// authenticate a gateway response proving this exact merchant order is closed
// and unpaid. A browser request, elapsed ExpireTime, or unsigned result is never
// sufficient. There is no wall-clock auto-expiry: pending subscription slots are
// released only by this verified, transactional transition.
func CancelAlipayPayment(tradeNo string, userId int) error {
	if !validAlipayTradeNo(tradeNo) || userId <= 0 {
		return ErrAlipayPaymentInvalid
	}
	return DB.Transaction(func(tx *gorm.DB) error {
		var payment AlipayPayment
		if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&payment).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrAlipayPaymentNotFound
			}
			return err
		}
		if payment.TradeNo != tradeNo || payment.UserId != userId {
			return ErrAlipayPaymentMismatch
		}
		if err := validateAlipayPaymentSnapshot(&payment); err != nil {
			return err
		}
		if payment.Status == common.TopUpStatusSuccess || payment.GatewayTradeNo != nil ||
			payment.Status == common.TopUpStatusPending && payment.CompleteTime != 0 ||
			payment.Status == common.TopUpStatusExpired && payment.CompleteTime <= 0 {
			return ErrAlipayPaymentStatusInvalid
		}
		var associatedOrder any
		var associatedStatus string
		var associatedCompleteTime int64
		switch payment.Kind {
		case AlipayPaymentKindTopUp:
			var topUp TopUp
			if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&topUp).Error; err != nil {
				return err
			}
			if topUp.PaymentProvider != PaymentProviderAlipayOfficial || topUp.PaymentMethod != PaymentMethodAlipayOfficial {
				return ErrPaymentMethodMismatch
			}
			if topUp.TradeNo != tradeNo || topUp.UserId != userId || topUp.Amount < 0 ||
				math.IsNaN(topUp.Money) || math.IsInf(topUp.Money, 0) ||
				!decimal.NewFromFloat(topUp.Money).Shift(2).Equal(decimal.NewFromInt(payment.ExpectedAmountCents)) {
				return ErrAlipayPaymentMismatch
			}
			associatedOrder, associatedStatus, associatedCompleteTime = &topUp, topUp.Status, topUp.CompleteTime
		case AlipayPaymentKindSubscription:
			var order SubscriptionOrder
			if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&order).Error; err != nil {
				return err
			}
			if order.PaymentProvider != PaymentProviderAlipayOfficial || order.PaymentMethod != PaymentMethodAlipayOfficial {
				return ErrPaymentMethodMismatch
			}
			var plan SubscriptionPlan
			if err := common.UnmarshalJsonStr(payment.PlanSnapshot, &plan); err != nil {
				return ErrAlipayPaymentInvalid
			}
			if err := validateAlipaySubscriptionSnapshot(&payment, &plan); err != nil {
				return err
			}
			if order.TradeNo != tradeNo || order.UserId != userId || order.PlanId != payment.PlanId ||
				math.IsNaN(order.Money) || math.IsInf(order.Money, 0) ||
				!decimal.NewFromFloat(order.Money).Equal(decimal.NewFromFloat(plan.PriceAmount)) {
				return ErrAlipayPaymentMismatch
			}
			// Serialize releasing the reserved slot with new checkout creation.
			var user User
			if err := lockForUpdate(tx).Select("id").Where("id = ?", userId).First(&user).Error; err != nil {
				return err
			}
			var historyCount int64
			if err := tx.Model(&TopUp{}).Where("trade_no = ?", tradeNo).Count(&historyCount).Error; err != nil {
				return err
			}
			if historyCount != 0 {
				return ErrAlipayPaymentMismatch
			}
			associatedOrder, associatedStatus, associatedCompleteTime = &order, order.Status, order.CompleteTime
		}
		if associatedStatus != payment.Status || associatedCompleteTime != payment.CompleteTime {
			return ErrAlipayPaymentStatusInvalid
		}
		if payment.Status == common.TopUpStatusExpired {
			return nil
		}
		updates := map[string]any{"status": common.TopUpStatusExpired, "complete_time": common.GetTimestamp()}
		result := tx.Model(associatedOrder).Where("status = ?", common.TopUpStatusPending).Updates(updates)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrAlipayPaymentStatusInvalid
		}
		result = tx.Model(&AlipayPayment{}).Where("id = ? AND status = ?", payment.Id, common.TopUpStatusPending).Updates(updates)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrAlipayPaymentStatusInvalid
		}
		return nil
	})
}

// CompleteAlipayPayment settles a signature-verified TRADE_SUCCESS or
// TRADE_FINISHED notification. All expected facts are checked even on repeats.
// GatewayTradeNo freezes the first valid provider transaction; uniqueness also
// prevents that transaction being used for a second merchant order.
// No live feature toggle, exchange rate, QuotaPerUnit, or plan is consulted.
func CompleteAlipayPayment(tradeNo, gatewayTradeNo string, amountCents int64, appId, sellerId, callerIP string) (alreadyDone bool, err error) {
	if !validAlipayTradeNo(tradeNo) || !validAlipayNumericID(gatewayTradeNo, 64) ||
		!validAlipayNumericID(appId, 32) || !validAlipayNumericID(sellerId, 32) ||
		amountCents <= 0 || amountCents > alipayofficial.MaxAmountCents {
		return false, ErrAlipayPaymentInvalid
	}
	var payment AlipayPayment
	var quotaToAdd int
	var money float64
	var planTitle string
	var refreshGroup bool
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&payment).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return ErrAlipayPaymentNotFound
			}
			return err
		}
		if err := validateAlipayPaymentSnapshot(&payment); err != nil {
			return err
		}
		if payment.TradeNo != tradeNo || payment.ExpectedAmountCents != amountCents || payment.AppId != appId || payment.SellerId != sellerId ||
			payment.GatewayTradeNo != nil && *payment.GatewayTradeNo != gatewayTradeNo {
			return ErrAlipayPaymentMismatch
		}
		if payment.Status == common.TopUpStatusExpired {
			return ErrAlipayPaymentStatusInvalid
		}
		if payment.Status == common.TopUpStatusSuccess && (payment.GatewayTradeNo == nil || payment.CompleteTime <= 0) ||
			payment.Status == common.TopUpStatusPending && payment.CompleteTime != 0 {
			return ErrAlipayPaymentStatusInvalid
		}
		now := common.GetTimestamp()
		switch payment.Kind {
		case AlipayPaymentKindTopUp:
			var topUp TopUp
			if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&topUp).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return ErrTopUpNotFound
				}
				return err
			}
			if topUp.PaymentProvider != PaymentProviderAlipayOfficial || topUp.PaymentMethod != PaymentMethodAlipayOfficial {
				return ErrPaymentMethodMismatch
			}
			if topUp.TradeNo != tradeNo || topUp.UserId != payment.UserId || topUp.Amount < 0 ||
				math.IsNaN(topUp.Money) || math.IsInf(topUp.Money, 0) ||
				!decimal.NewFromFloat(topUp.Money).Shift(2).Equal(decimal.NewFromInt(payment.ExpectedAmountCents)) {
				return ErrAlipayPaymentMismatch
			}
			if topUp.Status != payment.Status || topUp.CompleteTime != payment.CompleteTime {
				return ErrTopUpStatusInvalid
			}
			if payment.Status == common.TopUpStatusSuccess {
				alreadyDone = true
				return nil
			}
			quotaToAdd, err = common.WalletQuotaFromDecimalStrict(decimal.NewFromInt(payment.CreditedQuota))
			if err != nil || quotaToAdd <= 0 {
				return ErrInvalidTopUpQuota
			}
			if err := creditTopUpQuota(tx, topUp.UserId, quotaToAdd, nil); err != nil {
				return err
			}
			topUp.Status, topUp.CompleteTime = common.TopUpStatusSuccess, now
			if err := tx.Save(&topUp).Error; err != nil {
				return err
			}
		case AlipayPaymentKindSubscription:
			var order SubscriptionOrder
			if err := lockForUpdate(tx).Where("trade_no = ?", tradeNo).First(&order).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return ErrSubscriptionOrderNotFound
				}
				return err
			}
			if order.PaymentProvider != PaymentProviderAlipayOfficial || order.PaymentMethod != PaymentMethodAlipayOfficial {
				return ErrPaymentMethodMismatch
			}
			var plan SubscriptionPlan
			if err := common.UnmarshalJsonStr(payment.PlanSnapshot, &plan); err != nil {
				return ErrAlipayPaymentInvalid
			}
			if err := validateAlipaySubscriptionSnapshot(&payment, &plan); err != nil {
				return err
			}
			if order.TradeNo != tradeNo || order.UserId != payment.UserId || order.PlanId != payment.PlanId ||
				math.IsNaN(order.Money) || math.IsInf(order.Money, 0) ||
				!decimal.NewFromFloat(order.Money).Equal(decimal.NewFromFloat(plan.PriceAmount)) {
				return ErrAlipayPaymentMismatch
			}
			if order.Status != payment.Status || order.CompleteTime != payment.CompleteTime {
				return ErrSubscriptionOrderStatusInvalid
			}
			if payment.Status == common.TopUpStatusPending {
				// Serialize fulfillment and user-group changes with other purchases
				// for this user before reading or creating subscription history.
				var user User
				if err := lockForUpdate(tx).Select("id").Where("id = ?", order.UserId).First(&user).Error; err != nil {
					return err
				}
			}
			var history TopUp
			historyErr := tx.Where("trade_no = ?", tradeNo).First(&history).Error
			if historyErr != nil && !errors.Is(historyErr, gorm.ErrRecordNotFound) {
				return historyErr
			}
			if payment.Status == common.TopUpStatusSuccess {
				if historyErr != nil || history.TradeNo != tradeNo || history.UserId != payment.UserId || history.Amount != 0 ||
					history.PaymentProvider != PaymentProviderAlipayOfficial || history.PaymentMethod != PaymentMethodAlipayOfficial ||
					history.Status != common.TopUpStatusSuccess || history.CompleteTime <= 0 || history.Money != order.Money {
					return ErrAlipayPaymentMismatch
				}
				alreadyDone = true
				return nil
			}
			// Pending official subscription orders never have a wallet/history row.
			// Refuse a collision instead of letting the shared upsert adopt it.
			if historyErr == nil {
				return ErrAlipayPaymentMismatch
			}
			// Purchase limits were enforced when this official order reserved its
			// checkout slot. Honor the paid entitlement even if another provider
			// completes a purchase or the administrator changes the cap meanwhile.
			// Keep the validated original snapshot intact; only this fulfillment
			// copy bypasses a second cap check in the shared creation helper.
			fulfillmentPlan := plan
			fulfillmentPlan.MaxPurchasePerUser = 0
			subscription, err := CreateUserSubscriptionFromPlanTx(tx, order.UserId, &fulfillmentPlan, "order")
			if err != nil {
				return err
			}
			refreshGroup = subscription.PrevUserGroup != ""
			if err := upsertSubscriptionTopUpTx(tx, &order); err != nil {
				return err
			}
			// The shared historical upsert intentionally leaves the provider empty.
			// Populate it for official orders without changing legacy providers.
			result := tx.Model(&TopUp{}).Where("trade_no = ? AND user_id = ?", tradeNo, order.UserId).
				Update("payment_provider", PaymentProviderAlipayOfficial)
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return ErrAlipayPaymentMismatch
			}
			order.Status, order.CompleteTime = common.TopUpStatusSuccess, now
			if err := tx.Save(&order).Error; err != nil {
				return err
			}
			money, planTitle = order.Money, plan.Title
		}
		// The gateway uniqueness check happens in the same transaction as every
		// accounting effect; a conflict rolls back the wallet/subscription too.
		result := tx.Model(&AlipayPayment{}).Where("id = ? AND status = ?", payment.Id, common.TopUpStatusPending).Updates(map[string]any{
			"status":           common.TopUpStatusSuccess,
			"complete_time":    now,
			"gateway_trade_no": gatewayTradeNo,
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return ErrAlipayPaymentStatusInvalid
		}
		return nil
	})
	if err != nil {
		return false, err
	}
	if alreadyDone {
		return true, nil
	}
	if payment.Kind == AlipayPaymentKindTopUp {
		syncCreditUserQuotaCache(payment.UserId, quotaToAdd, common.LogText("official Alipay topup"))
		RecordTopupLog(payment.UserId, common.NewMessage("Online top-up succeeded, amount added: {{quota}}, payment amount: {{amount}}", map[string]any{
			"quota":  logger.FormatQuota(quotaToAdd),
			"amount": decimal.NewFromInt(payment.ExpectedAmountCents).Shift(-2).StringFixed(2),
		}), callerIP, PaymentMethodAlipayOfficial, PaymentProviderAlipayOfficial)
		return false, nil
	}
	if refreshGroup {
		refreshSubscriptionUserGroupCache(payment.UserId, common.LogText("subscription payment completion"))
	}
	RecordTopupLog(payment.UserId, common.NewMessage("Subscription purchased, plan: {{plan}}, payment amount: {{amount}}, payment method: {{method}}", map[string]any{
		"plan":   planTitle,
		"amount": fmt.Sprintf("%.2f", money),
		"method": PaymentMethodAlipayOfficial,
	}), callerIP, PaymentMethodAlipayOfficial, PaymentProviderAlipayOfficial)
	return false, nil
}
