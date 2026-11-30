/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import React from 'react';
import {
  Banner,
  Modal,
  Typography,
  Card,
  Button,
  Select,
  Divider,
  Tooltip,
} from '@douyinfe/semi-ui';
import { Crown, CalendarClock, Package } from 'lucide-react';
import { SiStripe } from 'react-icons/si';
import { IconCreditCard } from '@douyinfe/semi-icons';
import { getOfficialAlipayCnyAmount } from '../../../helpers/payment';
import { renderQuota } from '../../../helpers';
import { getCurrencyConfig, getQuotaPerUnit } from '../../../helpers/render';
import {
  formatSubscriptionDuration,
  formatSubscriptionResetPeriod,
  getSubscriptionBalanceQuota,
} from '../../../helpers/subscriptionFormat';

import type { TFunction } from 'i18next';
import type {
  PaymentCapabilities,
  SubscriptionPlanRow,
  WalletPayMethod,
} from '../../../types/users-payments';
interface SubscriptionPurchaseModalProps extends PaymentCapabilities {
  t: TFunction;
  visible: boolean;
  onCancel: () => void;
  selectedPlan: SubscriptionPlanRow | null;
  paying: boolean;
  selectedEpayMethod: string;
  setSelectedEpayMethod: (method: string) => void;
  epayMethods?: WalletPayMethod[];
  purchaseLimitInfo?: { limit: number; count: number } | null;
  userQuota?: number;
  onPayStripe: () => Promise<void>;
  onPayOfficialAlipay: () => Promise<void>;
  onPayCreem: () => Promise<void>;
  onPayEpay: () => Promise<void>;
  onPayBalance: () => Promise<void>;
}

const { Text } = Typography;

