package operation_setting

import (
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"sync/atomic"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/alipayofficial"
	"github.com/shopspring/decimal"
)

const AlipayOfficialOptionPrefix = "alipay_official."

// AlipayOfficialSetting is published as an immutable snapshot. The private key
// is write-only at the console boundary; it never belongs in a public status.
type AlipayOfficialSetting struct {
	Enabled            bool
	Sandbox            bool
	Product            string
	AppID              string
	SellerID           string
	MerchantPrivateKey string
	AlipayPublicKey    string
	ExchangeRate       string
}

var alipayOfficialSettings atomic.Pointer[AlipayOfficialSetting]

func DefaultAlipayOfficialSetting() AlipayOfficialSetting {
	return AlipayOfficialSetting{Product: "page", ExchangeRate: "7.3"}
}

func GetAlipayOfficialSetting() AlipayOfficialSetting {
	if setting := alipayOfficialSettings.Load(); setting != nil {
		return *setting
	}
	return DefaultAlipayOfficialSetting()
}

func SetAlipayOfficialSetting(setting AlipayOfficialSetting) {
	alipayOfficialSettings.Store(&setting)
}

// AlipayOfficialSettingFingerprint binds an unpersisted checkout attempt to the
// configuration that actually signed it. Never log or expose this value: it
// includes a hash of the application private key and is not public metadata.
func AlipayOfficialSettingFingerprint(setting AlipayOfficialSetting) string {
	payload, err := common.Marshal(setting)
	if err != nil {
		return ""
	}
	digest := sha256.Sum256(payload)
	return hex.EncodeToString(digest[:])
}

func IsAlipayOfficialOption(key string) bool {
	return strings.HasPrefix(key, AlipayOfficialOptionPrefix)
}

// Normalize validates a complete candidate before it can replace the snapshot.
// Disabled drafts may omit keys, but nonempty credentials must still parse.
func (s *AlipayOfficialSetting) Normalize() error {
	s.AppID = strings.TrimSpace(s.AppID)
	s.SellerID = strings.TrimSpace(s.SellerID)
	s.MerchantPrivateKey = strings.TrimSpace(s.MerchantPrivateKey)
	s.AlipayPublicKey = strings.TrimSpace(s.AlipayPublicKey)
	s.ExchangeRate = strings.TrimSpace(s.ExchangeRate)
	if s.Product != "page" && s.Product != "wap" {
		return common.NewMessage("Official Alipay product must be page or wap")
	}
	for _, id := range []string{s.AppID, s.SellerID} {
		if len(id) > 32 || (s.Enabled && id == "") {
			return common.NewMessage("Official Alipay App ID and seller ID must contain only digits")
		}
		for _, ch := range id {
			if ch < '0' || ch > '9' {
				return common.NewMessage("Official Alipay App ID and seller ID must contain only digits")
			}
		}
	}
	if len(s.ExchangeRate) == 0 || len(s.ExchangeRate) > 32 {
		return common.NewMessage("Official Alipay exchange rate must be a positive CNY per USD amount")
	}
	for _, ch := range s.ExchangeRate {
		if (ch < '0' || ch > '9') && ch != '.' {
			return common.NewMessage("Official Alipay exchange rate must be a positive CNY per USD amount")
		}
	}
	rate, err := decimal.NewFromString(s.ExchangeRate)
	if err != nil || !rate.IsPositive() || rate.GreaterThan(decimal.NewFromInt(1000000)) || rate.Exponent() < -8 {
		return common.NewMessage("Official Alipay exchange rate must be a positive CNY per USD amount")
	}
	s.ExchangeRate = rate.String()
	if s.Enabled || s.MerchantPrivateKey != "" {
		if _, err := alipayofficial.ParsePrivateKey(s.MerchantPrivateKey); err != nil {
			return common.NewMessage("The official Alipay application private key is missing or invalid")
		}
	}
	if s.Enabled || s.AlipayPublicKey != "" {
		if _, err := alipayofficial.ParsePublicKey(s.AlipayPublicKey); err != nil {
			return common.NewMessage("The official Alipay public key is missing or invalid")
		}
	}
	return nil
}

func (s AlipayOfficialSetting) Options() map[string]string {
	boolean := func(value bool) string {
		if value {
			return "true"
		}
		return "false"
	}
	return map[string]string{
		AlipayOfficialOptionPrefix + "enabled":              boolean(s.Enabled),
		AlipayOfficialOptionPrefix + "sandbox":              boolean(s.Sandbox),
		AlipayOfficialOptionPrefix + "product":              s.Product,
		AlipayOfficialOptionPrefix + "app_id":               s.AppID,
		AlipayOfficialOptionPrefix + "seller_id":            s.SellerID,
		AlipayOfficialOptionPrefix + "merchant_private_key": s.MerchantPrivateKey,
		AlipayOfficialOptionPrefix + "alipay_public_key":    s.AlipayPublicKey,
		AlipayOfficialOptionPrefix + "exchange_rate":        s.ExchangeRate,
	}
}

func AlipayOfficialSettingFromOptions(options map[string]string) (AlipayOfficialSetting, error) {
	s := DefaultAlipayOfficialSetting()
	for key, value := range options {
		switch strings.TrimPrefix(key, AlipayOfficialOptionPrefix) {
		case "enabled", "sandbox":
			if value != "true" && value != "false" {
				return s, common.NewMessage("Invalid official Alipay configuration")
			}
			if strings.HasSuffix(key, ".enabled") {
				s.Enabled = value == "true"
			} else {
				s.Sandbox = value == "true"
			}
		case "product":
			s.Product = value
		case "app_id":
			s.AppID = value
		case "seller_id":
			s.SellerID = value
		case "merchant_private_key":
			s.MerchantPrivateKey = value
		case "alipay_public_key":
			s.AlipayPublicKey = value
		case "exchange_rate":
			s.ExchangeRate = value
		default:
			return s, common.NewMessage("Invalid official Alipay configuration")
		}
	}
	return s, s.Normalize()
}
