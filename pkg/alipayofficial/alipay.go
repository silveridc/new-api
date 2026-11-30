// Package alipayofficial supports direct-merchant Alipay website payments,
// notification verification, and signed trade queries/closure in RSA2 public-key
// mode. It does not support certificate mode, refunds, or settlement.
package alipayofficial

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
)

const (
	ProductPage = "page"
	ProductWAP  = "wap"

	// MaxAmountCents caps a positive CNY amount at 9,999,999,999.99 yuan.
	MaxAmountCents int64 = 999_999_999_999
)

var (
	errPrivateKey   = errors.New("alipayofficial: invalid private key")
	errPublicKey    = errors.New("alipayofficial: invalid public key")
	errAmount       = errors.New("alipayofficial: invalid amount")
	errNotification = errors.New("alipayofficial: invalid notification signature")
)

// Gateway returns an official HTTPS gateway, never a caller-provided endpoint.
func Gateway(sandbox bool) string {
	if sandbox {
		return "https://openapi-sandbox.dl.alipaydev.com/gateway.do"
	}
	return "https://openapi.alipay.com/gateway.do"
}

// ParsePrivateKey accepts unencrypted RSA PKCS#1 or PKCS#8 PEM, or their bare
// base64-encoded DER. The key must be valid and at least 2048 bits.
func ParsePrivateKey(value string) (*rsa.PrivateKey, error) {
	der, err := decodeKeyDER(value, "RSA PRIVATE KEY", "PRIVATE KEY")
	if err != nil {
		return nil, errPrivateKey
	}
	key, err := x509.ParsePKCS1PrivateKey(der)
	if err != nil {
		parsed, err := x509.ParsePKCS8PrivateKey(der)
		if err != nil {
			return nil, errPrivateKey
		}
		var ok bool
		key, ok = parsed.(*rsa.PrivateKey)
		if !ok {
			return nil, errPrivateKey
		}
	}
	if !validPrivateKey(key) {
		return nil, errPrivateKey
	}
	return key, nil
}

// ParsePublicKey accepts RSA SubjectPublicKeyInfo or PKCS#1 PEM, or their bare
// base64-encoded DER. Certificates are not accepted. The key must be at least
// 2048 bits; notifications require Alipay's public key, not the app public key.
func ParsePublicKey(value string) (*rsa.PublicKey, error) {
	der, err := decodeKeyDER(value, "PUBLIC KEY", "RSA PUBLIC KEY")
	if err != nil {
		return nil, errPublicKey
	}
	key, err := x509.ParsePKCS1PublicKey(der)
	if err != nil {
		parsed, err := x509.ParsePKIXPublicKey(der)
		if err != nil {
			return nil, errPublicKey
		}
		var ok bool
		key, ok = parsed.(*rsa.PublicKey)
		if !ok {
			return nil, errPublicKey
		}
	}
	if !validPublicKey(key) {
		return nil, errPublicKey
	}
	return key, nil
}

func decodeKeyDER(value string, pemTypes ...string) ([]byte, error) {
	value = strings.TrimSpace(value)
	if strings.HasPrefix(value, "-----BEGIN ") {
		block, rest := pem.Decode([]byte(value))
		if block == nil || len(block.Headers) != 0 || len(strings.TrimSpace(string(rest))) != 0 ||
			!slices.Contains(pemTypes, block.Type) || !strings.HasPrefix(value, "-----BEGIN "+block.Type+"-----") {
			return nil, errors.New("invalid key encoding")
		}
		return block.Bytes, nil
	}
	return base64.StdEncoding.Strict().DecodeString(value)
}

func validPublicKey(key *rsa.PublicKey) bool {
	return key != nil && key.N != nil && key.N.Sign() > 0 && key.N.BitLen() >= 2048 &&
		key.N.Bit(0) == 1 && key.E >= 3 && key.E <= 1<<31-1 && key.E%2 == 1
}

func validPrivateKey(key *rsa.PrivateKey) bool {
	if key == nil || !validPublicKey(&key.PublicKey) || key.D == nil || key.D.Sign() <= 0 || len(key.Primes) < 2 {
		return false
	}
	for _, prime := range key.Primes {
		if prime == nil || prime.Sign() <= 0 || prime.BitLen() < 2 {
			return false
		}
	}
	return key.Validate() == nil
}

// FormatAmount formats a positive bounded number of cents with two decimals.
func FormatAmount(cents int64) (string, error) {
	if cents <= 0 || cents > MaxAmountCents {
		return "", errAmount
	}
	return fmt.Sprintf("%d.%02d", cents/100, cents%100), nil
}

