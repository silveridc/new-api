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

import React, { useEffect, useState, useContext, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  API,
  showError,
  showInfo,
  showSuccess,
  renderQuota,
  renderQuotaWithAmount,
  copy,
  getQuotaPerUnit,
  getServerMessage,
} from '../../helpers';
import { Modal } from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';
import { UserContext } from '../../context/User';
import { StatusContext } from '../../context/Status';

import {
  isOfficialAlipayReady,
  isOfficialAlipayRedirect,
  getPaymentErrorMessage,
  getMinTopupAmount,
  submitPaymentForm,
} from '../../helpers/payment';
import RechargeCard from './RechargeCard';
import InvitationCard from './InvitationCard';
import TransferModal from './modals/TransferModal';
import PaymentConfirmModal from './modals/PaymentConfirmModal';
import TopupHistoryModal from './modals/TopupHistoryModal';

import type {
  CreemProduct,
  WaffoPayMethod,
  WalletPayMethod,
  SubscriptionPlanRow,
  UserSubscriptionRow,
  BillingPreference,
  PresetAmount,
  TopupSettings,
  ConfirmedQuote,
} from '../../types/users-payments';
import {
  readPaymentResponse,
  readCheckoutLink,
  readWalletUser,
  readTopupSettings,
  readDomainList,
  isCreemProduct,
  isSubscriptionPlanRow,
  isUserSubscriptionRow,
  isBillingPreference,
} from '../../types/users-payments';
import { readDomainResponse, isDomainRecord } from '../../types/models-tokens';

