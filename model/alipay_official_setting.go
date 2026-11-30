package model

import (
	"errors"
	"strings"
	"sync"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"gorm.io/gorm"
)

var alipayOfficialOptionMu sync.Mutex

// UpdateAlipayOfficialSetting commits the related settings as one unit. An
// omitted/blank private key preserves the saved key; clearing is explicit.
func UpdateAlipayOfficialSetting(candidate operation_setting.AlipayOfficialSetting, clearPrivateKey bool) error {
	alipayOfficialOptionMu.Lock()
	defer alipayOfficialOptionMu.Unlock()

	if clearPrivateKey && strings.TrimSpace(candidate.MerchantPrivateKey) != "" {
		return common.NewMessage("Do not replace and clear the official Alipay private key in the same request")
	}
	var values map[string]string
	var validationError error
	var pendingIdentityChange bool
	if err := DB.Transaction(func(tx *gorm.DB) error {
		// The same stable row is locked by order creation on every instance.
		// Identity changes cannot race a new pending payment into existence.
		sentinel := Option{Key: operation_setting.AlipayOfficialOptionPrefix + "app_id"}
		if err := tx.FirstOrCreate(&sentinel, Option{Key: sentinel.Key}).Error; err != nil {
			return err
		}
		if err := lockAlipayOfficialConfigTx(tx); err != nil {
			return err
		}
		if clearPrivateKey {
			candidate.MerchantPrivateKey = ""
		} else if strings.TrimSpace(candidate.MerchantPrivateKey) == "" {
			// Preserve the latest committed key, not a possibly stale node's
			// published value after another instance has rotated credentials.
			var savedKey Option
			err := lockForUpdate(tx).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "merchant_private_key"}).First(&savedKey).Error
			if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
			candidate.MerchantPrivateKey = savedKey.Value
		}
		if err := candidate.Normalize(); err != nil {
			validationError = err
			return err
		}
		values = candidate.Options()
		var pending []AlipayPayment
		if err := lockForUpdate(tx).Select("app_id", "seller_id", "sandbox", "alipay_public_key").Where("status = ?", common.TopUpStatusPending).Find(&pending).Error; err != nil {
			return err
		}
		for _, payment := range pending {
			if candidate.AppID != payment.AppId || candidate.SellerID != payment.SellerId || candidate.Sandbox != payment.Sandbox ||
				candidate.AlipayPublicKey != payment.AlipayPublicKey || clearPrivateKey {
				pendingIdentityChange = true
				return errors.New("pending payment identity change")
			}
		}
		for key, value := range values {
			option := Option{Key: key}
			if err := tx.FirstOrCreate(&option, Option{Key: key}).Error; err != nil {
				return err
			}
			option.Value = value
			if err := tx.Save(&option).Error; err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		if validationError != nil {
			return validationError
		}
		if pendingIdentityChange {
			return common.NewMessage("Finish pending official Alipay orders before changing the application or environment")
		}
		// Do not surface a driver error that may contain a stored private key.
		return common.NewMessage("Failed to save official Alipay configuration")
	}
	common.OptionMapRWMutex.Lock()
	for key, value := range values {
		common.OptionMap[key] = value
	}
	operation_setting.SetAlipayOfficialSetting(candidate)
	common.OptionMapRWMutex.Unlock()
	BumpSyncTopic(SyncTopicOptions)
	return nil
}

func lockAlipayOfficialConfigTx(tx *gorm.DB) error {
	var sentinel Option
	return lockForUpdate(tx).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "app_id"}).First(&sentinel).Error
}

func loadAlipayOfficialOptions(values map[string]string) error {
	candidate, err := operation_setting.AlipayOfficialSettingFromOptions(values)
	if err != nil {
		// Invalid externally edited credentials must not keep accepting orders.
		candidate = operation_setting.GetAlipayOfficialSetting()
		candidate.Enabled = false
		operation_setting.SetAlipayOfficialSetting(candidate)
		return err
	}
	common.OptionMapRWMutex.Lock()
	for key, value := range candidate.Options() {
		common.OptionMap[key] = value
	}
	operation_setting.SetAlipayOfficialSetting(candidate)
	common.OptionMapRWMutex.Unlock()
	return nil
}