// ParseAmount parses a positive CNY amount exactly, without floating point.
// It accepts an integer or one/two decimal places, with no sign, whitespace,
// exponent, or redundant leading zeros, and enforces MaxAmountCents.
func ParseAmount(value string) (int64, error) {
	whole, fraction, decimal := strings.Cut(value, ".")
	if whole == "" || len(whole) > 1 && whole[0] == '0' || decimal && (len(fraction) < 1 || len(fraction) > 2) {
		return 0, errAmount
	}
	var yuan int64
	for i := range len(whole) {
		if whole[i] < '0' || whole[i] > '9' {
			return 0, errAmount
		}
		digit := int64(whole[i] - '0')
		if yuan > (MaxAmountCents/100-digit)/10 {
			return 0, errAmount
		}
		yuan = yuan*10 + digit
	}
	cents := yuan * 100
	for i := range len(fraction) {
		if fraction[i] < '0' || fraction[i] > '9' {
			return 0, errAmount
		}
		digit := int64(fraction[i] - '0')
		if i == 0 {
			cents += digit * 10
		} else {
			cents += digit
		}
	}
	if cents <= 0 || cents > MaxAmountCents {
		return 0, errAmount
	}
	return cents, nil
}

// Checkout describes a page or mobile-web payment for the app's direct merchant.
// Product must be ProductPage or ProductWAP; a zero Now uses the current time.
// ExpiresAt defaults to Now+30m; callers regenerating a checkout must supply the
// original order's immutable deadline. At second precision it must be 1m–15d
// after Now. Both URLs must be absolute HTTP(S) without userinfo or fragments.
// AppID is 1–32 ASCII digits; TradeNo is 1–64 ASCII letters/digits or . _ -.
// Subject is nonblank UTF-8 of at most 128 runes without control characters.
// PrivateKey is the app's signing key; never expose it to the browser.
type Checkout struct {
	AppID       string
	TradeNo     string
	Subject     string
	NotifyURL   string
	ReturnURL   string
	Product     string
	AmountCents int64
	Sandbox     bool
	Now         time.Time
	ExpiresAt   time.Time
	PrivateKey  *rsa.PrivateKey
}

// BuildCheckout returns raw, signed form fields and a fixed official gateway.
// The browser/controller must form-encode the returned fields exactly once;
// neither the signing content nor biz_content is URL-encoded here.
func BuildCheckout(checkout Checkout) (gateway string, params map[string]string, err error) {
	var method, productCode string
	switch checkout.Product {
	case ProductPage:
		method, productCode = "alipay.trade.page.pay", "FAST_INSTANT_TRADE_PAY"
	case ProductWAP:
		method, productCode = "alipay.trade.wap.pay", "QUICK_WAP_WAY"
	default:
		return "", nil, errors.New("alipayofficial: invalid checkout product")
	}
	if !validAppID(checkout.AppID) {
		return "", nil, errors.New("alipayofficial: invalid app ID")
	}
	if !validTradeNo(checkout.TradeNo) {
		return "", nil, errors.New("alipayofficial: invalid trade number")
	}
	if !utf8.ValidString(checkout.Subject) || strings.TrimSpace(checkout.Subject) == "" || utf8.RuneCountInString(checkout.Subject) > 128 {
		return "", nil, errors.New("alipayofficial: invalid subject")
	}
	for _, r := range checkout.Subject {
		if unicode.IsControl(r) {
			return "", nil, errors.New("alipayofficial: invalid subject")
		}
	}
	if !validCallbackURL(checkout.NotifyURL) || !validCallbackURL(checkout.ReturnURL) {
		return "", nil, errors.New("alipayofficial: invalid callback URL")
	}
	amount, err := FormatAmount(checkout.AmountCents)
	if err != nil {
		return "", nil, err
	}
	if !validPrivateKey(checkout.PrivateKey) {
		return "", nil, errPrivateKey
	}
	now := checkout.Now
	if now.IsZero() {
		now = time.Now()
	}
	now = now.Truncate(time.Second)
	expiresAt := checkout.ExpiresAt
	if expiresAt.IsZero() {
		expiresAt = now.Add(30 * time.Minute)
	}
	expiresAt = expiresAt.Truncate(time.Second)
	if expiresAt.Before(now.Add(time.Minute)) || expiresAt.After(now.Add(15*24*time.Hour)) {
		return "", nil, errors.New("alipayofficial: invalid checkout expiry")
	}
	bizContent, err := common.Marshal(struct {
		OutTradeNo  string `json:"out_trade_no"`
		TotalAmount string `json:"total_amount"`
		Subject     string `json:"subject"`
		ProductCode string `json:"product_code"`
		TimeExpire  string `json:"time_expire"`
	}{
		OutTradeNo:  checkout.TradeNo,
		TotalAmount: amount,
		Subject:     checkout.Subject,
		ProductCode: productCode,
		TimeExpire:  expiresAt.In(time.FixedZone("Asia/Shanghai", 8*60*60)).Format("2006-01-02 15:04:05"),
	})
	if err != nil {
		return "", nil, errors.New("alipayofficial: cannot encode checkout")
	}
	params = signedRequestParams(checkout.AppID, method, now)
	params["notify_url"] = checkout.NotifyURL
	params["return_url"] = checkout.ReturnURL
	params["biz_content"] = string(bizContent)
	if err := signRequest(params, checkout.PrivateKey); err != nil {
		return "", nil, errors.New("alipayofficial: cannot sign checkout")
	}
	return Gateway(checkout.Sandbox), params, nil
}

