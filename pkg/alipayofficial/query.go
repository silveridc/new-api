package alipayofficial

import (
	"context"
	"crypto/rsa"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
)

// ErrTradeNotFound is returned by QueryTrade only after verifying a signed
// code=40004, sub_code=ACQ.TRADE_NOT_EXIST response. It describes current
// nonexistence, not a cancellation tombstone or permission to grant credit.
var ErrTradeNotFound = errors.New("alipayofficial: trade not found")

// QueryRequest identifies an order belonging to the direct merchant app for
// query or closure. PrivateKey signs; AlipayPublicKey verifies the response.
// A zero Now uses the current time. OutTradeNo uses Checkout's TradeNo rules.
type QueryRequest struct {
	AppID           string
	OutTradeNo      string
	Sandbox         bool
	Now             time.Time
	PrivateKey      *rsa.PrivateKey
	AlipayPublicKey *rsa.PublicKey
}

// Trade contains a verified alipay.trade.query result, not a credit decision.
// AppID is bound to the signed request, not returned by the query API. SellerID
// is optional (not documented in the query schema); merchant identity must also
// be checked against seller_id in a separately verified notification.
// TotalAmount is the signed decimal; AmountCents is its exact bounded value.
// Query success is not payment success: the caller must require an appropriate
// trade status and compare order, transaction, and amount before granting credit.
type Trade struct {
	AppID       string
	OutTradeNo  string
	TradeNo     string
	SellerID    string
	TotalAmount string
	TradeStatus string
	AmountCents int64
}

// QueryTrade verifies the original raw alipay_trade_query_response JSON bytes
// before interpreting the result. Signed nonexistence returns ErrTradeNotFound;
// an unsigned error can never do so. It shares CloseTrade's secure transport:
// fixed official HTTPS gateway, verified TLS 1.2+, 15s maximum timeout, no
// redirects, and a 1 MiB response limit. Production callers should pass nil;
// an explicitly supplied client is cloned for test transport injection.
func QueryTrade(ctx context.Context, request QueryRequest, client *http.Client) (Trade, error) {
	raw, err := signedTradeRequest(ctx, request, client, "alipay.trade.query", "alipay_trade_query_response")
	if err != nil {
		return Trade{}, err
	}
	var result struct {
		Code        string `json:"code"`
		SubCode     string `json:"sub_code"`
		OutTradeNo  string `json:"out_trade_no"`
		TradeNo     string `json:"trade_no"`
		SellerID    string `json:"seller_id"`
		TotalAmount string `json:"total_amount"`
		TradeStatus string `json:"trade_status"`
	}
	if err := common.Unmarshal(raw, &result); err != nil || result.OutTradeNo != "" && result.OutTradeNo != request.OutTradeNo {
		return Trade{}, errors.New("alipayofficial: invalid trade query response")
	}
	if result.Code == "40004" && result.SubCode == "ACQ.TRADE_NOT_EXIST" {
		return Trade{}, ErrTradeNotFound
	}
	if result.Code != "10000" || result.OutTradeNo != request.OutTradeNo ||
		!validTradeNo(result.TradeNo) || result.TradeStatus == "" {
		return Trade{}, errors.New("alipayofficial: unsuccessful trade query")
	}
	amount, err := ParseAmount(result.TotalAmount)
	if err != nil {
		return Trade{}, errors.New("alipayofficial: invalid trade query amount")
	}
	return Trade{
		AppID:       request.AppID,
		OutTradeNo:  result.OutTradeNo,
		TradeNo:     result.TradeNo,
		SellerID:    result.SellerID,
		TotalAmount: result.TotalAmount,
		TradeStatus: result.TradeStatus,
		AmountCents: amount,
	}, nil
}

