package model

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"gorm.io/gorm/schema"
)

// The payment fixture models the supported 64-bit wallet schema rather than
// creating a legacy 32-bit users.quota on MySQL/PostgreSQL. Only user fields
// read or mutated by the payment and cache paths are needed here.
type alipayPaymentTestUser struct {
	Id          int            `gorm:"primaryKey"`
	Username    string         `gorm:"type:varchar(64)"`
	Quota       int            `gorm:"type:bigint"`
	Group       string         `gorm:"type:varchar(64)"`
	Status      int            `gorm:"type:int"`
	Role        int            `gorm:"type:int"`
	AuthVersion int64          `gorm:"type:bigint"`
	Setting     string         `gorm:"type:text"`
	Email       string         `gorm:"type:varchar(64)"`
	DeletedAt   gorm.DeletedAt `gorm:"index"`
}

func setupAlipayPaymentDB(t *testing.T, dialect string) *gorm.DB {
	t.Helper()
	var driver gorm.Dialector
	switch dialect {
	case "sqlite":
		driver = sqlite.Open(filepath.Join(t.TempDir(), "alipay.db") + "?_pragma=busy_timeout(30000)&_pragma=journal_mode(WAL)&_txlock=immediate")
	case "mysql":
		dsn := strings.TrimSpace(os.Getenv("TEST_MYSQL_DSN"))
		if dsn == "" {
			t.Skip("TEST_MYSQL_DSN is not configured")
		}
		if !strings.Contains(dsn, "parseTime") {
			separator := "?"
			if strings.Contains(dsn, "?") {
				separator = "&"
			}
			dsn += separator + "parseTime=true"
		}
		driver = mysqlMigrationDialector{mysql.Dialector{Config: &mysql.Config{DSN: dsn}}}
	case "postgres":
		dsn := strings.TrimSpace(os.Getenv("TEST_POSTGRES_DSN"))
		if dsn == "" {
			t.Skip("TEST_POSTGRES_DSN is not configured")
		}
		// SubscriptionPlan has fixed-name indexes; a private schema keeps those
		// names isolated as well as the prefixed tables on PostgreSQL.
		schemaName := fmt.Sprintf("alipay_%x", time.Now().UnixNano())
		admin, err := gorm.Open(postgres.New(postgres.Config{DSN: dsn, PreferSimpleProtocol: true}), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
		require.NoError(t, err)
		adminSQL, err := admin.DB()
		require.NoError(t, err)
		t.Cleanup(func() { assert.NoError(t, adminSQL.Close()) })
		require.NoError(t, admin.Exec("CREATE SCHEMA "+schemaName).Error)
		t.Cleanup(func() { assert.NoError(t, admin.Exec("DROP SCHEMA "+schemaName).Error) })
		if strings.HasPrefix(dsn, "postgres://") || strings.HasPrefix(dsn, "postgresql://") {
			parsed, err := url.Parse(dsn)
			require.NoError(t, err)
			query := parsed.Query()
			query.Set("search_path", schemaName)
			parsed.RawQuery = query.Encode()
			dsn = parsed.String()
		} else {
			dsn += " search_path=" + schemaName
		}
		driver = postgresMigrationDialector{postgres.Dialector{Config: &postgres.Config{DSN: dsn, PreferSimpleProtocol: true}}}
	default:
		t.Fatalf("unsupported dialect %q", dialect)
	}
	// Unique table names isolate even an explicitly configured test database;
	// never drop or truncate its ordinary users, orders, or payments tables.
	db, err := gorm.Open(driver, &gorm.Config{
		NamingStrategy: schema.NamingStrategy{TablePrefix: fmt.Sprintf("ali_%x_", time.Now().UnixNano())},
		Logger:         logger.Default.LogMode(logger.Silent),
	})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(12)
	sqlDB.SetMaxIdleConns(12)
	previousDB, previousLogDB := DB, LOG_DB
	previousMainType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	previousRedis, previousBatch := common.RedisEnabled, common.BatchUpdateEnabled
	previousSettings := operation_setting.GetAlipayOfficialSetting()
	DB, LOG_DB = db, db
	common.SetDatabaseTypes(common.DatabaseType(dialect), common.DatabaseType(dialect))
	common.RedisEnabled, common.BatchUpdateEnabled = false, false
	initCol()
	t.Cleanup(func() {
		assert.NoError(t, db.Migrator().DropTable(&AlipayPayment{}, &TopUp{}, &SubscriptionOrder{}, &UserSubscription{}, &SubscriptionPlan{}, &Log{}, &Option{}))
		assert.NoError(t, db.Migrator().DropTable(db.NamingStrategy.TableName("User")))
		DB, LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousMainType, previousLogType)
		common.RedisEnabled, common.BatchUpdateEnabled = previousRedis, previousBatch
		operation_setting.SetAlipayOfficialSetting(previousSettings)
		initCol()
		assert.NoError(t, sqlDB.Close())
	})
	var version string
	versionSQL := "SELECT version()"
	if dialect == "sqlite" {
		versionSQL = "SELECT sqlite_version()"
	}
	require.NoError(t, db.Raw(versionSQL).Scan(&version).Error)
	t.Logf("database version: %s", version)
	require.NoError(t, db.Table(db.NamingStrategy.TableName("User")).AutoMigrate(&alipayPaymentTestUser{}))
	// Representative released payment tables exist before the additive upgrade.
	require.NoError(t, db.AutoMigrate(&TopUp{}, &SubscriptionOrder{}, &SubscriptionPlan{}, &UserSubscription{}, &Log{}, &Option{}))
	return db
}

func newAlipayPaymentTestUser(t *testing.T, quota int) *User {
	t.Helper()
	row := alipayPaymentTestUser{
		Username: "alipay-test-user", Quota: quota, Group: "default",
		Status: common.UserStatusEnabled, Role: common.RoleCommonUser, AuthVersion: 1,
	}
	require.NoError(t, DB.Table(DB.NamingStrategy.TableName("User")).Create(&row).Error)
	return &User{Id: row.Id, Username: row.Username, Quota: quota, Group: row.Group, Status: row.Status, Role: row.Role, AuthVersion: row.AuthVersion}
}