const SubscriptionPurchaseModal = ({
  t,
  visible,
  onCancel,
  selectedPlan,
  paying,
  selectedEpayMethod,
  setSelectedEpayMethod,
  epayMethods = [],
  enableOnlineTopUp = false,
  enableStripeTopUp = false,
  enableOfficialAlipay = false,
  officialAlipayExchangeRate,
  enableCreemTopUp = false,
  purchaseLimitInfo = null,
  userQuota = 0,
  onPayStripe,
  onPayOfficialAlipay,
  onPayCreem,
  onPayEpay,
  onPayBalance,
}: SubscriptionPurchaseModalProps) => {
  const plan = selectedPlan?.plan;
  const totalAmount = Number(plan?.total_amount || 0);
  const { symbol, rate } = getCurrencyConfig();
  const price = plan ? Number(plan.price_amount || 0) : 0;
  const convertedPrice = price * rate;
  const displayPrice = convertedPrice.toFixed(
    Number.isInteger(convertedPrice) ? 0 : 2,
  );
  // 只有当管理员开启支付网关 AND 套餐配置了对应的支付ID时才显示
  const hasStripe = enableStripeTopUp && !!plan?.stripe_price_id;
  const hasCreem = enableCreemTopUp && !!plan?.creem_product_id;
  const hasEpay = enableOnlineTopUp && epayMethods.length > 0;
  const officialCny = getOfficialAlipayCnyAmount(
    price,
    officialAlipayExchangeRate,
  );
  const hasOfficialAlipay =
    enableOfficialAlipay && officialCny !== null && Number(officialCny) > 0;
  const hasAnyPayment = hasStripe || hasCreem || hasEpay || hasOfficialAlipay;
  const purchaseLimit = Number(purchaseLimitInfo?.limit || 0);
  const purchaseCount = Number(purchaseLimitInfo?.count || 0);
  const purchaseLimitReached =
    purchaseLimit > 0 && purchaseCount >= purchaseLimit;
  // allow_balance_pay 为空按允许处理，与后端 NormalizeDefaults 一致（model/subscription.go:204-207）
  const allowBalancePay = plan?.allow_balance_pay !== false;
  const balanceCost = getSubscriptionBalanceQuota(price, getQuotaPerUnit());
  const insufficientBalance = Number(userQuota || 0) < balanceCost;

  return (
    <Modal
      title={
        <div className='flex items-center'>
          <Crown className='mr-2' size={18} />
          {t('购买订阅套餐')}
        </div>
      }
      visible={visible}
      onCancel={onCancel}
      footer={null}
      size='small'
      centered
    >
      {plan ? (
        <div className='space-y-4 pb-10'>
          {/* 套餐信息 */}
          <Card className='!rounded-xl !border-0 bg-slate-50 dark:bg-slate-800'>
            <div className='space-y-3'>
              <div className='flex justify-between items-center'>
                <Text strong className='text-slate-700 dark:text-slate-200'>
                  {t('套餐名称')}：
                </Text>
                <Typography.Text
                  ellipsis={{ rows: 1, showTooltip: true }}
                  className='text-slate-900 dark:text-slate-100'
                  style={{ maxWidth: 200 }}
                >
                  {plan.title}
                </Typography.Text>
              </div>
              <div className='flex justify-between items-center'>
                <Text strong className='text-slate-700 dark:text-slate-200'>
                  {t('有效期')}：
                </Text>
                <div className='flex items-center'>
                  <CalendarClock size={14} className='mr-1 text-slate-500' />
                  <Text className='text-slate-900 dark:text-slate-100'>
                    {formatSubscriptionDuration(plan, t)}
                  </Text>
                </div>
              </div>
              {formatSubscriptionResetPeriod(plan, t) !== t('不重置') && (
                <div className='flex justify-between items-center'>
                  <Text strong className='text-slate-700 dark:text-slate-200'>
                    {t('重置周期')}：
                  </Text>
                  <Text className='text-slate-900 dark:text-slate-100'>
                    {formatSubscriptionResetPeriod(plan, t)}
                  </Text>
                </div>
              )}
              <div className='flex justify-between items-center'>
                <Text strong className='text-slate-700 dark:text-slate-200'>
                  {t('总额度')}：
                </Text>
                <div className='flex items-center'>
                  <Package size={14} className='mr-1 text-slate-500' />
                  {totalAmount > 0 ? (
                    <Tooltip content={`${t('原生额度')}：${totalAmount}`}>
                      <Text className='text-slate-900 dark:text-slate-100'>
                        {renderQuota(totalAmount)}
                      </Text>
                    </Tooltip>
                  ) : (
                    <Text className='text-slate-900 dark:text-slate-100'>
                      {t('不限')}
                    </Text>
                  )}
                </div>
              </div>
              {plan?.upgrade_group ? (
                <div className='flex justify-between items-center'>
                  <Text strong className='text-slate-700 dark:text-slate-200'>
                    {t('升级分组')}：
                  </Text>
                  <Text className='text-slate-900 dark:text-slate-100'>
                    {plan.upgrade_group}
                  </Text>
                </div>
              ) : null}
              <Divider margin={8} />
              <div className='flex justify-between items-center'>
                <Text strong className='text-slate-700 dark:text-slate-200'>
                  {t('应付金额')}：
                </Text>
                <Text strong className='text-xl text-purple-600'>
                  {symbol}
                  {displayPrice}
                </Text>
              </div>
              {hasOfficialAlipay && (
                <div className='space-y-1'>
                  <div className='flex flex-wrap justify-between gap-2'>
                    <Text>{t('Official Alipay')}</Text>
                    <Text strong>
                      CNY {officialCny} (USD ${price.toFixed(2)})
                    </Text>
                  </div>
                  <Text type='tertiary' size='small'>
                    {t(
                      'CNY amount is an estimate. The server confirms the final charge using the current exchange rate.',
                    )}
                  </Text>
                </div>
              )}
            </div>
          </Card>

          {/* 支付方式 */}
          {purchaseLimitReached && (
            <Banner
              type='warning'
              description={`${t('已达到购买上限')} (${purchaseCount}/${purchaseLimit})`}
              className='!rounded-xl'
              closeIcon={null}
            />
          )}

          {/* 余额支付：扣的是钱包额度，口径与后端 ceil(price × quota_per_unit) 一致 */}
          <Card className='!rounded-xl !border-0 bg-slate-50 dark:bg-slate-800'>
            <div className='space-y-2'>
              <div className='flex items-center justify-between'>
                <Text type='tertiary' size='small'>
                  {t('需要额度')}
                </Text>
                <Text size='small'>{renderQuota(balanceCost)}</Text>
              </div>
              <div className='flex items-center justify-between'>
                <Text type='tertiary' size='small'>
                  {t('当前余额')}
                </Text>
                <Text size='small'>{renderQuota(Number(userQuota || 0))}</Text>
              </div>
              {!allowBalancePay ? (
                <Banner
                  type='warning'
                  description={t('该套餐不允许使用余额兑换')}
                  closeIcon={null}
                  className='!rounded-lg'
                />
              ) : (
                insufficientBalance && (
                  <Banner
                    type='warning'
                    description={t('余额不足')}
                    closeIcon={null}
                    className='!rounded-lg'
                  />
                )
              )}
              <Button
                theme='solid'
                type='primary'
                className='w-full'
                onClick={() => {
                  void onPayBalance();
                }}
                loading={paying}
                disabled={
                  purchaseLimitReached ||
                  !allowBalancePay ||
                  insufficientBalance
                }
              >
                {t('余额支付')}
              </Button>
            </div>
          </Card>

          {hasAnyPayment ? (
            <div className='space-y-3'>
              <Text size='small' type='tertiary'>
                {t('选择支付方式')}：
              </Text>

              {/* Stripe / Creem */}
              {(hasStripe || hasCreem) && (
                <div className='flex gap-2'>
                  {hasStripe && (
                    <Button
                      theme='light'
                      className='flex-1'
                      icon={<SiStripe size={14} color='#635BFF' />}
                      onClick={() => {
                        void onPayStripe();
                      }}
                      loading={paying}
                      disabled={purchaseLimitReached}
                    >
                      Stripe
                    </Button>
                  )}
                  {hasCreem && (
                    <Button
                      theme='light'
                      className='flex-1'
                      icon={<IconCreditCard />}
                      onClick={() => {
                        void onPayCreem();
                      }}
                      loading={paying}
                      disabled={purchaseLimitReached}
                    >
                      Creem
                    </Button>
                  )}
                </div>
              )}

              {hasOfficialAlipay && (
                <div className='space-y-2'>
                  <Button
                    theme='light'
                    className='w-full'
                    onClick={() => {
                      void onPayOfficialAlipay();
                    }}
                    loading={paying}
                    disabled={purchaseLimitReached || paying}
                  >
                    {t('Official Alipay')} · CNY {officialCny}
                  </Button>
                  <Text type='tertiary' size='small'>
                    {t(
                      'Payment pending. Balance and subscriptions update only after server confirmation.',
                    )}
                  </Text>
                  <Text type='tertiary' size='small'>
                    {t(
                      'A pending purchase reserves this plan. Another purchase of the same plan is rejected until the pending order is completed or closed.',
                    )}
                  </Text>
                </div>
              )}
              {/* 易支付 */}
              {hasEpay && (
                <div className='flex gap-2'>
                  <Select
                    value={selectedEpayMethod}
                    onChange={(value) => {
                      if (typeof value === 'string')
                        setSelectedEpayMethod(value);
                    }}
                    style={{ flex: 1 }}
                    size='default'
                    placeholder={t('选择支付方式')}
                    optionList={epayMethods.map((m) => ({
                      value: m.type,
                      label: m.name || m.type,
                    }))}
                    disabled={purchaseLimitReached}
                  />
                  <Button
                    theme='solid'
                    type='primary'
                    onClick={() => {
                      void onPayEpay();
                    }}
                    loading={paying}
                    disabled={!selectedEpayMethod || purchaseLimitReached}
                  >
                    {t('支付')}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Banner
              type='info'
              description={t('管理员未开启在线支付功能，请联系管理员配置。')}
              className='!rounded-xl'
              closeIcon={null}
            />
          )}
        </div>
      ) : null}
    </Modal>
  );
};

export default SubscriptionPurchaseModal;