func validAppID(value string) bool {
	if len(value) == 0 || len(value) > 32 {
		return false
	}
	for i := range len(value) {
		if value[i] < '0' || value[i] > '9' {
			return false
		}
	}
	return true
}

func validTradeNo(value string) bool {
	if len(value) == 0 || len(value) > 64 {
		return false
	}
	for i := range len(value) {
		c := value[i]
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '.' || c == '_' || c == '-') {
			return false
		}
	}
	return true
}

func signedRequestParams(appID, method string, now time.Time) map[string]string {
	if now.IsZero() {
		now = time.Now()
	}
	return map[string]string{
		"app_id":    appID,
		"method":    method,
		"format":    "JSON",
		"charset":   "utf-8",
		"sign_type": "RSA2",
		"timestamp": now.In(time.FixedZone("Asia/Shanghai", 8*60*60)).Format("2006-01-02 15:04:05"),
		"version":   "1.0",
	}
}

func signRequest(params map[string]string, key *rsa.PrivateKey) error {
	digest := sha256.Sum256([]byte(canonicalParams(params, false)))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		return err
	}
	params["sign"] = base64.StdEncoding.EncodeToString(signature)
	return nil
}

func validCallbackURL(value string) bool {
	parsed, err := url.Parse(value)
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") &&
		parsed.IsAbs() && parsed.Hostname() != "" && parsed.Opaque == "" &&
		parsed.User == nil && !strings.Contains(value, "#")
}

// VerifyNotification checks only the RSA2 signature with Alipay's public key.
// The caller must decode form data exactly once and reject duplicate parameters
// before constructing this map. It must separately validate app_id, seller_id,
// trade status, amount, order ownership, and idempotency before granting credit.
// Notification signing excludes sign and sign_type, unlike request signing.
func VerifyNotification(params map[string]string, key *rsa.PublicKey) error {
	if !validPublicKey(key) || params["sign_type"] != "RSA2" || params["charset"] != "" && params["charset"] != "utf-8" {
		return errNotification
	}
	if !verifyRSA2Signature([]byte(canonicalParams(params, true)), params["sign"], key) {
		return errNotification
	}
	return nil
}

func verifyRSA2Signature(content []byte, encoded string, key *rsa.PublicKey) bool {
	if !validPublicKey(key) || len(encoded) != base64.StdEncoding.EncodedLen(key.Size()) {
		return false
	}
	signature, err := base64.StdEncoding.Strict().DecodeString(encoded)
	if err != nil || base64.StdEncoding.EncodeToString(signature) != encoded {
		return false
	}
	digest := sha256.Sum256(content)
	return rsa.VerifyPKCS1v15(key, crypto.SHA256, digest[:], signature) == nil
}

// canonicalParams joins sorted, nonempty raw fields. Requests include sign_type;
// notifications exclude it. No query decoding or URL escaping belongs here.
func canonicalParams(params map[string]string, omitSignType bool) string {
	keys := make([]string, 0, len(params))
	for key, value := range params {
		if value == "" || key == "sign" || omitSignType && key == "sign_type" {
			continue
		}
		keys = append(keys, key)
	}
	slices.Sort(keys)
	var content strings.Builder
	for i, key := range keys {
		if i > 0 {
			content.WriteByte('&')
		}
		content.WriteString(key)
		content.WriteByte('=')
		content.WriteString(params[key])
	}
	return content.String()
}