func newAlipayPaymentTestTopUp(userId int, tradeNo, publicKey string) (*TopUp, *AlipayPayment) {
	return &TopUp{
			UserId: userId, Amount: 2, Money: 6.13, TradeNo: tradeNo,
			PaymentMethod: PaymentMethodAlipayOfficial, PaymentProvider: PaymentProviderAlipayOfficial,
		}, &AlipayPayment{
			TradeNo: tradeNo, UserId: userId, Kind: AlipayPaymentKindTopUp,
			ExpectedAmountCents: 613, CreditedQuota: 1000,
			AppId: "2026112200000001", SellerId: "2088000000000001", AlipayPublicKey: publicKey,
			Product:                  AlipayPaymentProductPage,
			SigningConfigFingerprint: operation_setting.AlipayOfficialSettingFingerprint(operation_setting.GetAlipayOfficialSetting()),
		}
}

func newAlipayPaymentTestPlan(t *testing.T, maxPurchase int) *SubscriptionPlan {
	t.Helper()
	plan := &SubscriptionPlan{
		Title: "Original plan", PriceAmount: 9.99, Currency: "USD", Enabled: true,
		DurationUnit: SubscriptionDurationCustom, CustomSeconds: 3600, TotalAmount: 12345,
		QuotaResetPeriod: SubscriptionResetCustom, QuotaResetCustomSeconds: 600,
		MaxPurchasePerUser: maxPurchase, UpgradeGroup: "premium", DowngradeGroup: "default",
		AllowWalletOverflow: common.GetPointer(false),
	}
	require.NoError(t, DB.Create(plan).Error)
	require.NoError(t, DB.First(plan, plan.Id).Error)
	plan.NormalizeDefaults()
	return plan
}

func newAlipayPaymentTestSubscription(userId int, plan *SubscriptionPlan, tradeNo, publicKey string) (*SubscriptionOrder, *AlipayPayment) {
	_, payment := newAlipayPaymentTestTopUp(userId, tradeNo, publicKey)
	payment.Kind, payment.CreditedQuota = AlipayPaymentKindSubscription, 0
	payment.ExpectedAmountCents, payment.ExchangeRate = 6993, "7"
	return &SubscriptionOrder{
		UserId: userId, PlanId: plan.Id, Money: plan.PriceAmount, TradeNo: tradeNo,
		PaymentMethod: PaymentMethodAlipayOfficial, PaymentProvider: PaymentProviderAlipayOfficial,
	}, payment
}

