package alipayofficial

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"maps"
	"math"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAlipayOfficial(t *testing.T) {
	appKey, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	alipayKey, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	weakKey, err := rsa.GenerateKey(rand.Reader, 1024)
	require.NoError(t, err)

	t.Run("amounts", func(t *testing.T) {
		for _, tc := range []struct {
			value string
			cents int64
		}{
			{"0.01", 1}, {"0.1", 10}, {"1", 100}, {"1.2", 120},
			{"12.34", 1234}, {"9999999999", 999_999_999_900},
			{"9999999999.9", 999_999_999_990}, {"9999999999.99", MaxAmountCents},
		} {
			parsed, err := ParseAmount(tc.value)
			require.NoError(t, err, tc.value)
			assert.Equal(t, tc.cents, parsed, tc.value)
			formatted, err := FormatAmount(parsed)
			require.NoError(t, err)
			assert.Equal(t, fmt.Sprintf("%d.%02d", tc.cents/100, tc.cents%100), formatted)
			roundTrip, err := ParseAmount(formatted)
			require.NoError(t, err)
			assert.Equal(t, tc.cents, roundTrip)
		}
		for _, value := range []string{
			"", "0", "0.0", "0.00", "00.01", "01", ".01", "1.", "1.001", "1.2.3",
			"-1", "+1", "1e2", "NaN", "Inf", " 1", "1 ", "1\n", "1,00", "１.00",
			"10000000000", "10000000000.00", "9223372036854775807", "18446744073709551616",
		} {
			_, err := ParseAmount(value)
			assert.Error(t, err, "must reject %q", value)
		}
		for _, cents := range []int64{0, -1, math.MinInt64, MaxAmountCents + 1, math.MaxInt64} {
			_, err := FormatAmount(cents)
			assert.Error(t, err, "must reject %d cents", cents)
		}
	})

	t.Run("key formats and validation", func(t *testing.T) {
		pkcs1 := x509.MarshalPKCS1PrivateKey(appKey)
		pkcs8, err := x509.MarshalPKCS8PrivateKey(appKey)
		require.NoError(t, err)
		spki, err := x509.MarshalPKIXPublicKey(&alipayKey.PublicKey)
		require.NoError(t, err)
		publicPKCS1 := x509.MarshalPKCS1PublicKey(&alipayKey.PublicKey)
		for _, tc := range []struct {
			name  string
			value string
		}{
			{"PKCS1 PEM", string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: pkcs1}))},
			{"PKCS8 PEM", string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: pkcs8}))},
			{"PKCS1 bare", base64.StdEncoding.EncodeToString(pkcs1)},
			{"PKCS8 bare", base64.StdEncoding.EncodeToString(pkcs8)},
		} {
			t.Run(tc.name, func(t *testing.T) {
				parsed, err := ParsePrivateKey("\n " + tc.value + "\n ")
				require.NoError(t, err)
				assert.True(t, appKey.Equal(parsed))
			})
		}
		for _, tc := range []struct {
			name  string
			value string
		}{
			{"SPKI PEM", string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: spki}))},
			{"PKCS1 public PEM", string(pem.EncodeToMemory(&pem.Block{Type: "RSA PUBLIC KEY", Bytes: publicPKCS1}))},
			{"SPKI bare", base64.StdEncoding.EncodeToString(spki)},
			{"PKCS1 public bare", base64.StdEncoding.EncodeToString(publicPKCS1)},
		} {
			t.Run(tc.name, func(t *testing.T) {
				parsed, err := ParsePublicKey(tc.value)
				require.NoError(t, err)
				assert.True(t, alipayKey.PublicKey.Equal(parsed))
			})
		}
		ecKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		require.NoError(t, err)
		ecPrivate, err := x509.MarshalPKCS8PrivateKey(ecKey)
		require.NoError(t, err)
		ecPublic, err := x509.MarshalPKIXPublicKey(&ecKey.PublicKey)
		require.NoError(t, err)
		certificate := &x509.Certificate{
			SerialNumber: big.NewInt(1),
			NotBefore:    time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC),
			NotAfter:     time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC),
		}
		certificateDER, err := x509.CreateCertificate(rand.Reader, certificate, certificate, &alipayKey.PublicKey, alipayKey)
		require.NoError(t, err)
		for _, value := range []string{
			"", "SECRET_PRIVATE_MATERIAL", base64.StdEncoding.EncodeToString([]byte("not DER")),
			base64.StdEncoding.EncodeToString(x509.MarshalPKCS1PrivateKey(weakKey)),
			base64.StdEncoding.EncodeToString(ecPrivate), base64.StdEncoding.EncodeToString(spki),
			string(pem.EncodeToMemory(&pem.Block{Type: "ENCRYPTED PRIVATE KEY", Bytes: pkcs8})),
			string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Headers: map[string]string{"Proc-Type": "4,ENCRYPTED"}, Bytes: pkcs1})),
			string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: pkcs1})) + "trailing data",
			string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: pkcs1})) + string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: pkcs1})),
		} {
			key, err := ParsePrivateKey(value)
			require.Error(t, err)
			assert.Nil(t, key)
			assert.EqualError(t, err, "alipayofficial: invalid private key")
		}
		for _, value := range []string{
			"", "SECRET_PUBLIC_MATERIAL", base64.StdEncoding.EncodeToString(ecPublic),
			base64.StdEncoding.EncodeToString(x509.MarshalPKCS1PublicKey(&weakKey.PublicKey)),
			string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: certificateDER})),
			base64.StdEncoding.EncodeToString(certificateDER), base64.StdEncoding.EncodeToString(pkcs1),
			string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: spki})) + "trailing data",
		} {
			key, err := ParsePublicKey(value)
			require.Error(t, err)
			assert.Nil(t, key)
			assert.EqualError(t, err, "alipayofficial: invalid public key")
		}
	})

	checkout := Checkout{
		AppID:       "2026000000000001",
		TradeNo:     "Topup_1.2-3",
		Subject:     "账户充值 A+B 100% %2B & plan",
		NotifyURL:   "https://merchant.example/notify?literal=%2B+%25",
		ReturnURL:   "https://merchant.example/return?literal=%2B+%25",
		Product:     ProductPage,
		AmountCents: 1234,
		Now:         time.Date(2026, 11, 22, 23, 30, 5, 0, time.UTC),
		PrivateKey:  appKey,
	}
	t.Run("website checkout and raw signing", func(t *testing.T) {
		for _, sandbox := range []bool{false, true} {
			for _, product := range []struct {
				name   string
				method string
				code   string
			}{
				{ProductPage, "alipay.trade.page.pay", "FAST_INSTANT_TRADE_PAY"},
				{ProductWAP, "alipay.trade.wap.pay", "QUICK_WAP_WAY"},
			} {
				t.Run(fmt.Sprintf("%s sandbox=%t", product.name, sandbox), func(t *testing.T) {
					request := checkout
					request.Product, request.Sandbox = product.name, sandbox
					gateway, params, err := BuildCheckout(request)
					require.NoError(t, err)
					expectedGateway := "https://openapi.alipay.com/gateway.do"
					if sandbox {
						expectedGateway = "https://openapi-sandbox.dl.alipaydev.com/gateway.do"
					}
					assert.Equal(t, expectedGateway, gateway)
					assert.Equal(t, expectedGateway, Gateway(sandbox))
					assert.Equal(t, product.method, params["method"])
					assert.Equal(t, "2026-11-23 07:30:05", params["timestamp"])
					assert.Equal(t, "RSA2", params["sign_type"])
					assert.Equal(t, "utf-8", params["charset"])
					assert.Equal(t, "JSON", params["format"])
					assert.Equal(t, "1.0", params["version"])
					assert.Equal(t, checkout.NotifyURL, params["notify_url"])
					assert.Equal(t, checkout.ReturnURL, params["return_url"])
					assert.NotContains(t, params, "seller_id")
					assert.NotContains(t, params, "app_cert_sn")
					assert.NotContains(t, params, "alipay_root_cert_sn")
					var biz map[string]string
					require.NoError(t, common.UnmarshalJsonStr(params["biz_content"], &biz))
					assert.Equal(t, map[string]string{
						"out_trade_no": checkout.TradeNo, "total_amount": "12.34", "subject": checkout.Subject,
						"product_code": product.code, "time_expire": "2026-11-23 08:00:05",
					}, biz)
					content := "app_id=" + checkout.AppID + "&biz_content=" + params["biz_content"] +
						"&charset=utf-8&format=JSON&method=" + product.method +
						"&notify_url=" + checkout.NotifyURL + "&return_url=" + checkout.ReturnURL +
						"&sign_type=RSA2&timestamp=2026-11-23 07:30:05&version=1.0"
					signature, err := base64.StdEncoding.Strict().DecodeString(params["sign"])
					require.NoError(t, err)
					digest := sha256.Sum256([]byte(content))
					assert.NoError(t, rsa.VerifyPKCS1v15(&appKey.PublicKey, crypto.SHA256, digest[:], signature))
					withoutSignType := sha256.Sum256([]byte(strings.Replace(content, "&sign_type=RSA2", "", 1)))
					assert.Error(t, rsa.VerifyPKCS1v15(&appKey.PublicKey, crypto.SHA256, withoutSignType[:], signature))
					form := make(url.Values, len(params))
					for key, value := range params {
						form.Set(key, value)
					}
					decoded, err := url.ParseQuery(form.Encode())
					require.NoError(t, err)
					for key, value := range params {
						assert.Equal(t, []string{value}, decoded[key], key)
					}
				})
			}
		}
		maxLength := checkout
		maxLength.AppID, maxLength.TradeNo, maxLength.Subject = strings.Repeat("1", 32), strings.Repeat("a", 64), strings.Repeat("充", 128)
		_, _, err := BuildCheckout(maxLength)
		require.NoError(t, err)
		for _, offset := range []time.Duration{-time.Minute, 0, 59 * time.Second, 15*24*time.Hour + time.Second} {
			expired := checkout
			expired.ExpiresAt = expired.Now.Add(offset)
			_, _, err := BuildCheckout(expired)
			assert.EqualError(t, err, "alipayofficial: invalid checkout expiry")
		}
		for _, offset := range []time.Duration{time.Minute, 15 * 24 * time.Hour} {
			bounded := checkout
			bounded.ExpiresAt = bounded.Now.Add(offset)
			_, _, err := BuildCheckout(bounded)
			require.NoError(t, err)
		}
		for _, product := range []string{ProductPage, ProductWAP} {
			original := checkout
			original.Product, original.ExpiresAt = product, checkout.Now.Add(30*time.Minute)
			_, first, err := BuildCheckout(original)
			require.NoError(t, err)
			regenerated := original
			regenerated.Now = regenerated.Now.Add(10 * time.Minute)
			_, second, err := BuildCheckout(regenerated)
			require.NoError(t, err)
			assert.Equal(t, first["biz_content"], second["biz_content"], "regeneration must not renew explicit expiry")
			assert.NotEqual(t, first["timestamp"], second["timestamp"])
			var biz map[string]string
			require.NoError(t, common.UnmarshalJsonStr(second["biz_content"], &biz))
			assert.Equal(t, "2026-11-23 08:00:05", biz["time_expire"])
			assert.NotContains(t, biz, "timeout_express")
		}
		for _, tc := range []struct {
			name   string
			change func(*Checkout)
		}{
			{"no product", func(c *Checkout) { c.Product = "" }},
			{"other product", func(c *Checkout) { c.Product = "app" }},
			{"no app", func(c *Checkout) { c.AppID = "" }},
			{"non ASCII app", func(c *Checkout) { c.AppID = "２026" }},
			{"invalid app", func(c *Checkout) { c.AppID = "2026&injected=1" }},
			{"long app", func(c *Checkout) { c.AppID = strings.Repeat("1", 33) }},
			{"no order", func(c *Checkout) { c.TradeNo = "" }},
			{"long order", func(c *Checkout) { c.TradeNo = strings.Repeat("a", 65) }},
			{"non ASCII order", func(c *Checkout) { c.TradeNo = "订单1" }},
			{"invalid order", func(c *Checkout) { c.TradeNo = "order+1" }},
			{"empty subject", func(c *Checkout) { c.Subject = "" }},
			{"blank subject", func(c *Checkout) { c.Subject = "  " }},
			{"long subject", func(c *Checkout) { c.Subject = strings.Repeat("充", 129) }},
			{"control subject", func(c *Checkout) { c.Subject = "subject" + string(rune(0x85)) }},
			{"invalid UTF8 subject", func(c *Checkout) { c.Subject = "\xff" }},
			{"relative URL", func(c *Checkout) { c.NotifyURL = "/notify" }},
			{"other scheme", func(c *Checkout) { c.NotifyURL = "ftp://merchant.example/notify" }},
			{"URL userinfo", func(c *Checkout) { c.NotifyURL = "https://secret@merchant.example/notify" }},
			{"URL fragment", func(c *Checkout) { c.NotifyURL += "#" }},
			{"no URL host", func(c *Checkout) { c.NotifyURL = "https:///notify" }},
			{"missing return URL", func(c *Checkout) { c.ReturnURL = "" }},
			{"zero amount", func(c *Checkout) { c.AmountCents = 0 }},
			{"negative amount", func(c *Checkout) { c.AmountCents = -1 }},
			{"large amount", func(c *Checkout) { c.AmountCents = MaxAmountCents + 1 }},
			{"missing private key", func(c *Checkout) { c.PrivateKey = nil }},
			{"weak private key", func(c *Checkout) { c.PrivateKey = weakKey }},
			{"invalid private key", func(c *Checkout) {
				c.PrivateKey = &rsa.PrivateKey{PublicKey: appKey.PublicKey, D: big.NewInt(1), Primes: appKey.Primes}
			}},
		} {
			t.Run(tc.name, func(t *testing.T) {
				invalid := checkout
				tc.change(&invalid)
				gateway, params, err := BuildCheckout(invalid)
				require.Error(t, err)
				assert.Empty(t, gateway)
				assert.Nil(t, params)
				assert.NotContains(t, err.Error(), "secret")
				assert.NotContains(t, err.Error(), checkout.NotifyURL)
			})
		}
	})

	t.Run("notification canonicalization and RSA2", func(t *testing.T) {
		params := map[string]string{
			"app_id": checkout.AppID, "body": "空 格+A%25", "charset": "utf-8", "extra": " ",
			"notify_time": "2026-11-23 07:30:05", "out_trade_no": checkout.TradeNo,
			"seller_id": "2088000000000000", "subject": "充值 + %2B 100% & plan",
			"total_amount": "12.34", "trade_no": "2026112200001", "trade_status": "TRADE_SUCCESS",
			"sign_type": "RSA2", "empty": "",
		}
		content := "app_id=2026000000000001&body=空 格+A%25&charset=utf-8&extra= &notify_time=2026-11-23 07:30:05" +
			"&out_trade_no=Topup_1.2-3&seller_id=2088000000000000&subject=充值 + %2B 100% & plan" +
			"&total_amount=12.34&trade_no=2026112200001&trade_status=TRADE_SUCCESS"
		params["sign"] = signTestContent(t, alipayKey, content)
		assert.Equal(t, content, canonicalParams(params, true))
		assert.Equal(t, strings.Replace(content, "&subject=", "&sign_type=RSA2&subject=", 1), canonicalParams(params, false))
		before := maps.Clone(params)
		require.NoError(t, VerifyNotification(params, &alipayKey.PublicKey))
		assert.Equal(t, before, params, "verification must not change caller parameters")
		withoutCharset := maps.Clone(params)
		withoutCharset["charset"] = ""
		withoutCharset["sign"] = signTestContent(t, alipayKey, strings.Replace(content, "&charset=utf-8", "", 1))
		require.NoError(t, VerifyNotification(withoutCharset, &alipayKey.PublicKey))
		for _, tc := range []struct {
			name   string
			change func(map[string]string)
		}{
			{"missing signature", func(p map[string]string) { delete(p, "sign") }},
			{"invalid base64", func(p map[string]string) { p["sign"] = "not base64" }},
			{"signature newline", func(p map[string]string) { p["sign"] += "\n" }},
			{"missing type", func(p map[string]string) { delete(p, "sign_type") }},
			{"wrong type", func(p map[string]string) { p["sign_type"] = "RSA" }},
			{"case-sensitive type", func(p map[string]string) { p["sign_type"] = "rsa2" }},
			{"other charset", func(p map[string]string) { p["charset"] = "gbk" }},
			{"case-sensitive charset", func(p map[string]string) { p["charset"] = "UTF-8" }},
			{"tampered amount", func(p map[string]string) { p["total_amount"] = "12.35" }},
			{"tampered extra", func(p map[string]string) { p["extra"] = "" }},
			{"decoded twice", func(p map[string]string) {
				value, err := url.QueryUnescape(p["body"])
				require.NoError(t, err)
				p["body"] = value
			}},
			{"URL encoded fields", func(p map[string]string) { p["body"] = url.QueryEscape(p["body"]) }},
			{"SHA1 with RSA2 label", func(p map[string]string) {
				digest := sha1.Sum([]byte(content))
				signature, err := rsa.SignPKCS1v15(rand.Reader, alipayKey, crypto.SHA1, digest[:])
				require.NoError(t, err)
				p["sign"] = base64.StdEncoding.EncodeToString(signature)
			}},
		} {
			t.Run(tc.name, func(t *testing.T) {
				invalid := maps.Clone(params)
				tc.change(invalid)
				assert.EqualError(t, VerifyNotification(invalid, &alipayKey.PublicKey), "alipayofficial: invalid notification signature")
			})
		}
		for _, key := range []*rsa.PublicKey{
			nil, &appKey.PublicKey, &weakKey.PublicKey, {}, {N: big.NewInt(-1), E: 65537},
			{N: new(big.Int).Lsh(big.NewInt(1), 2047), E: 65537}, {N: alipayKey.N, E: 2},
		} {
			assert.Error(t, VerifyNotification(params, key))
		}
		assert.Error(t, VerifyNotification(nil, &alipayKey.PublicKey))
	})

	t.Run("signed trade query", func(t *testing.T) {
		request := QueryRequest{
			AppID: checkout.AppID, OutTradeNo: checkout.TradeNo, Now: checkout.Now,
			PrivateKey: appKey, AlipayPublicKey: &alipayKey.PublicKey,
		}
		// Deliberately use whitespace, noncanonical field order, escaped Unicode,
		// and extra signed fields: verification must use the original raw object.
		const rawResult = "{\n  \"total_amount\" : \"12.34\", \"out_trade_no\" : \"Topup_1.2-3\", " +
			"\"trade_no\" : \"2026112200001\", \"trade_status\" : \"TRADE_SUCCESS\", \"code\" : \"10000\", " +
			"\"extra\" : {\"label\":\"\\u5145值 + %2B 100%\"}\n}"
		signature := signTestContent(t, alipayKey, rawResult)
		envelope := `{"alipay_trade_query_response":` + rawResult + `,"sign":"` + signature + `"}`
		for _, sandbox := range []bool{false, true} {
			for _, timeout := range []time.Duration{0, 2 * time.Second, time.Minute} {
				t.Run(fmt.Sprintf("sandbox=%t timeout=%s", sandbox, timeout), func(t *testing.T) {
					query := request
					query.Sandbox = sandbox
					responseBody := &trackedTestBody{Reader: strings.NewReader(envelope)}
					client := &http.Client{Timeout: timeout, Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
						assert.Equal(t, Gateway(sandbox), r.URL.String())
						assert.Equal(t, http.MethodPost, r.Method)
						assert.Equal(t, "application/x-www-form-urlencoded; charset=utf-8", r.Header.Get("Content-Type"))
						deadline, ok := r.Context().Deadline()
						require.True(t, ok)
						cap := 15 * time.Second
						if timeout > 0 && timeout < cap {
							cap = timeout
						}
						assert.LessOrEqual(t, time.Until(deadline), cap)
						require.NoError(t, r.ParseForm())
						content := `app_id=2026000000000001&biz_content={"out_trade_no":"Topup_1.2-3"}` +
							"&charset=utf-8&format=JSON&method=alipay.trade.query&sign_type=RSA2&timestamp=2026-11-23 07:30:05&version=1.0"
						signature, err := base64.StdEncoding.Strict().DecodeString(r.PostForm.Get("sign"))
						require.NoError(t, err)
						digest := sha256.Sum256([]byte(content))
						assert.NoError(t, rsa.VerifyPKCS1v15(&appKey.PublicKey, crypto.SHA256, digest[:], signature))
						return &http.Response{StatusCode: http.StatusOK, Body: responseBody}, nil
					})}
					trade, err := QueryTrade(context.Background(), query, client)
					require.NoError(t, err)
					assert.Equal(t, Trade{
						AppID: checkout.AppID, OutTradeNo: checkout.TradeNo, TradeNo: "2026112200001",
						TotalAmount: "12.34", AmountCents: 1234, TradeStatus: "TRADE_SUCCESS",
					}, trade)
					assert.True(t, responseBody.closed)
					assert.Equal(t, timeout, client.Timeout, "caller client must not be modified")
				})
			}
		}
		for _, status := range []string{"WAIT_BUYER_PAY", "TRADE_CLOSED", "TRADE_FINISHED"} {
			result := strings.Replace(rawResult, "TRADE_SUCCESS", status, 1)
			body := `{"alipay_trade_query_response":` + result + `,"sign_type":"RSA2","sign":"` + signTestContent(t, alipayKey, result) + `"}`
			client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
			})}
			trade, err := QueryTrade(context.Background(), request, client)
			require.NoError(t, err)
			assert.Equal(t, status, trade.TradeStatus, "query success must not imply payment success")
		}
		for _, tc := range []struct {
			name string
			body string
		}{
			{"tampered raw bytes", strings.Replace(envelope, "12.34", "12.35", 1)},
			{"missing signature", `{"alipay_trade_query_response":` + rawResult + `}`},
			{"wrong signature key", `{"alipay_trade_query_response":` + rawResult + `,"sign":"` + signTestContent(t, appKey, rawResult) + `"}`},
			{"SHA1 sign type", strings.Replace(envelope, `,"sign":`, `,"sign_type":"RSA","sign":`, 1)},
			{"empty sign type", strings.Replace(envelope, `,"sign":`, `,"sign_type":"","sign":`, 1)},
			{"null sign type", strings.Replace(envelope, `,"sign":`, `,"sign_type":null,"sign":`, 1)},
			{"invalid JSON", "not JSON SECRET_RESPONSE"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
					return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
				})}
				trade, err := QueryTrade(context.Background(), request, client)
				require.Error(t, err)
				assert.Zero(t, trade)
				assert.NotContains(t, err.Error(), "SECRET_RESPONSE")
				assert.NotContains(t, err.Error(), rawResult)
			})
		}
		for _, tc := range []struct {
			name string
			from string
			to   string
		}{
			{"unsuccessful code", "10000", "40004"},
			{"other order", "Topup_1.2-3", "OtherOrder"},
			{"no transaction", "2026112200001", ""},
			{"no status", "TRADE_SUCCESS", ""},
			{"zero total", "12.34", "0.00"},
			{"excessive total", "12.34", "10000000000.00"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				result := strings.Replace(rawResult, tc.from, tc.to, 1)
				body := `{"alipay_trade_query_response":` + result + `,"sign":"` + signTestContent(t, alipayKey, result) + `"}`
				client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
					return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
				})}
				trade, err := QueryTrade(context.Background(), request, client)
				require.Error(t, err)
				assert.Zero(t, trade)
			})
		}
		t.Run("signed nonexistence is not cancellation", func(t *testing.T) {
			const notFound = `{"code":"40004","sub_code":"ACQ.TRADE_NOT_EXIST","msg":"Business Failed"}`
			const wrongOrder = `{"code":"40004","sub_code":"ACQ.TRADE_NOT_EXIST","out_trade_no":"other"}`
			for _, tc := range []struct {
				name  string
				raw   string
				key   *rsa.PrivateKey
				found bool
			}{
				{"signed notfound", notFound, alipayKey, true},
				{"unsigned notfound", notFound, nil, false},
				{"wrong key", notFound, appKey, false},
				{"mismatched signed order", wrongOrder, alipayKey, false},
				{"wrong business code", strings.Replace(notFound, "40004", "20000", 1), alipayKey, false},
			} {
				t.Run(tc.name, func(t *testing.T) {
					signature := ""
					if tc.key != nil {
						signature = signTestContent(t, tc.key, tc.raw)
					}
					body := `{"alipay_trade_query_response":` + tc.raw + `,"sign":"` + signature + `"}`
					client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
						return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
					})}
					trade, err := QueryTrade(context.Background(), request, client)
					require.Error(t, err)
					assert.Zero(t, trade)
					assert.Equal(t, tc.found, errors.Is(err, ErrTradeNotFound))
				})
			}
		})
		t.Run("redirect disabled without mutating client", func(t *testing.T) {
			calls := 0
			originalRedirectCalled := false
			client := &http.Client{
				Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
					calls++
					return &http.Response{
						StatusCode: http.StatusFound, Header: http.Header{"Location": {"https://not-allowed.invalid/gateway.do"}},
						Body: io.NopCloser(strings.NewReader("SECRET_REDIRECT_BODY")),
					}, nil
				}),
				CheckRedirect: func(*http.Request, []*http.Request) error {
					originalRedirectCalled = true
					return nil
				},
			}
			_, err := QueryTrade(context.Background(), request, client)
			require.Error(t, err)
			assert.Equal(t, 1, calls)
			assert.False(t, originalRedirectCalled)
			require.NoError(t, client.CheckRedirect(nil, nil))
			assert.True(t, originalRedirectCalled, "original redirect policy must remain unchanged")
			assert.NotContains(t, err.Error(), "SECRET_REDIRECT_BODY")
		})
		t.Run("response bound and generic transport errors", func(t *testing.T) {
			oversized := &trackedTestBody{Reader: strings.NewReader(strings.Repeat("x", (1<<20)+200))}
			client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: http.StatusOK, Body: oversized}, nil
			})}
			_, err := QueryTrade(context.Background(), request, client)
			require.Error(t, err)
			assert.Equal(t, (1<<20)+1, oversized.read)
			assert.True(t, oversized.closed)
			client.Transport = roundTripFunc(func(*http.Request) (*http.Response, error) {
				return nil, errors.New("SECRET_TRANSPORT_BODY private_key=SECRET_KEY")
			})
			_, err = QueryTrade(context.Background(), request, client)
			require.EqualError(t, err, "alipayofficial: trade request failed")
			invalid := request
			invalid.PrivateKey = nil
			_, err = QueryTrade(context.Background(), invalid, client)
			require.EqualError(t, err, "alipayofficial: invalid trade request")
		})
	})
	t.Run("signed closure without query-only fields", func(t *testing.T) {
		request := QueryRequest{
			AppID: checkout.AppID, OutTradeNo: checkout.TradeNo, Now: checkout.Now,
			PrivateKey: appKey, AlipayPublicKey: &alipayKey.PublicKey,
		}
		for _, tc := range []struct {
			name    string
			raw     string
			key     *rsa.PrivateKey
			success bool
		}{
			{"optional IDs absent", "{\n \"msg\":\"Success\", \"code\" : \"10000\"\n}", alipayKey, true},
			{"matching IDs", `{"code":"10000","out_trade_no":"Topup_1.2-3","trade_no":"2026112200001"}`, alipayKey, true},
			{"wrong order", `{"code":"10000","out_trade_no":"other"}`, alipayKey, false},
			{"invalid transaction", `{"code":"10000","trade_no":"bad trade"}`, alipayKey, false},
			{"business failure", `{"code":"40004","sub_code":"ACQ.TRADE_NOT_EXIST"}`, alipayKey, false},
			{"unsigned success", `{"code":"10000"}`, nil, false},
			{"wrong signature key", `{"code":"10000"}`, appKey, false},
		} {
			t.Run(tc.name, func(t *testing.T) {
				signature := ""
				if tc.key != nil {
					signature = signTestContent(t, tc.key, tc.raw)
				}
				body := `{"alipay_trade_close_response":` + tc.raw + `,"sign":"` + signature + `"}`
				client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
					assert.Equal(t, Gateway(false), r.URL.String())
					require.NoError(t, r.ParseForm())
					assert.Equal(t, "alipay.trade.close", r.PostForm.Get("method"))
					assert.Equal(t, `{"out_trade_no":"Topup_1.2-3"}`, r.PostForm.Get("biz_content"))
					content := `app_id=2026000000000001&biz_content={"out_trade_no":"Topup_1.2-3"}` +
						"&charset=utf-8&format=JSON&method=alipay.trade.close&sign_type=RSA2&timestamp=2026-11-23 07:30:05&version=1.0"
					signature, err := base64.StdEncoding.Strict().DecodeString(r.PostForm.Get("sign"))
					require.NoError(t, err)
					digest := sha256.Sum256([]byte(content))
					assert.NoError(t, rsa.VerifyPKCS1v15(&appKey.PublicKey, crypto.SHA256, digest[:], signature))
					return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(body))}, nil
				})}
				err := CloseTrade(context.Background(), request, client)
				if tc.success {
					assert.NoError(t, err)
				} else {
					require.Error(t, err)
					assert.NotErrorIs(t, err, ErrTradeNotFound, "only QueryTrade exposes authoritative nonexistence")
				}
			})
		}
	})
}

func signTestContent(t *testing.T, key *rsa.PrivateKey, content string) string {
	t.Helper()
	digest := sha256.Sum256([]byte(content))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	require.NoError(t, err)
	return base64.StdEncoding.EncodeToString(signature)
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (roundTrip roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return roundTrip(request)
}

type trackedTestBody struct {
	io.Reader
	closed bool
	read   int
}

func (body *trackedTestBody) Read(buffer []byte) (int, error) {
	n, err := body.Reader.Read(buffer)
	body.read += n
	return n, err
}

func (body *trackedTestBody) Close() error {
	body.closed = true
	return nil
}