// CloseTrade requests closure by out_trade_no and verifies the original raw
// alipay_trade_close_response JSON before accepting code=10000. Returned order
// IDs are optional; out_trade_no must match if supplied. This response has no
// amount or trade status: nil does not itself establish final cancellation.
// The caller must query again and require TRADE_CLOSED before changing state.
func CloseTrade(ctx context.Context, request QueryRequest, client *http.Client) error {
	raw, err := signedTradeRequest(ctx, request, client, "alipay.trade.close", "alipay_trade_close_response")
	if err != nil {
		return err
	}
	var result struct {
		Code       string `json:"code"`
		OutTradeNo string `json:"out_trade_no"`
		TradeNo    string `json:"trade_no"`
	}
	if err := common.Unmarshal(raw, &result); err != nil || result.Code != "10000" ||
		result.OutTradeNo != "" && result.OutTradeNo != request.OutTradeNo ||
		result.TradeNo != "" && !validTradeNo(result.TradeNo) {
		return errors.New("alipayofficial: unsuccessful trade closure")
	}
	return nil
}

// signedTradeRequest returns only the exact raw object whose signature passed;
// callers must never interpret unsigned API errors as authoritative state.
func signedTradeRequest(ctx context.Context, request QueryRequest, client *http.Client, method, responseField string) (json.RawMessage, error) {
	if ctx == nil || !validAppID(request.AppID) || !validTradeNo(request.OutTradeNo) ||
		!validPrivateKey(request.PrivateKey) || !validPublicKey(request.AlipayPublicKey) {
		return nil, errors.New("alipayofficial: invalid trade request")
	}
	bizContent, err := common.Marshal(struct {
		OutTradeNo string `json:"out_trade_no"`
	}{OutTradeNo: request.OutTradeNo})
	if err != nil {
		return nil, errors.New("alipayofficial: cannot encode trade request")
	}
	params := signedRequestParams(request.AppID, method, request.Now)
	params["biz_content"] = string(bizContent)
	if err := signRequest(params, request.PrivateKey); err != nil {
		return nil, errors.New("alipayofficial: cannot sign trade request")
	}
	form := make(url.Values, len(params))
	for key, value := range params {
		form.Set(key, value)
	}
	httpRequest, err := http.NewRequestWithContext(ctx, http.MethodPost, Gateway(request.Sandbox), strings.NewReader(form.Encode()))
	if err != nil {
		return nil, errors.New("alipayofficial: cannot create trade request")
	}
	httpRequest.Header.Set("Content-Type", "application/x-www-form-urlencoded; charset=utf-8")
	if client == nil {
		// Global defaults may disable TLS verification for upstream relays. Payment
		// requests must instead verify the official gateway's certificate and name.
		transport := &http.Transport{
			Proxy: http.ProxyFromEnvironment,
			TLSClientConfig: &tls.Config{
				MinVersion:         tls.VersionTLS12,
				InsecureSkipVerify: false,
			},
			TLSHandshakeTimeout: 10 * time.Second,
			IdleConnTimeout:     90 * time.Second,
			ForceAttemptHTTP2:   true,
		}
		defer transport.CloseIdleConnections()
		client = &http.Client{Transport: transport}
	}
	tradeClient := *client
	if tradeClient.Timeout <= 0 || tradeClient.Timeout > 15*time.Second {
		tradeClient.Timeout = 15 * time.Second
	}
	tradeClient.CheckRedirect = func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}
	response, err := tradeClient.Do(httpRequest)
	if err != nil {
		return nil, errors.New("alipayofficial: trade request failed")
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, errors.New("alipayofficial: trade request HTTP failure")
	}
	const maxResponseBytes = 1 << 20
	body, err := io.ReadAll(io.LimitReader(response.Body, maxResponseBytes+1))
	if err != nil || len(body) > maxResponseBytes {
		return nil, errors.New("alipayofficial: invalid trade response")
	}
	var envelope map[string]json.RawMessage
	if err := common.Unmarshal(body, &envelope); err != nil {
		return nil, errors.New("alipayofficial: invalid trade response")
	}
	if encoded, present := envelope["sign_type"]; present {
		var signType string
		if err := common.Unmarshal(encoded, &signType); err != nil || signType != "RSA2" {
			return nil, errors.New("alipayofficial: invalid trade response signature")
		}
	}
	var signature string
	raw := envelope[responseField]
	if err := common.Unmarshal(envelope["sign"], &signature); err != nil || !verifyRSA2Signature(raw, signature, request.AlipayPublicKey) {
		return nil, errors.New("alipayofficial: invalid trade response signature")
	}
	return raw, nil
}