func TestAlipayPaymentDatabaseMatrix(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	publicDER, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	require.NoError(t, err)
	publicKey := strings.TrimSpace(string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: publicDER})))

	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			db := setupAlipayPaymentDB(t, dialect)
			settings := operation_setting.AlipayOfficialSetting{
				Enabled: true, Product: AlipayPaymentProductPage, AppID: "2026112200000001", SellerID: "2088000000000001",
				MerchantPrivateKey: string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})),
				AlipayPublicKey:    publicKey, ExchangeRate: "7",
			}
			require.NoError(t, settings.Normalize())
			operation_setting.SetAlipayOfficialSetting(settings)
			for key, value := range settings.Options() {
				require.NoError(t, db.Create(&Option{Key: key, Value: value}).Error)
			}
			t.Run("fresh_and_released_schema_upgrade_twice", func(t *testing.T) {
				legacy := TopUp{UserId: 99, TradeNo: "LEGACY", PaymentMethod: "alipay", PaymentProvider: PaymentProviderEpay, Money: 6.13, Amount: 2, Status: common.TopUpStatusPending}
				legacyOrder := SubscriptionOrder{UserId: 99, PlanId: 99, TradeNo: "LEGACY-SUB", Money: 9.99, PaymentProvider: PaymentProviderStripe, Status: common.TopUpStatusPending}
				require.NoError(t, db.Create(&legacy).Error)
				require.NoError(t, db.Create(&legacyOrder).Error)
				recorder := &migrationSQLRecorder{}
				migrationDB := db.Session(&gorm.Session{Logger: recorder})
				// A new table has no legacy payment rows to backfill or mutate.
				require.False(t, db.Migrator().HasTable(&AlipayPayment{}))
				require.NoError(t, migrationDB.AutoMigrate(&AlipayPayment{}))
				for range 2 {
					recorder.reset()
					require.NoError(t, migrationDB.AutoMigrate(&AlipayPayment{}))
					assert.Empty(t, recorder.schemaMutations(), "restarting must not repeatedly alter booleans or unique indexes")
				}
				var saved TopUp
				require.NoError(t, db.First(&saved, legacy.Id).Error)
				assert.Equal(t, legacy, saved)
				var savedOrder SubscriptionOrder
				require.NoError(t, db.First(&savedOrder, legacyOrder.Id).Error)
				assert.Equal(t, legacyOrder, savedOrder)
				duplicateLegacy := legacy
				duplicateLegacy.Id = 0
				assert.Error(t, db.Create(&duplicateLegacy).Error, "legacy order uniqueness must survive")
				first := AlipayPayment{TradeNo: "SCHEMA-A", UserId: 99, Kind: AlipayPaymentKindTopUp, Status: common.TopUpStatusPending}
				second := first
				second.TradeNo = "SCHEMA-B"
				require.NoError(t, db.Create(&first).Error)
				require.NoError(t, db.Create(&second).Error, "multiple pending NULL gateway IDs must coexist")
				duplicate := first
				duplicate.Id = 0
				assert.Error(t, db.Create(&duplicate).Error, "merchant order IDs must be unique")
				gateway := "202611220000001"
				require.NoError(t, db.Model(&first).Update("gateway_trade_no", gateway).Error)
				assert.Error(t, db.Model(&second).Update("gateway_trade_no", gateway).Error, "provider transaction IDs must be unique")
			})

			t.Run("creation_validation_and_atomic_order_snapshot", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 0)
				for _, tc := range []struct {
					name   string
					mutate func(*TopUp, *AlipayPayment)
				}{
					{"provider", func(topup *TopUp, _ *AlipayPayment) { topup.PaymentProvider = PaymentProviderEpay }},
					{"negative_amount", func(topup *TopUp, _ *AlipayPayment) { topup.Amount = -1 }},
					{"fractional_cents", func(topup *TopUp, _ *AlipayPayment) { topup.Money = 6.131 }},
					{"quota_ceiling", func(_ *TopUp, payment *AlipayPayment) { payment.CreditedQuota = common.MaxWalletQuota + 1 }},
					{"private_key", func(_ *TopUp, payment *AlipayPayment) {
						payment.AlipayPublicKey = base64.StdEncoding.EncodeToString(x509.MarshalPKCS1PrivateKey(key))
					}},
					{"hidden_private_pem_prefix", func(_ *TopUp, payment *AlipayPayment) { payment.AlipayPublicKey = "PRIVATE MATERIAL\n" + publicKey }},
					{"wrong_owner", func(_ *TopUp, payment *AlipayPayment) { payment.UserId++ }},
					{"missing_signing_fingerprint", func(_ *TopUp, payment *AlipayPayment) { payment.SigningConfigFingerprint = "" }},
					{"non_pending", func(_ *TopUp, payment *AlipayPayment) { payment.Status = common.TopUpStatusSuccess }},
				} {
					t.Run(tc.name, func(t *testing.T) {
						topup, payment := newAlipayPaymentTestTopUp(user.Id, "INVALID-"+tc.name, publicKey)
						tc.mutate(topup, payment)
						require.Error(t, InsertAlipayTopUp(topup, payment))
						assert.Nil(t, GetTopUpByTradeNo(topup.TradeNo))
						_, err := GetAlipayPaymentByTradeNo(topup.TradeNo)
						assert.ErrorIs(t, err, ErrAlipayPaymentNotFound)
					})
				}
				// Failure at the second INSERT must roll the ordinary order back.
				_, existing := newAlipayPaymentTestTopUp(user.Id, "CREATE-ROLLBACK", publicKey)
				existing.Status = common.TopUpStatusPending
				require.NoError(t, db.Create(existing).Error)
				topup, snapshot := newAlipayPaymentTestTopUp(user.Id, existing.TradeNo, publicKey)
				require.Error(t, InsertAlipayTopUp(topup, snapshot))
				assert.Zero(t, topup.Id)
				assert.Zero(t, snapshot.Id)
				assert.Nil(t, GetTopUpByTradeNo(existing.TradeNo))

				plan := newAlipayPaymentTestPlan(t, 1)
				order, payment := newAlipayPaymentTestSubscription(user.Id, plan, "STALE-PLAN", publicKey)
				stalePlan := *plan
				stalePlan.TotalAmount++
				require.ErrorIs(t, InsertAlipaySubscriptionOrder(order, payment, &stalePlan), ErrAlipayPaymentMismatch)
				assert.Nil(t, GetSubscriptionOrderByTradeNo(order.TradeNo))
				payment.ExpectedAmountCents++
				require.ErrorIs(t, InsertAlipaySubscriptionOrder(order, payment, plan), ErrAlipayPaymentMismatch)
				payment.ExpectedAmountCents--
				payment.ExchangeRate = "1e999999999"
				require.ErrorIs(t, InsertAlipaySubscriptionOrder(order, payment, plan), ErrAlipayPaymentInvalid)
				payment.ExchangeRate = "8"
				require.ErrorIs(t, InsertAlipaySubscriptionOrder(order, payment, plan), ErrAlipayPaymentInvalid, "stale exchange settings cannot create a checkout")
				payment.ExchangeRate = "7"
				require.NoError(t, db.Model(plan).Update("enabled", false).Error)
				require.NoError(t, db.First(plan, plan.Id).Error)
				require.ErrorIs(t, InsertAlipaySubscriptionOrder(order, payment, plan), ErrAlipayPaymentInvalid)
			})

			t.Run("zero_legacy_display_amount_credits_positive_snapshot_once", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 3)
				topup, payment := newAlipayPaymentTestTopUp(user.Id, "ZERO-DISPLAY-AMOUNT", publicKey)
				topup.Amount = 0
				payment.CreateTime = common.GetTimestamp() - 3600
				require.NoError(t, InsertAlipayTopUp(topup, payment))
				assert.Equal(t, payment.CreateTime+AlipayPaymentLifetimeSeconds, payment.ExpireTime)
				assert.Less(t, payment.ExpireTime, common.GetTimestamp(), "elapsed checkout timeout must not reject a paid notification")
				for _, expectedAlreadyDone := range []bool{false, true} {
					alreadyDone, err := CompleteAlipayPayment(payment.TradeNo, "202611220000099", 613, payment.AppId, payment.SellerId, "127.0.0.1")
					require.NoError(t, err)
					assert.Equal(t, expectedAlreadyDone, alreadyDone)
					assert.Equal(t, 1003, getUserQuotaForPaymentGuardTest(t, user.Id))
				}
				assert.Zero(t, GetTopUpByTradeNo(payment.TradeNo).Amount)
				require.ErrorIs(t, CancelAlipayPayment(payment.TradeNo, user.Id), ErrAlipayPaymentStatusInvalid)
			})

			t.Run("creation_rejects_stale_configuration_snapshot", func(t *testing.T) {
				t.Cleanup(func() { operation_setting.SetAlipayOfficialSetting(settings) })
				user := newAlipayPaymentTestUser(t, 0)
				for _, tc := range []struct {
					name   string
					mutate func(*operation_setting.AlipayOfficialSetting)
				}{
					{"app", func(s *operation_setting.AlipayOfficialSetting) { s.AppID = "2026112200000002" }},
					{"sandbox", func(s *operation_setting.AlipayOfficialSetting) { s.Sandbox = true }},
					{"product", func(s *operation_setting.AlipayOfficialSetting) { s.Product = AlipayPaymentProductWap }},
				} {
					stale := settings
					tc.mutate(&stale)
					operation_setting.SetAlipayOfficialSetting(stale)
					topup, payment := newAlipayPaymentTestTopUp(user.Id, "STALE-CONFIG-"+tc.name, publicKey)
					payment.AppId, payment.Sandbox, payment.Product = stale.AppID, stale.Sandbox, stale.Product
					require.ErrorIs(t, InsertAlipayTopUp(topup, payment), ErrAlipayPaymentInvalid)
					assert.Nil(t, GetTopUpByTradeNo(payment.TradeNo))
				}
				operation_setting.SetAlipayOfficialSetting(settings)
				require.NoError(t, db.Model(&Option{}).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "sandbox"}).Update("value", "true").Error)
				t.Cleanup(func() {
					assert.NoError(t, db.Model(&Option{}).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "sandbox"}).Update("value", "false").Error)
				})
				topup, payment := newAlipayPaymentTestTopUp(user.Id, "STALE-NODE-CONFIG", publicKey)
				require.ErrorIs(t, InsertAlipayTopUp(topup, payment), ErrAlipayPaymentInvalid)
				assert.Nil(t, GetTopUpByTradeNo(payment.TradeNo))
			})

			t.Run("request_signing_fingerprint_rejects_key_only_rotation", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 0)
				plan := newAlipayPaymentTestPlan(t, 1)
				topup, payment := newAlipayPaymentTestTopUp(user.Id, "STALE-SIGNER-WALLET", publicKey)
				order, subscriptionPayment := newAlipayPaymentTestSubscription(user.Id, plan, "STALE-SIGNER-SUB", publicKey)
				capturedFingerprint := payment.SigningConfigFingerprint
				// Rotate only the merchant signing key; public payment facts and all
				// other settings remain exactly those captured for the checkout.
				rotated := settings
				rotatedKey, err := rsa.GenerateKey(rand.Reader, 2048)
				require.NoError(t, err)
				rotated.MerchantPrivateKey = string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(rotatedKey)}))
				require.NoError(t, rotated.Normalize())
				require.NotEqual(t, capturedFingerprint, operation_setting.AlipayOfficialSettingFingerprint(rotated))
				privateKeyOption := map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "merchant_private_key"}
				t.Cleanup(func() {
					operation_setting.SetAlipayOfficialSetting(settings)
					assert.NoError(t, db.Model(&Option{}).Where(privateKeyOption).Update("value", settings.MerchantPrivateKey).Error)
				})
				require.NoError(t, db.Model(&Option{}).Where(privateKeyOption).Update("value", rotated.MerchantPrivateKey).Error)
				operation_setting.SetAlipayOfficialSetting(rotated)
				// Both current and persisted settings now agree; only the request's
				// pre-rotation fingerprint distinguishes the stale signed checkout.
				require.ErrorIs(t, InsertAlipayTopUp(topup, payment), ErrAlipayPaymentInvalid)
				require.ErrorIs(t, InsertAlipaySubscriptionOrder(order, subscriptionPayment, plan), ErrAlipayPaymentInvalid)
				assert.Nil(t, GetTopUpByTradeNo(payment.TradeNo))
				assert.Nil(t, GetSubscriptionOrderByTradeNo(subscriptionPayment.TradeNo))
				payment.SigningConfigFingerprint = operation_setting.AlipayOfficialSettingFingerprint(rotated)
				require.NoError(t, InsertAlipayTopUp(topup, payment))
				saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
				require.NoError(t, err)
				assert.Empty(t, saved.SigningConfigFingerprint, "the request fingerprint must never be persisted")
				assert.False(t, db.Migrator().HasColumn(&AlipayPayment{}, "signing_config_fingerprint"))
				encoded, err := common.Marshal(payment)
				require.NoError(t, err)
				assert.NotContains(t, string(encoded), payment.SigningConfigFingerprint)
				assert.NotContains(t, string(encoded), "signing_config_fingerprint")
			})

			t.Run("wallet_snapshot_concurrent_duplicates_and_visibility", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 7)
				topup, payment := newAlipayPaymentTestTopUp(user.Id, "WALLET-ONCE", publicKey)
				require.NoError(t, InsertAlipayTopUp(topup, payment))
				// Disabling checkout after creation must not disable settlement.
				disabled := operation_setting.GetAlipayOfficialSetting()
				disabled.Enabled = false
				operation_setting.SetAlipayOfficialSetting(disabled)
				require.NoError(t, db.Model(&Option{}).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "enabled"}).Update("value", "false").Error)
				t.Cleanup(func() {
					operation_setting.SetAlipayOfficialSetting(settings)
					assert.NoError(t, db.Model(&Option{}).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "enabled"}).Update("value", "true").Error)
				})
				useUserCacheMiniRedis(t)
				require.NoError(t, populateUserCache(*user))
				previousQuotaPerUnit := common.QuotaPerUnit
				common.QuotaPerUnit = 1
				t.Cleanup(func() { common.QuotaPerUnit = previousQuotaPerUnit })
				const workers = 4
				results := make([]bool, workers)
				completionErrors := make([]error, workers)
				start := make(chan struct{})
				var wg sync.WaitGroup
				for i := range workers {
					wg.Go(func() {
						<-start
						results[i], completionErrors[i] = CompleteAlipayPayment(payment.TradeNo, "202611220000101", 613, payment.AppId, payment.SellerId, "127.0.0.1")
					})
				}
				close(start)
				wg.Wait()
				firstCompletions := 0
				for i := range workers {
					require.NoError(t, completionErrors[i])
					if !results[i] {
						firstCompletions++
					}
				}
				assert.Equal(t, 1, firstCompletions)
				assert.Equal(t, 1007, getUserQuotaForPaymentGuardTest(t, user.Id))
				cached, err := cacheGetUserBase(user.Id)
				require.NoError(t, err)
				assert.Equal(t, 1007, cached.Quota, "only the committed first credit may reach Redis")
				saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
				require.NoError(t, err)
				require.NotNil(t, saved.GatewayTradeNo)
				assert.Equal(t, "202611220000101", *saved.GatewayTradeNo)
				assert.Equal(t, common.TopUpStatusSuccess, saved.Status)
				assert.NotZero(t, saved.CompleteTime)
				require.ErrorContains(t, ManualCompleteTopUp(payment.TradeNo, "127.0.0.1"), "verified payment notification")
				for _, tc := range []struct {
					gateway, app, seller string
					amount               int64
				}{
					{"202611220000102", payment.AppId, payment.SellerId, 613},
					{"202611220000101", "2026112200000002", payment.SellerId, 613},
					{"202611220000101", payment.AppId, "2088000000000002", 613},
					{"202611220000101", payment.AppId, payment.SellerId, 614},
				} {
					already, err := CompleteAlipayPayment(payment.TradeNo, tc.gateway, tc.amount, tc.app, tc.seller, "127.0.0.1")
					require.ErrorIs(t, err, ErrAlipayPaymentMismatch)
					assert.False(t, already, "duplicate success cannot bypass expected-facts verification")
				}
				var logs []*Log
				require.NoError(t, db.Where("user_id = ?", user.Id).Find(&logs).Error)
				require.Len(t, logs, 1)
				adminLogs := []*Log{new(Log)}
				*adminLogs[0] = *logs[0]
				FormatAdminLogs(adminLogs)
				var privateMetadata map[string]any
				require.NoError(t, common.UnmarshalJsonStr(adminLogs[0].Other, &privateMetadata))
				require.Contains(t, privateMetadata, "admin_info")
				adminInfo, ok := privateMetadata["admin_info"].(map[string]any)
				require.True(t, ok)
				assert.Equal(t, PaymentMethodAlipayOfficial, adminInfo["payment_method"])
				assert.Equal(t, PaymentProviderAlipayOfficial, adminInfo["callback_payment_method"])
				formatUserLogs(logs, 0)
				assert.NotContains(t, logs[0].Other, "admin_info")
				for _, value := range []any{saved, GetTopUpByTradeNo(payment.TradeNo), adminLogs, logs} {
					encoded, err := common.Marshal(value)
					require.NoError(t, err)
					for _, sensitive := range []string{"alipay_public_key", "plan_snapshot", "expected_amount_cents", "credited_quota", "exchange_rate", "gateway_trade_no", payment.AppId, payment.SellerId, publicKey} {
						assert.NotContains(t, string(encoded), sensitive)
					}
				}
			})

			t.Run("pending_expected_facts_and_associated_order_guards", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 5)
				topup, payment := newAlipayPaymentTestTopUp(user.Id, "WALLET-GUARDS", publicKey)
				require.NoError(t, InsertAlipayTopUp(topup, payment))
				require.ErrorContains(t, ManualCompleteTopUp(payment.TradeNo, "127.0.0.1"), "verified payment notification")
				for _, tc := range []struct {
					gateway, app, seller string
					amount               int64
				}{
					{"", payment.AppId, payment.SellerId, 613},
					{"bad-id", payment.AppId, payment.SellerId, 613},
					{strings.Repeat("1", 65), payment.AppId, payment.SellerId, 613},
					{"202611220000201", "2", payment.SellerId, 613},
					{"202611220000201", payment.AppId, "3", 613},
					{"202611220000201", payment.AppId, payment.SellerId, 612},
				} {
					_, err := CompleteAlipayPayment(payment.TradeNo, tc.gateway, tc.amount, tc.app, tc.seller, "127.0.0.1")
					require.Error(t, err)
				}
				for _, tc := range []struct {
					column  string
					bad, ok any
				}{
					{"payment_provider", PaymentProviderEpay, PaymentProviderAlipayOfficial},
					{"payment_method", "alipay", PaymentMethodAlipayOfficial},
					{"user_id", user.Id + 1, user.Id},
					{"status", common.TopUpStatusExpired, common.TopUpStatusPending},
					{"money", 6.14, 6.13},
				} {
					require.NoError(t, db.Model(topup).Update(tc.column, tc.bad).Error)
					_, err := CompleteAlipayPayment(payment.TradeNo, "202611220000201", 613, payment.AppId, payment.SellerId, "127.0.0.1")
					require.Error(t, err, tc.column)
					require.NoError(t, db.Model(topup).Update(tc.column, tc.ok).Error)
				}
				saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
				require.NoError(t, err)
				assert.Equal(t, common.TopUpStatusPending, saved.Status)
				assert.Nil(t, saved.GatewayTradeNo)
				assert.Equal(t, 5, getUserQuotaForPaymentGuardTest(t, user.Id))
				for _, updates := range []map[string]any{
					{"payment_provider": PaymentProviderAlipayOfficial, "payment_method": "alipay"},
					{"payment_provider": PaymentProviderEpay, "payment_method": PaymentMethodAlipayOfficial},
				} {
					require.NoError(t, db.Model(topup).Updates(updates).Error)
					require.ErrorContains(t, ManualCompleteTopUp(payment.TradeNo, "127.0.0.1"), "verified payment notification")
				}
			})

			t.Run("wallet_capacity_and_gateway_reuse_roll_back", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, common.MaxWalletQuota-1000)
				topup, payment := newAlipayPaymentTestTopUp(user.Id, "WALLET-CEILING", publicKey)
				require.NoError(t, InsertAlipayTopUp(topup, payment))
				require.NoError(t, db.Model(&User{}).Where("id = ?", user.Id).Update("quota", common.MaxWalletQuota-999).Error)
				_, err := CompleteAlipayPayment(payment.TradeNo, "202611220000301", 613, payment.AppId, payment.SellerId, "127.0.0.1")
				require.ErrorIs(t, err, ErrTopUpQuotaLimitExceeded)
				assert.Equal(t, common.TopUpStatusPending, GetTopUpByTradeNo(payment.TradeNo).Status)
				saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
				require.NoError(t, err)
				assert.Nil(t, saved.GatewayTradeNo)
				require.NoError(t, db.Model(&User{}).Where("id = ?", user.Id).Update("quota", common.MaxWalletQuota-1000).Error)
				_, err = CompleteAlipayPayment(payment.TradeNo, "202611220000301", 613, payment.AppId, payment.SellerId, "127.0.0.1")
				require.NoError(t, err)
				assert.Equal(t, common.MaxWalletQuota, getUserQuotaForPaymentGuardTest(t, user.Id))
				otherUser := newAlipayPaymentTestUser(t, 0)
				otherTopup, otherPayment := newAlipayPaymentTestTopUp(otherUser.Id, "GATEWAY-REUSE", publicKey)
				require.NoError(t, InsertAlipayTopUp(otherTopup, otherPayment))
				_, err = CompleteAlipayPayment(otherPayment.TradeNo, "202611220000301", 613, otherPayment.AppId, otherPayment.SellerId, "127.0.0.1")
				require.Error(t, err)
				assert.Equal(t, 0, getUserQuotaForPaymentGuardTest(t, otherUser.Id))
				assert.Equal(t, common.TopUpStatusPending, GetTopUpByTradeNo(otherPayment.TradeNo).Status)
			})

			t.Run("subscription_checkout_reserves_slot_until_verified_cancellation", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 17)
				plan := newAlipayPaymentTestPlan(t, 1)
				order, payment := newAlipayPaymentTestSubscription(user.Id, plan, "SUB-RESERVED", publicKey)
				payment.CreateTime = common.GetTimestamp() - 3600
				require.NoError(t, InsertAlipaySubscriptionOrder(order, payment, plan))
				assert.Equal(t, payment.CreateTime+AlipayPaymentLifetimeSeconds, payment.ExpireTime)
				blockedOrder, blockedPayment := newAlipayPaymentTestSubscription(user.Id, plan, "SUB-RESERVATION-BLOCKED", publicKey)
				require.ErrorContains(t, InsertAlipaySubscriptionOrder(blockedOrder, blockedPayment, plan), "A subscription purchase is already pending or the purchase limit has been reached")
				assert.Nil(t, GetSubscriptionOrderByTradeNo(blockedOrder.TradeNo))
				require.ErrorIs(t, CancelAlipayPayment(payment.TradeNo, user.Id+1), ErrAlipayPaymentMismatch)
				for range 2 {
					require.NoError(t, CancelAlipayPayment(payment.TradeNo, user.Id))
				}
				cancelled, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
				require.NoError(t, err)
				assert.Equal(t, common.TopUpStatusExpired, cancelled.Status)
				assert.Nil(t, cancelled.GatewayTradeNo)
				assert.NotZero(t, cancelled.CompleteTime)
				assert.Equal(t, common.TopUpStatusExpired, GetSubscriptionOrderByTradeNo(payment.TradeNo).Status)
				assert.Nil(t, GetTopUpByTradeNo(payment.TradeNo))
				_, err = CompleteAlipayPayment(payment.TradeNo, "202611220000601", 6993, payment.AppId, payment.SellerId, "127.0.0.1")
				require.ErrorIs(t, err, ErrAlipayPaymentStatusInvalid)
				require.NoError(t, InsertAlipaySubscriptionOrder(blockedOrder, blockedPayment, plan))
				_, err = CompleteAlipayPayment(blockedPayment.TradeNo, "202611220000602", 6993, blockedPayment.AppId, blockedPayment.SellerId, "127.0.0.1")
				require.NoError(t, err)
				require.ErrorIs(t, CancelAlipayPayment(blockedPayment.TradeNo, user.Id), ErrAlipayPaymentStatusInvalid)
				thirdOrder, thirdPayment := newAlipayPaymentTestSubscription(user.Id, plan, "SUB-PURCHASED-SLOT", publicKey)
				require.ErrorContains(t, InsertAlipaySubscriptionOrder(thirdOrder, thirdPayment, plan), "A subscription purchase is already pending or the purchase limit has been reached")
				var subscriptionCount, logCount int64
				require.NoError(t, db.Model(&UserSubscription{}).Where("user_id = ? AND plan_id = ?", user.Id, plan.Id).Count(&subscriptionCount).Error)
				require.NoError(t, db.Model(&Log{}).Where("user_id = ?", user.Id).Count(&logCount).Error)
				assert.EqualValues(t, 1, subscriptionCount)
				assert.EqualValues(t, 1, logCount)
				assert.Equal(t, 17, getUserQuotaForPaymentGuardTest(t, user.Id))
			})

			t.Run("reserved_subscription_fulfills_after_other_provider_purchase", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 31)
				plan := newAlipayPaymentTestPlan(t, 1)
				order, payment := newAlipayPaymentTestSubscription(user.Id, plan, "SUB-OTHER-PROVIDER", publicKey)
				require.NoError(t, InsertAlipaySubscriptionOrder(order, payment, plan))
				originalSnapshot := payment.PlanSnapshot
				// A legitimate purchase through another provider fills the current
				// cap after this official checkout already reserved its entitlement.
				otherOrder := &SubscriptionOrder{
					UserId: user.Id, PlanId: plan.Id, Money: plan.PriceAmount, TradeNo: "OTHER-PROVIDER-PURCHASE",
					PaymentMethod: PaymentMethodStripe, PaymentProvider: PaymentProviderStripe, Status: common.TopUpStatusPending,
				}
				require.NoError(t, otherOrder.Insert())
				require.NoError(t, PurgeSubscriptionPlanCache())
				t.Cleanup(func() { assert.NoError(t, PurgeSubscriptionPlanCache()) })
				require.NoError(t, CompleteSubscriptionOrder(otherOrder.TradeNo, "", PaymentProviderStripe, PaymentMethodStripe))
				for _, expectedAlready := range []bool{false, true} {
					already, err := CompleteAlipayPayment(payment.TradeNo, "202611220000604", 6993, payment.AppId, payment.SellerId, "127.0.0.1")
					require.NoError(t, err)
					assert.Equal(t, expectedAlready, already)
				}
				saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
				require.NoError(t, err)
				assert.Equal(t, common.TopUpStatusSuccess, saved.Status)
				assert.Equal(t, originalSnapshot, saved.PlanSnapshot)
				var originalPlan SubscriptionPlan
				require.NoError(t, common.UnmarshalJsonStr(saved.PlanSnapshot, &originalPlan))
				assert.Equal(t, 1, originalPlan.MaxPurchasePerUser)
				var subscriptions, logs int64
				require.NoError(t, db.Model(&UserSubscription{}).Where("user_id = ? AND plan_id = ?", user.Id, plan.Id).Count(&subscriptions).Error)
				require.NoError(t, db.Model(&Log{}).Where("user_id = ?", user.Id).Count(&logs).Error)
				assert.EqualValues(t, 2, subscriptions)
				assert.EqualValues(t, 2, logs)
				assert.Equal(t, 31, getUserQuotaForPaymentGuardTest(t, user.Id))
				anotherOrder, anotherPayment := newAlipayPaymentTestSubscription(user.Id, plan, "SUB-AFTER-OTHER-PROVIDER", publicKey)
				require.ErrorContains(t, InsertAlipaySubscriptionOrder(anotherOrder, anotherPayment, plan), "A subscription purchase is already pending or the purchase limit has been reached")
			})

			t.Run("wallet_verified_cancellation_is_atomic_and_idempotent", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 23)
				topup, payment := newAlipayPaymentTestTopUp(user.Id, "CANCEL-WALLET", publicKey)
				require.NoError(t, InsertAlipayTopUp(topup, payment))
				forcedErr := errors.New("forced cancellation snapshot failure")
				const callbackName = "test:alipay_cancel_failure"
				require.NoError(t, db.Callback().Update().Before("gorm:update").Register(callbackName, func(tx *gorm.DB) {
					if tx.Statement.Table == db.NamingStrategy.TableName("AlipayPayment") {
						tx.AddError(forcedErr)
					}
				}))
				cancelErr := CancelAlipayPayment(payment.TradeNo, user.Id)
				require.NoError(t, db.Callback().Update().Remove(callbackName))
				require.ErrorIs(t, cancelErr, forcedErr)
				assert.Equal(t, common.TopUpStatusPending, GetTopUpByTradeNo(payment.TradeNo).Status)
				saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
				require.NoError(t, err)
				assert.Equal(t, common.TopUpStatusPending, saved.Status)
				for range 2 {
					require.NoError(t, CancelAlipayPayment(payment.TradeNo, user.Id))
				}
				assert.Equal(t, common.TopUpStatusExpired, GetTopUpByTradeNo(payment.TradeNo).Status)
				_, err = CompleteAlipayPayment(payment.TradeNo, "202611220000603", 613, payment.AppId, payment.SellerId, "127.0.0.1")
				require.ErrorIs(t, err, ErrAlipayPaymentStatusInvalid)
				assert.Equal(t, 23, getUserQuotaForPaymentGuardTest(t, user.Id))
				var logCount int64
				require.NoError(t, db.Model(&Log{}).Where("user_id = ?", user.Id).Count(&logCount).Error)
				assert.Zero(t, logCount)
			})

			t.Run("reserved_subscription_honors_snapshot_after_cap_raise", func(t *testing.T) {
				user := newAlipayPaymentTestUser(t, 100)
				plan := newAlipayPaymentTestPlan(t, 1)
				orders := make([]*SubscriptionOrder, 2)
				payments := make([]*AlipayPayment, 2)
				for i := range 2 {
					if i == 1 {
						// B is admitted legitimately only after the administrator raises
						// the cap. A retains its original cap-one snapshot.
						require.NoError(t, db.Model(plan).Update("max_purchase_per_user", 2).Error)
						require.NoError(t, db.First(plan, plan.Id).Error)
						plan.NormalizeDefaults()
					}
					orders[i], payments[i] = newAlipayPaymentTestSubscription(user.Id, plan, fmt.Sprintf("SUB-LIMIT-%d", i), publicKey)
					require.NoError(t, InsertAlipaySubscriptionOrder(orders[i], payments[i], plan))
					assert.Equal(t, plan.Id, payments[i].PlanId)
				}
				// Subscriptions also settle after checkout has been disabled.
				disabled := settings
				disabled.Enabled = false
				operation_setting.SetAlipayOfficialSetting(disabled)
				require.NoError(t, db.Model(&Option{}).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "enabled"}).Update("value", "false").Error)
				t.Cleanup(func() {
					operation_setting.SetAlipayOfficialSetting(settings)
					assert.NoError(t, db.Model(&Option{}).Where(map[string]any{"key": operation_setting.AlipayOfficialOptionPrefix + "enabled"}).Update("value", "true").Error)
				})
				// Every request-time plan term survives later administrator edits.
				require.NoError(t, db.Model(plan).Updates(map[string]any{
					"enabled": false, "total_amount": 999999, "custom_seconds": 7200,
					"quota_reset_custom_seconds": 1200, "max_purchase_per_user": 0,
					"upgrade_group": "different", "downgrade_group": "different", "allow_wallet_overflow": true,
				}).Error)
				already, err := CompleteAlipayPayment(payments[1].TradeNo, "202611220000401", 6993, payments[1].AppId, payments[1].SellerId, "127.0.0.1")
				require.NoError(t, err, "B settles before the older cap-one reservation A")
				assert.False(t, already)
				results := make([]bool, 2)
				completionErrors := make([]error, 2)
				start := make(chan struct{})
				var wg sync.WaitGroup
				for i := range 2 {
					wg.Go(func() {
						<-start
						results[i], completionErrors[i] = CompleteAlipayPayment(payments[0].TradeNo, "202611220000400", 6993, payments[0].AppId, payments[0].SellerId, "127.0.0.1")
					})
				}
				close(start)
				wg.Wait()
				for _, err := range completionErrors {
					require.NoError(t, err, "A's paid reservation cannot be rejected by its frozen cap")
				}
				assert.NotEqual(t, results[0], results[1], "exactly one concurrent A notification performs fulfillment")
				var subscriptions []UserSubscription
				require.NoError(t, db.Where("user_id = ?", user.Id).Find(&subscriptions).Error)
				require.Len(t, subscriptions, 2)
				for _, subscription := range subscriptions {
					assert.EqualValues(t, 12345, subscription.AmountTotal)
					assert.EqualValues(t, 3600, subscription.EndTime-subscription.StartTime)
					assert.EqualValues(t, 600, subscription.NextResetTime-subscription.StartTime)
					assert.Equal(t, "premium", subscription.UpgradeGroup)
					assert.Equal(t, "default", subscription.DowngradeGroup)
					assert.False(t, subscription.AllowWalletOverflow)
				}
				assert.Equal(t, 100, getUserQuotaForPaymentGuardTest(t, user.Id))
				for i, payment := range payments {
					saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
					require.NoError(t, err)
					assert.Equal(t, common.TopUpStatusSuccess, saved.Status)
					assert.Equal(t, payment.PlanSnapshot, saved.PlanSnapshot)
					var snapshotPlan SubscriptionPlan
					require.NoError(t, common.UnmarshalJsonStr(saved.PlanSnapshot, &snapshotPlan))
					assert.Equal(t, i+1, snapshotPlan.MaxPurchasePerUser, "fulfillment must not rewrite the validated original snapshot")
					history := GetTopUpByTradeNo(payment.TradeNo)
					require.NotNil(t, history)
					assert.Equal(t, PaymentProviderAlipayOfficial, history.PaymentProvider)
					assert.Equal(t, 9.99, history.Money, "ordinary subscription accounting remains USD")
					assert.Zero(t, history.Amount)
					var ordinaryOrder SubscriptionOrder
					require.NoError(t, db.Where("trade_no = ?", payment.TradeNo).First(&ordinaryOrder).Error)
					assert.Equal(t, common.TopUpStatusSuccess, ordinaryOrder.Status)
					encoded, err := common.Marshal([]any{payment, &ordinaryOrder, history})
					require.NoError(t, err)
					for _, sensitive := range []string{"alipay_public_key", "plan_snapshot", "expected_amount_cents", "exchange_rate", payment.AppId, payment.SellerId, payment.SigningConfigFingerprint} {
						assert.NotContains(t, string(encoded), sensitive)
					}
				}
				already, err = CompleteAlipayPayment(payments[0].TradeNo, "202611220000400", 6993, payments[0].AppId, payments[0].SellerId, "127.0.0.1")
				require.NoError(t, err)
				assert.True(t, already)
				_, err = CompleteAlipayPayment(payments[0].TradeNo, "202611220000499", 6993, payments[0].AppId, payments[0].SellerId, "127.0.0.1")
				require.ErrorIs(t, err, ErrAlipayPaymentMismatch)
				_, err = CompleteAlipayPayment(payments[0].TradeNo, "202611220000400", 6994, payments[0].AppId, payments[0].SellerId, "127.0.0.1")
				require.ErrorIs(t, err, ErrAlipayPaymentMismatch)
				var logCount int64
				require.NoError(t, db.Model(&Log{}).Where("user_id = ?", user.Id).Count(&logCount).Error)
				assert.EqualValues(t, 2, logCount)
			})

			t.Run("final_snapshot_failure_rolls_back_all_accounting", func(t *testing.T) {
				for _, kind := range []string{AlipayPaymentKindTopUp, AlipayPaymentKindSubscription} {
					t.Run(kind, func(t *testing.T) {
						user := newAlipayPaymentTestUser(t, 11)
						topup, payment := newAlipayPaymentTestTopUp(user.Id, "ROLLBACK-"+kind, publicKey)
						if kind == AlipayPaymentKindTopUp {
							require.NoError(t, InsertAlipayTopUp(topup, payment))
						} else {
							plan := newAlipayPaymentTestPlan(t, 1)
							order, snapshot := newAlipayPaymentTestSubscription(user.Id, plan, payment.TradeNo, publicKey)
							payment = snapshot
							require.NoError(t, InsertAlipaySubscriptionOrder(order, payment, plan))
						}
						useUserCacheMiniRedis(t)
						require.NoError(t, populateUserCache(*user))
						forcedErr := errors.New("forced snapshot write failure")
						const callbackName = "test:alipay_snapshot_failure"
						require.NoError(t, db.Callback().Update().Before("gorm:update").Register(callbackName, func(tx *gorm.DB) {
							if tx.Statement.Table == db.NamingStrategy.TableName("AlipayPayment") {
								tx.AddError(forcedErr)
							}
						}))
						t.Cleanup(func() { assert.NoError(t, db.Callback().Update().Remove(callbackName)) })
						_, err := CompleteAlipayPayment(payment.TradeNo, "202611220000501", payment.ExpectedAmountCents, payment.AppId, payment.SellerId, "127.0.0.1")
						require.ErrorIs(t, err, forcedErr)
						assert.Equal(t, 11, getUserQuotaForPaymentGuardTest(t, user.Id))
						cached, err := cacheGetUserBase(user.Id)
						require.NoError(t, err)
						assert.Equal(t, 11, cached.Quota)
						saved, err := GetAlipayPaymentByTradeNo(payment.TradeNo)
						require.NoError(t, err)
						assert.Equal(t, common.TopUpStatusPending, saved.Status)
						assert.Nil(t, saved.GatewayTradeNo)
						assert.Zero(t, saved.CompleteTime)
						var logCount, subscriptionCount int64
						require.NoError(t, db.Model(&Log{}).Where("user_id = ?", user.Id).Count(&logCount).Error)
						require.NoError(t, db.Model(&UserSubscription{}).Where("user_id = ?", user.Id).Count(&subscriptionCount).Error)
						assert.Zero(t, logCount)
						assert.Zero(t, subscriptionCount)
						if kind == AlipayPaymentKindTopUp {
							assert.Equal(t, common.TopUpStatusPending, GetTopUpByTradeNo(payment.TradeNo).Status)
						} else {
							assert.Nil(t, GetTopUpByTradeNo(payment.TradeNo))
							assert.Equal(t, common.TopUpStatusPending, GetSubscriptionOrderByTradeNo(payment.TradeNo).Status)
							var groupRow User
							require.NoError(t, db.Select(commonGroupCol).Where("id = ?", user.Id).First(&groupRow).Error)
							assert.Equal(t, "default", groupRow.Group)
						}
					})
				}
			})
		})
	}
}