// Reject non-navigable schemes (e.g. javascript:, data:) and relative URLs.
// Only http / https are allowed for backend-provided redirect targets.
// Mirrors isSafeHttpCheckoutUrl in the default frontend's
// features/wallet/hooks/use-waffo-pancake-payment.ts.
function isSafeHttpCheckoutUrl(value: string | undefined) {
  const trimmed = (value || '').trim();
  if (!trimmed) {
    return false;
  }
  try {
    const u = new URL(trimmed);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const TopUp = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [userState, userDispatch] = useContext(UserContext);
  const [statusState] = useContext(StatusContext);

  const [redemptionCode, setRedemptionCode] = useState('');
  const [amount, setAmount] = useState(0.0);
  const [minTopUp, setMinTopUp] = useState(statusState?.status?.min_topup || 1);
  const [topUpCount, setTopUpCount] = useState(
    statusState?.status?.min_topup || 1,
  );
  const [topUpLink, setTopUpLink] = useState('');
  const [enableOnlineTopUp, setEnableOnlineTopUp] = useState(
    statusState?.status?.enable_online_topup || false,
  );
  const [enableOfficialAlipay, setEnableOfficialAlipay] = useState(false);
  const [officialAlipayExchangeRate, setOfficialAlipayExchangeRate] =
    useState('');
  const [priceRatio, setPriceRatio] = useState(statusState?.status?.price || 1);

  const [enableStripeTopUp, setEnableStripeTopUp] = useState(
    statusState?.status?.enable_stripe_topup || false,
  );
  const [statusLoading, setStatusLoading] = useState(true);

  // Creem 相关状态
  const [creemProducts, setCreemProducts] = useState<CreemProduct[]>([]);
  const [enableCreemTopUp, setEnableCreemTopUp] = useState(false);
  const [creemOpen, setCreemOpen] = useState(false);
  const [selectedCreemProduct, setSelectedCreemProduct] =
    useState<CreemProduct | null>(null);

  // Waffo 相关状态
  const [enableWaffoTopUp, setEnableWaffoTopUp] = useState(false);
  const [waffoPayMethods, setWaffoPayMethods] = useState<WaffoPayMethod[]>([]);
  const [waffoMinTopUp, setWaffoMinTopUp] = useState(1);
  const [enableWaffoPancakeTopUp, setEnableWaffoPancakeTopUp] = useState(false);
  const [waffoPancakeMinTopUp, setWaffoPancakeMinTopUp] = useState(1);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [open, setOpen] = useState(false);
  const [payWay, setPayWay] = useState('');
  const [amountLoading, setAmountLoading] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [payMethods, setPayMethods] = useState<WalletPayMethod[]>([]);

  const affFetchedRef = useRef(false);
  const quoteRequestId = useRef(0);
  const paymentSelectionId = useRef(0);
  const confirmedQuote = useRef<ConfirmedQuote | null>(null);
  useEffect(
    () => () => {
      quoteRequestId.current++;
      paymentSelectionId.current++;
      confirmedQuote.current = null;
    },
    [],
  );
  const updateTopUpCount = (value: number) => {
    quoteRequestId.current++;
    paymentSelectionId.current++;
    confirmedQuote.current = null;
    setAmount(0);
    setAmountLoading(false);
    setPaymentLoading(false);
    setOpen(false);
    setTopUpCount(value);
  };

  // 邀请相关状态
  const [affLink, setAffLink] = useState('');
  const [openTransfer, setOpenTransfer] = useState(false);
  const [transferAmount, setTransferAmount] = useState(0);

  // 账单Modal状态
  const [openHistory, setOpenHistory] = useState(false);

  // 订阅相关
  const [subscriptionPlans, setSubscriptionPlans] = useState<
    SubscriptionPlanRow[]
  >([]);
  const [subscriptionLoading, setSubscriptionLoading] = useState(true);
  const [billingPreference, setBillingPreference] =
    useState<BillingPreference>('subscription_first');
  const [activeSubscriptions, setActiveSubscriptions] = useState<
    UserSubscriptionRow[]
  >([]);
  const [allSubscriptions, setAllSubscriptions] = useState<
    UserSubscriptionRow[]
  >([]);

  // 预设充值额度选项
  const [presetAmounts, setPresetAmounts] = useState<PresetAmount[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null);

  // 充值配置信息
  const [topupInfo, setTopupInfo] = useState<TopupSettings>({
    amount_options: [],
    discount: {},
    enable_redemption: true,
    payment_compliance_confirmed: true,
  });

  const confirmPayMethods = [
    ...payMethods,
    ...waffoPayMethods.map((method, index) => ({
      ...method,
      type: `waffo:${index}`,
      min_topup: waffoMinTopUp,
      color: method.color || 'rgba(var(--semi-primary-5), 1)',
    })),
  ];

  const getPayMethodConfig = (payment: string) =>
    confirmPayMethods.find((method) => method.type === payment);

  const getPaymentMinTopUp = (payment: string) => {
    const configuredMinTopUp = Number(getPayMethodConfig(payment)?.min_topup);
    return Math.max(
      minTopUp,
      Number.isFinite(configuredMinTopUp) && configuredMinTopUp > 0
        ? configuredMinTopUp
        : minTopUp,
    );
  };

  const requestAmountByPayment = async (payment: string, value?: number) => {
    if (payment === 'alipay_official') return getAmount(value, true);
    if (payment === 'stripe') {
      return getStripeAmount(value);
    }
    if (payment === 'waffo_pancake') {
      return getWaffoPancakeAmount(value);
    }
    if (typeof payment === 'string' && payment.startsWith('waffo:')) {
      return getWaffoAmount(value);
    }
    return getAmount(value, false);
  };

  const topUp = async () => {
    if (redemptionCode === '') {
      showInfo(t('请输入兑换码！'));
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await API.post('/api/user/topup', {
        key: redemptionCode,
      });
      const { success, message, data } = readDomainResponse(res.data);
      if (success) {
        showSuccess(t('兑换成功！'));
        Modal.success({
          title: t('兑换成功！'),
          content:
            t('成功兑换额度：') +
            renderQuota(typeof data === 'number' ? data : 0),
          centered: true,
        });
        if (userState.user) {
          const updatedUser = {
            ...userState.user,
            quota:
              (readWalletUser(userState.user)?.quota || 0) +
              (typeof data === 'number' ? data : 0),
          };
          userDispatch({ type: 'login', payload: updatedUser });
        }
        setRedemptionCode('');
      } else {
        // 支付/兑换接口的错误响应带 message_key，优先显示翻译后的中文
        showError(getServerMessage(res.data) || message);
      }
    } catch (_err) {
      showError(t('请求失败'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const openTopUpLink = () => {
    if (!topUpLink) {
      showError(t('超级管理员未设置充值链接！'));
      return;
    }
    window.open(topUpLink, '_blank');
  };

  const preTopUp = async (payment: string) => {
    if (payment === 'alipay_official') {
      if (!enableOfficialAlipay) {
        showError(
          t(
            'Official Alipay is unavailable. Please contact your administrator.',
          ),
        );
        return;
      }
    } else if (payment === 'stripe') {
      if (!enableStripeTopUp) {
        showError(t('管理员未开启Stripe充值！'));
        return;
      }
    } else if (payment === 'waffo_pancake') {
      if (!enableWaffoPancakeTopUp) {
        showError(t('管理员未开启 Waffo Pancake 充值！'));
        return;
      }
    } else if (payment.startsWith('waffo:')) {
      if (!enableWaffoTopUp) {
        showError(t('管理员未开启 Waffo 充值！'));
        return;
      }
    } else {
      if (!enableOnlineTopUp) {
        showError(t('管理员未开启在线充值！'));
        return;
      }
    }

    const selectionId = ++paymentSelectionId.current;
    setOpen(false);
    setPayWay(payment);
    setPaymentLoading(true);
    try {
      const selectedMinTopUp = getPaymentMinTopUp(payment);
      const quote = await requestAmountByPayment(payment);
      if (!(quote > 0) || selectionId !== paymentSelectionId.current) return;

      if (topUpCount < selectedMinTopUp) {
        showError(t('充值数量不能小于') + selectedMinTopUp);
        return;
      }
      confirmedQuote.current = {
        topUpCount: Number(topUpCount),
        payment,
        selectionId,
      };
      setOpen(true);
    } catch (_error) {
      if (selectionId === paymentSelectionId.current)
        showError(t('获取金额失败'));
    } finally {
      if (selectionId === paymentSelectionId.current) setPaymentLoading(false);
    }
  };

  const onlineTopUp = async () => {
    const quote = confirmedQuote.current;
    if (
      !quote ||
      quote.selectionId !== paymentSelectionId.current ||
      quote.topUpCount !== Number(topUpCount) ||
      quote.payment !== payWay ||
      amountLoading ||
      !(amount > 0)
    )
      return;
    if (
      payWay === 'alipay_official' &&
      (!enableOfficialAlipay ||
        !(amount > 0) ||
        amountLoading ||
        topUpCount < getPaymentMinTopUp(payWay))
    ) {
      showError(
        t('Official Alipay is unavailable. Please contact your administrator.'),
      );
      return;
    }
    if (payWay === 'waffo_pancake') {
      setConfirmLoading(true);
      try {
        await waffoPancakeTopUp();
      } finally {
        setOpen(false);
        setConfirmLoading(false);
      }
      return;
    }

    if (payWay.startsWith('waffo:')) {
      const payMethodIndex = Number(payWay.split(':')[1]);
      setConfirmLoading(true);
      try {
        await waffoTopUp(Number.isFinite(payMethodIndex) ? payMethodIndex : 0);
      } finally {
        setOpen(false);
        setConfirmLoading(false);
      }
      return;
    }

    if (payWay === 'stripe') {
      // Stripe 支付处理
      if (amount === 0) {
        await getStripeAmount();
      }
    } else {
      // 普通支付处理
      if (amount === 0) {
        await getAmount();
      }
    }

    if (topUpCount < getPaymentMinTopUp(payWay)) {
      showError(t('充值数量不能小于') + getPaymentMinTopUp(payWay));
      return;
    }
    setConfirmLoading(true);
    try {
      let res;
      if (payWay === 'alipay_official') {
        res = await API.post('/api/user/alipay/pay', {
          amount: parseInt(String(topUpCount)),
          ui_variant: 'classic',
        });
        if (!isOfficialAlipayRedirect(res.data)) {
          showError(getPaymentErrorMessage(res.data, t('支付请求失败')));
          return;
        }
        submitPaymentForm({ url: res.data.url, params: res.data.data });
        showInfo(
          t(
            'Payment pending. Balance and subscriptions update only after server confirmation.',
          ),
        );
        return;
      } else if (payWay === 'stripe') {
        // Stripe 支付请求
        res = await API.post('/api/user/stripe/pay', {
          amount: parseInt(String(topUpCount)),
          payment_method: 'stripe',
        });
      } else {
        // 普通支付请求
        res = await API.post('/api/user/pay', {
          amount: parseInt(String(topUpCount)),
          payment_method: payWay,
        });
      }

      if (res !== undefined) {
        const { message, data, url } = readPaymentResponse(res.data);
        if (message === 'success') {
          if (payWay === 'stripe') {
            // Stripe 支付回调处理
            window.open(readCheckoutLink(data, 'pay_link'), '_blank');
          } else {
            // 普通支付表单提交
            if (url && isDomainRecord(data))
              submitPaymentForm({ url, params: data });
          }
        } else {
          // 错误响应带 message_key 时优先显示翻译后的中文
          const errorMsg =
            getServerMessage(res.data) ||
            (typeof data === 'string' ? data : message) ||
            t('支付失败');
          showError(errorMsg);
        }
      } else {
        showError(res);
      }
    } catch (_err) {
      showError(t('支付请求失败'));
    } finally {
      setOpen(false);
      setConfirmLoading(false);
    }
  };

  const creemPreTopUp = (product: CreemProduct) => {
    if (!enableCreemTopUp) {
      showError(t('管理员未开启 Creem 充值！'));
      return;
    }
    setSelectedCreemProduct(product);
    setCreemOpen(true);
  };

  const onlineCreemTopUp = async () => {
    if (!selectedCreemProduct) {
      showError(t('请选择产品'));
      return;
    }
    // Validate product has required fields
    if (!selectedCreemProduct.productId) {
      showError(t('产品配置错误，请联系管理员'));
      return;
    }
    setConfirmLoading(true);
    try {
      const res = await API.post('/api/user/creem/pay', {
        product_id: selectedCreemProduct.productId,
        payment_method: 'creem',
      });
      if (res !== undefined) {
        const { message, data, url: _url } = readPaymentResponse(res.data);
        if (message === 'success') {
          processCreemCallback(data);
        } else {
          const errorMsg =
            getServerMessage(res.data) ||
            (typeof data === 'string' ? data : message) ||
            t('支付失败');
          showError(errorMsg);
        }
      } else {
        showError(res);
      }
    } catch (_err) {
      showError(t('支付请求失败'));
    } finally {
      setCreemOpen(false);
      setConfirmLoading(false);
    }
  };

  const waffoTopUp = async (payMethodIndex: number) => {
    try {
      if (topUpCount < waffoMinTopUp) {
        showError(t('充值数量不能小于') + waffoMinTopUp);
        return;
      }
      setPaymentLoading(true);
      const requestBody: { amount: number; pay_method_index?: number } = {
        amount: parseInt(String(topUpCount)),
      };
      if (payMethodIndex != null) {
        requestBody.pay_method_index = payMethodIndex;
      }
      const res = await API.post('/api/user/waffo/pay', requestBody);
      if (res !== undefined) {
        const { message, data, url: _url } = readPaymentResponse(res.data);
        if (message === 'success' && readCheckoutLink(data, 'payment_url')) {
          window.open(readCheckoutLink(data, 'payment_url'), '_blank');
        } else {
          showError(data || t('支付请求失败'));
        }
      } else {
        showError(res);
      }
    } catch (_e) {
      showError(t('支付请求失败'));
    } finally {
      setPaymentLoading(false);
    }
  };

  const getWaffoAmount = (value?: number) =>
    requestQuoteAmount('/api/user/waffo/amount', value ?? topUpCount);

  const waffoPancakeTopUp = async () => {
    const minTopUpValue = Number(waffoPancakeMinTopUp || 1);
    if (topUpCount < minTopUpValue) {
      showError(t('充值数量不能小于') + minTopUpValue);
      return;
    }

    setPaymentLoading(true);
    try {
      const res = await API.post('/api/user/waffo-pancake/pay', {
        amount: parseInt(String(topUpCount)),
      });
      if (res !== undefined) {
        const { message, data, url: _url } = readPaymentResponse(res.data);
        if (message === 'success') {
          const checkoutUrl = readCheckoutLink(data, 'checkout_url') || '';
          if (checkoutUrl && isSafeHttpCheckoutUrl(checkoutUrl)) {
            // In-tab redirect (not window.open) — popup blocker fires after
            // the await loses user-gesture context.
            window.location.href = checkoutUrl;
          } else if (checkoutUrl) {
            showError(t('支付跳转地址不安全'));
          } else {
            showError(t('支付请求失败'));
          }
        } else {
          const errorMsg =
            typeof data === 'string' ? data : message || t('支付请求失败');
          showError(errorMsg);
        }
      } else {
        showError(res);
      }
    } catch (_e) {
      showError(t('支付请求失败'));
    } finally {
      setPaymentLoading(false);
    }
  };

  const getWaffoPancakeAmount = (value?: number) =>
    requestQuoteAmount('/api/user/waffo-pancake/amount', value ?? topUpCount);

  const processCreemCallback = (data: unknown) => {
    // 与 Stripe 保持一致的实现方式
    window.open(readCheckoutLink(data, 'checkout_url'), '_blank');
  };

  const getUserQuota = async () => {
    const res = await API.get(`/api/user/self`);
    const { success, message, data } = readDomainResponse(res.data);
    if (success && isDomainRecord(data)) {
      userDispatch({ type: 'login', payload: data });
    } else {
      showError(message);
    }
  };

  const getSubscriptionPlans = async () => {
    setSubscriptionLoading(true);
    try {
      const res = await API.get('/api/subscription/plans');
      const body = readDomainResponse(res.data);
      if (body.success) {
        setSubscriptionPlans(readDomainList(body.data, isSubscriptionPlanRow));
      }
    } catch (_e) {
      setSubscriptionPlans([]);
    } finally {
      setSubscriptionLoading(false);
    }
  };

  const getSubscriptionSelf = async () => {
    try {
      const res = await API.get('/api/subscription/self');
      const body = readDomainResponse(res.data);
      if (body.success && isDomainRecord(body.data)) {
        const data = body.data;
        setBillingPreference(
          isBillingPreference(data.billing_preference)
            ? data.billing_preference
            : 'subscription_first',
        );
        setActiveSubscriptions(
          readDomainList(data.subscriptions, isUserSubscriptionRow),
        );
        setAllSubscriptions(
          readDomainList(data.all_subscriptions, isUserSubscriptionRow),
        );
      }
    } catch (_e) {
      // ignore
    }
  };

  const updateBillingPreference = async (pref: BillingPreference) => {
    const previousPref = billingPreference;
    setBillingPreference(pref);
    try {
      const res = await API.put('/api/subscription/self/preference', {
        billing_preference: pref,
      });
      const body = readDomainResponse(res.data);
      if (body.success) {
        showSuccess(t('更新成功'));
        const normalizedPref =
          isDomainRecord(body.data) &&
          isBillingPreference(body.data.billing_preference)
            ? body.data.billing_preference
            : pref || previousPref;
        setBillingPreference(normalizedPref);
      } else {
        showError(body.message || t('更新失败'));
        setBillingPreference(previousPref);
      }
    } catch (_e) {
      showError(t('请求失败'));
      setBillingPreference(previousPref);
    }
  };

  // 获取充值配置信息
  const getTopupInfo = async () => {
    try {
      const res = await API.get('/api/user/topup/info');
      const { data: rawData, success } = readDomainResponse(res.data);
      const data = success ? readTopupSettings(rawData) : undefined;
      if (data) {
        setTopupInfo({
          amount_options: data.amount_options || [],
          discount: data.discount || {},
        });

        // 处理支付方式
        let payMethods = data.pay_methods || [];
        try {
          if (payMethods && payMethods.length > 0) {
            // 检查name和type是否为空
            payMethods = payMethods.filter((method) => {
              return (
                method.name &&
                method.type &&
                (method.type !== 'alipay_official' ||
                  isOfficialAlipayReady({ ...data, pay_methods: payMethods }))
              );
            });
            // 如果没有color，则设置默认颜色
            payMethods = payMethods.map((method) => {
              // 规范化最小充值数
              const normalizedMinTopup = Number(method.min_topup);
              method.min_topup = Number.isFinite(normalizedMinTopup)
                ? normalizedMinTopup
                : 0;

              // Stripe 的最小充值从后端字段回填
              if (
                method.type === 'stripe' &&
                (!method.min_topup || method.min_topup <= 0)
              ) {
                const stripeMin = Number(data.stripe_min_topup);
                if (Number.isFinite(stripeMin)) {
                  method.min_topup = stripeMin;
                }
              }

              if (!method.color) {
                if (method.type === 'alipay') {
                  method.color = 'rgba(var(--semi-blue-5), 1)';
                } else if (method.type === 'wxpay') {
                  method.color = 'rgba(var(--semi-green-5), 1)';
                } else if (method.type === 'stripe') {
                  method.color = 'rgba(var(--semi-purple-5), 1)';
                } else {
                  method.color = 'rgba(var(--semi-primary-5), 1)';
                }
              }
              return method;
            });
          } else {
            payMethods = [];
          }

          // 如果启用了 Stripe 支付，添加到支付方法列表
          // 这个逻辑现在由后端处理，如果 Stripe 启用，后端会在 pay_methods 中包含它

          const officialReady = isOfficialAlipayReady({
            ...data,
            pay_methods: payMethods,
          });
          setEnableOfficialAlipay(officialReady);
          setOfficialAlipayExchangeRate(
            String(data.alipay_official_exchange_rate || ''),
          );
          setPayMethods(payMethods);
          const enableStripeTopUp = data.enable_stripe_topup || false;
          const enableOnlineTopUp = data.enable_online_topup || false;
          const enableCreemTopUp = data.enable_creem_topup || false;
          const enableWaffoTopUp = data.enable_waffo_topup || false;
          const enableWaffoPancakeTopUp =
            data.enable_waffo_pancake_topup || false;
          const minTopUpValue = getMinTopupAmount({
            ...data,
            pay_methods: payMethods,
          });
          setEnableOnlineTopUp(enableOnlineTopUp);
          setEnableStripeTopUp(enableStripeTopUp);
          setEnableCreemTopUp(enableCreemTopUp);
          setEnableWaffoTopUp(enableWaffoTopUp);
          setWaffoPayMethods(data.waffo_pay_methods || []);
          setWaffoMinTopUp(Number(data.waffo_min_topup || 1));
          setEnableWaffoPancakeTopUp(enableWaffoPancakeTopUp);
          setWaffoPancakeMinTopUp(Number(data.waffo_pancake_min_topup || 1));
          setMinTopUp(minTopUpValue);
          updateTopUpCount(minTopUpValue);
          setTopUpLink(data.topup_link || '');
          setTopupInfo((prev) => ({
            ...prev,
            enable_redemption: data.enable_redemption !== false,
            payment_compliance_confirmed:
              data.payment_compliance_confirmed !== false,
            payment_compliance_terms_version:
              data.payment_compliance_terms_version || '',
          }));

          // 设置 Creem 产品
          try {
            const products: unknown = JSON.parse(data.creem_products || '[]');
            setCreemProducts(readDomainList(products, isCreemProduct));
          } catch (_e) {
            setCreemProducts([]);
          }

          // 如果没有自定义充值数量选项，根据最小充值金额生成预设充值额度选项
          if (topupInfo.amount_options.length === 0) {
            setPresetAmounts(generatePresetAmounts(minTopUpValue));
          }

          // 初始化显示实付金额
          void getAmount(minTopUpValue, officialReady && !enableOnlineTopUp);
        } catch (_e) {
          setPayMethods([]);
        }

        // 如果有自定义充值数量选项，使用它们替换默认的预设选项
        if (data.amount_options && data.amount_options.length > 0) {
          const customPresets = data.amount_options.map((amount) => ({
            value: amount,
            discount: data.discount[amount] || 1.0,
          }));
          setPresetAmounts(customPresets);
        }
      } else {
        showError(rawData || t('获取充值配置失败'));
      }
    } catch (_error) {
      showError(t('获取充值配置异常'));
    }
  };

  // 获取邀请链接
  const getAffLink = async () => {
    const res = await API.get('/api/user/aff');
    const { success, message, data } = readDomainResponse(res.data);
    if (success) {
      const code =
        typeof data === 'string' || typeof data === 'number' ? data : '';
      const link = `${window.location.origin}/register?aff=${code}`;
      setAffLink(link);
    } else {
      showError(message);
    }
  };

  // 划转邀请额度
  const transfer = async () => {
    if (transferAmount < getQuotaPerUnit()) {
      showError(t('划转金额最低为') + ' ' + renderQuota(getQuotaPerUnit()));
      return;
    }
    const res = await API.post(`/api/user/aff_transfer`, {
      quota: transferAmount,
    });
    const { success, message } = readDomainResponse(res.data);
    if (success) {
      showSuccess(message);
      setOpenTransfer(false);
      void getUserQuota().then();
    } else {
      showError(message);
    }
  };

  // 复制邀请链接
  const handleAffLinkClick = async () => {
    await copy(affLink);
    showSuccess(t('邀请链接已复制到剪切板'));
  };

  // URL 参数自动打开账单弹窗（支付回跳时触发）
  useEffect(() => {
    if (searchParams.get('pay') === 'pending') {
      showInfo(
        t(
          'Payment pending. Balance and subscriptions update only after server confirmation.',
        ),
      );
      searchParams.delete('pay');
      setSearchParams(searchParams, { replace: true });
    }
    if (searchParams.get('show_history') === 'true') {
      setOpenHistory(true);
      searchParams.delete('show_history');
      setSearchParams(searchParams, { replace: true });
    }
  }, []);

  useEffect(() => {
    // 始终获取最新用户数据，确保余额等统计信息准确
    void getUserQuota().then();
    setTransferAmount(getQuotaPerUnit());
  }, []);

  useEffect(() => {
    if (affFetchedRef.current) return;
    affFetchedRef.current = true;
    void getAffLink().then();
  }, []);

  // 在 statusState 可用时获取充值信息
  useEffect(() => {
    void getTopupInfo().then();
    void getSubscriptionPlans().then();
    void getSubscriptionSelf().then();
  }, []);

  useEffect(() => {
    if (statusState?.status) {
      // const minTopUpValue = statusState.status.min_topup || 1;
      // setMinTopUp(minTopUpValue);
      // setTopUpCount(minTopUpValue);
      setPriceRatio(statusState.status.price || 1);

      setStatusLoading(false);
    }
  }, [statusState?.status]);

  const renderAmount = () => {
    if (
      payWay === 'alipay_official' ||
      (enableOfficialAlipay && !enableOnlineTopUp && !payWay)
    )
      return `CNY ${amount.toFixed(2)}`;
    return amount + ' ' + t('元');
  };

  const requestQuoteAmount = async (endpoint: string, value: number) => {
    const requestId = ++quoteRequestId.current;
    confirmedQuote.current = null;
    setAmount(0);
    setAmountLoading(true);
    try {
      const res = await API.post(
        endpoint,
        { amount: Number(value) },
        { skipErrorHandler: true },
      );
      if (requestId !== quoteRequestId.current) return 0;
      const { message, data } = readPaymentResponse(res.data);
      if (
        message === 'success' &&
        Number.isFinite(Number(data)) &&
        Number(data) > 0
      ) {
        setAmount(Number(data));
        return Number(data);
      }
      showError(getPaymentErrorMessage(res.data, t('获取金额失败')));
    } catch (error) {
      if (requestId !== quoteRequestId.current) return 0;
      showError(getPaymentErrorMessage(error, t('获取金额失败')));
    } finally {
      if (requestId === quoteRequestId.current) setAmountLoading(false);
    }
    return 0;
  };

  const getAmount = (
    value?: number,
    official = payWay === 'alipay_official' ||
      (enableOfficialAlipay && !enableOnlineTopUp && !payWay),
  ) =>
    requestQuoteAmount(
      official ? '/api/user/alipay/amount' : '/api/user/amount',
      value ?? topUpCount,
    );

  const getStripeAmount = (value?: number) =>
    requestQuoteAmount('/api/user/stripe/amount', value ?? topUpCount);

  const handleCancel = () => {
    setOpen(false);
  };

  const handleTransferCancel = () => {
    setOpenTransfer(false);
  };

  const handleOpenHistory = () => {
    setOpenHistory(true);
  };

  const handleHistoryCancel = () => {
    setOpenHistory(false);
  };

  const handleCreemCancel = () => {
    setCreemOpen(false);
    setSelectedCreemProduct(null);
  };

  // 选择预设充值额度
  const selectPresetAmount = (preset: PresetAmount) => {
    updateTopUpCount(preset.value);
    setSelectedPreset(preset.value);

    if (
      payWay === 'alipay_official' ||
      (enableOfficialAlipay && !enableOnlineTopUp && !payWay)
    ) {
      void getAmount(preset.value, true);
      return;
    }
    // 计算实际支付金额，考虑折扣
    const discount = preset.discount || topupInfo.discount[preset.value] || 1.0;
    const discountedAmount = preset.value * priceRatio * discount;
    setAmount(discountedAmount);
  };

  // 格式化大数字显示
  const formatLargeNumber = (num: number) => {
    return num.toString();
  };

  // 根据最小充值金额生成预设充值额度选项
  const generatePresetAmounts = (minAmount: number) => {
    const multipliers = [1, 5, 10, 30, 50, 100, 300, 500];
    return multipliers.map((multiplier) => ({
      value: minAmount * multiplier,
    }));
  };

  return (
    <div className='w-full max-w-7xl mx-auto relative min-h-screen lg:min-h-0 mt-[60px] px-2'>
      {/* 划转模态框 */}
      <TransferModal
        t={t}
        openTransfer={openTransfer}
        transfer={transfer}
        handleTransferCancel={handleTransferCancel}
        userState={{ user: readWalletUser(userState.user) }}
        renderQuota={renderQuota}
        getQuotaPerUnit={getQuotaPerUnit}
        transferAmount={transferAmount}
        setTransferAmount={setTransferAmount}
      />

      {/* 充值确认模态框 */}
      <PaymentConfirmModal
        t={t}
        open={open}
        onlineTopUp={onlineTopUp}
        handleCancel={handleCancel}
        confirmLoading={confirmLoading}
        topUpCount={topUpCount}
        renderQuotaWithAmount={renderQuotaWithAmount}
        amountLoading={amountLoading}
        renderAmount={renderAmount}
        payWay={payWay}
        payMethods={confirmPayMethods}
        amountNumber={amount}
        discountRate={topupInfo?.discount?.[topUpCount] || 1.0}
      />

      {/* 充值账单模态框 */}
      <TopupHistoryModal
        visible={openHistory}
        onCancel={handleHistoryCancel}
        t={t}
      />

      {/* Creem 充值确认模态框 */}
      <Modal
        title={t('确定要充值 $')}
        visible={creemOpen}
        onOk={onlineCreemTopUp}
        onCancel={handleCreemCancel}
        maskClosable={false}
        size='small'
        centered
        confirmLoading={confirmLoading}
      >
        {selectedCreemProduct && (
          <>
            <p>
              {t('产品名称')}：{selectedCreemProduct.name}
            </p>
            <p>
              {t('价格')}：{selectedCreemProduct.currency === 'EUR' ? '€' : '$'}
              {selectedCreemProduct.price}
            </p>
            <p>
              {t('充值额度')}：{selectedCreemProduct.quota}
            </p>
            <p>{t('是否确认充值？')}</p>
          </>
        )}
      </Modal>

      {/* 主布局区域 */}
      <div className='grid grid-cols-1 lg:grid-cols-2 gap-6'>
        <RechargeCard
          t={t}
          enableOnlineTopUp={enableOnlineTopUp}
          enableStripeTopUp={enableStripeTopUp}
          enableOfficialAlipay={enableOfficialAlipay}
          officialAlipayExchangeRate={officialAlipayExchangeRate}
          enableCreemTopUp={enableCreemTopUp}
          creemProducts={creemProducts}
          creemPreTopUp={creemPreTopUp}
          enableWaffoTopUp={enableWaffoTopUp}
          enableWaffoPancakeTopUp={enableWaffoPancakeTopUp}
          presetAmounts={presetAmounts}
          selectedPreset={selectedPreset}
          selectPresetAmount={selectPresetAmount}
          formatLargeNumber={formatLargeNumber}
          priceRatio={priceRatio}
          topUpCount={topUpCount}
          minTopUp={minTopUp}
          renderQuotaWithAmount={renderQuotaWithAmount}
          getAmount={getAmount}
          setTopUpCount={updateTopUpCount}
          setSelectedPreset={setSelectedPreset}
          renderAmount={renderAmount}
          amountLoading={amountLoading}
          payMethods={confirmPayMethods}
          preTopUp={preTopUp}
          paymentLoading={paymentLoading}
          payWay={payWay}
          redemptionCode={redemptionCode}
          setRedemptionCode={setRedemptionCode}
          topUp={topUp}
          isSubmitting={isSubmitting}
          topUpLink={topUpLink}
          openTopUpLink={openTopUpLink}
          userState={{ user: readWalletUser(userState.user) }}
          renderQuota={renderQuota}
          statusLoading={statusLoading}
          topupInfo={topupInfo}
          onOpenHistory={handleOpenHistory}
          subscriptionLoading={subscriptionLoading}
          subscriptionPlans={subscriptionPlans}
          billingPreference={billingPreference}
          onChangeBillingPreference={updateBillingPreference}
          activeSubscriptions={activeSubscriptions}
          allSubscriptions={allSubscriptions}
          reloadSubscriptionSelf={getSubscriptionSelf}
          enableRedemption={topupInfo.enable_redemption !== false}
        />
        <InvitationCard
          t={t}
          userState={{ user: readWalletUser(userState.user) }}
          renderQuota={renderQuota}
          setOpenTransfer={setOpenTransfer}
          affLink={affLink}
          handleAffLinkClick={handleAffLinkClick}
          complianceConfirmed={topupInfo.payment_compliance_confirmed !== false}
        />
      </div>
    </div>
  );
};

export default TopUp;
