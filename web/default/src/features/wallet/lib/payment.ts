/*
Copyright (C) 2023-2026 QuantumNous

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
import i18next from 'i18next'

import { getServerMessage } from '@/lib/server-error-message'

import {
  PAYMENT_TYPES,
  DEFAULT_PRESET_MULTIPLIERS,
  DEFAULT_PAYMENT_TYPE,
  DEFAULT_MIN_TOPUP,
} from '../constants'
import type { PaymentMethod, PresetAmount, TopupInfo } from '../types'

// ============================================================================
// Payment Processing Functions
// ============================================================================

/**
 * Payment endpoints answer errors as {"message": "error", "data": text}. When
 * the response also carries a message_key, this is its translation; callers
 * fall back to the text they already read.
 */
export function getPaymentErrorTranslation(
  response: unknown
): string | undefined {
  if (!response || typeof response !== 'object') return undefined
  const body = response as Record<string, unknown>
  if (typeof body.message_key !== 'string' || !body.message_key) {
    return undefined
  }
  return getServerMessage(body)
}

export function getPaymentErrorMessage(
  response: unknown,
  fallback: string
): string {
  if (response && typeof response === 'object' && 'response' in response) {
    const source = response.response as { data?: unknown } | undefined
    if (source?.data) return getPaymentErrorMessage(source.data, fallback)
  }
  const translated = getPaymentErrorTranslation(response)
  if (translated) return translated
  if (response && typeof response === 'object') {
    const body = response as Record<string, unknown>
    if (typeof body.data === 'string' && body.data.trim()) {
      return i18next.t(body.data)
    }
    if (
      typeof body.message === 'string' &&
      body.message !== 'error' &&
      body.message !== 'success'
    ) {
      return i18next.t(body.message)
    }
  }
  return fallback
}

export function isOfficialAlipayPayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.ALIPAY_OFFICIAL
}

export function isOfficialAlipayReady(topupInfo: TopupInfo | null): boolean {
  const rate = Number(topupInfo?.alipay_official_exchange_rate)
  return (
    topupInfo?.enable_alipay_official_topup === true &&
    topupInfo.payment_compliance_confirmed !== false &&
    Number.isFinite(rate) &&
    rate > 0 &&
    topupInfo.pay_methods?.some((method) =>
      isOfficialAlipayPayment(method.type)
    ) === true
  )
}

export function getEpayMethods(
  payMethods: PaymentMethod[] = []
): PaymentMethod[] {
  return payMethods.filter(
    (method) =>
      method?.type &&
      !['stripe', 'creem', PAYMENT_TYPES.ALIPAY_OFFICIAL].includes(method.type)
  )
}

/** Official checkout must never submit signed fields to a configurable gateway. */
export function isOfficialAlipayGateway(url: unknown): url is string {
  return (
    url === 'https://openapi.alipay.com/gateway.do' ||
    url === 'https://openapi-sandbox.dl.alipaydev.com/gateway.do'
  )
}

export function isOfficialAlipayRedirect(response: unknown): response is {
  message: 'success'
  url: string
  data: Record<string, string>
} {
  if (!response || typeof response !== 'object') return false
  const body = response as Record<string, unknown>
  return (
    body.message === 'success' &&
    isOfficialAlipayGateway(body.url) &&
    !!body.data &&
    typeof body.data === 'object' &&
    !Array.isArray(body.data) &&
    Object.keys(body.data).length > 0 &&
    Object.values(body.data).every((value) => typeof value === 'string')
  )
}

/** Display estimate only; the server creates and settles the authoritative amount. */
export function getOfficialAlipayCnyAmount(
  usd: number,
  rate: string | undefined
): string | null {
  const exchangeRate = Number(rate)
  const amount = usd * exchangeRate
  if (
    !Number.isFinite(usd) ||
    usd <= 0 ||
    !Number.isFinite(exchangeRate) ||
    exchangeRate <= 0 ||
    !Number.isFinite(amount)
  ) {
    return null
  }
  const rounded = Math.round(Number((amount * 100).toPrecision(15))) / 100
  return Number.isFinite(rounded) ? rounded.toFixed(2) : null
}

/**
 * Check if browser is Safari
 */
function isSafariBrowser(): boolean {
  return (
    navigator.userAgent.includes('Safari') &&
    !navigator.userAgent.includes('Chrome')
  )
}

/**
 * Submit payment form (for non-Stripe payments)
 */
export function submitPaymentForm(
  url: string,
  params: Record<string, unknown>
): void {
  const form = document.createElement('form')
  form.action = url
  form.method = 'POST'

  // Don't open in new tab for Safari
  if (!isSafariBrowser()) {
    form.target = '_blank'
  }

  // Add form parameters
  Object.entries(params).forEach(([key, value]) => {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = key
    input.value = String(value)
    form.appendChild(input)
  })

  document.body.appendChild(form)
  form.submit()
  document.body.removeChild(form)
}

/**
 * Check if payment method is Stripe
 */
export function isStripePayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.STRIPE
}

/**
 * Check if payment method is Waffo
 */
export function isWaffoPayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.WAFFO
}

/**
 * Check if payment method is Waffo Pancake
 *
 * Pancake is a metered-style payment that goes through a dedicated checkout
 * URL flow rather than the generic epay form submission, so it must be
 * special-cased in payment dispatch logic.
 */
export function isWaffoPancakePayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.WAFFO_PANCAKE
}

export interface PaymentProcessors {
  regular: (topupAmount: number, paymentType: string) => Promise<boolean>
  waffo: (topupAmount: number, payMethodIndex: number) => Promise<boolean>
  waffoPancake: (topupAmount: number) => Promise<boolean>
}

export async function dispatchSelectedPayment(
  paymentMethod: PaymentMethod,
  topupAmount: number,
  waffoMethodIndex: number | null,
  processors: PaymentProcessors
): Promise<boolean> {
  if (isWaffoPayment(paymentMethod.type)) {
    if (waffoMethodIndex === null) {
      return false
    }
    return processors.waffo(topupAmount, waffoMethodIndex)
  }

  if (isWaffoPancakePayment(paymentMethod.type)) {
    return processors.waffoPancake(topupAmount)
  }

  return processors.regular(topupAmount, paymentMethod.type)
}

/**
 * Get default payment type from topup info
 */
export function getDefaultPaymentType(topupInfo: TopupInfo | null): string {
  if (!topupInfo) {
    return DEFAULT_PAYMENT_TYPE
  }

  // Return first available payment method or default
  if (topupInfo.pay_methods?.length > 0) {
    const method = topupInfo.pay_methods.find(
      (item) =>
        !isOfficialAlipayPayment(item.type) || isOfficialAlipayReady(topupInfo)
    )
    if (method) return method.type
  }

  if (topupInfo.enable_stripe_topup) {
    return PAYMENT_TYPES.STRIPE
  }

  if (topupInfo.enable_waffo_topup) {
    return PAYMENT_TYPES.WAFFO
  }

  if (topupInfo.enable_waffo_pancake_topup) {
    return PAYMENT_TYPES.WAFFO_PANCAKE
  }

  return DEFAULT_PAYMENT_TYPE
}

/**
 * Get minimum topup amount from topup info
 */
export function getMinTopupAmount(topupInfo: TopupInfo | null): number {
  if (!topupInfo) {
    return DEFAULT_MIN_TOPUP
  }

  const minimums: number[] = []
  if (topupInfo.enable_online_topup || isOfficialAlipayReady(topupInfo)) {
    minimums.push(Number(topupInfo.min_topup))
  }
  if (topupInfo.enable_stripe_topup) {
    minimums.push(Number(topupInfo.stripe_min_topup))
  }
  if (topupInfo.enable_waffo_topup) {
    minimums.push(Number(topupInfo.waffo_min_topup ?? DEFAULT_MIN_TOPUP))
  }
  if (topupInfo.enable_waffo_pancake_topup) {
    minimums.push(
      Number(topupInfo.waffo_pancake_min_topup ?? DEFAULT_MIN_TOPUP)
    )
  }
  const validMinimums = minimums.filter(
    (value) => Number.isFinite(value) && value > 0
  )
  return validMinimums.length > 0
    ? Math.min(...validMinimums)
    : DEFAULT_MIN_TOPUP
}

/**
 * Generate preset amounts based on minimum topup
 */
export function generatePresetAmounts(minAmount: number): PresetAmount[] {
  return DEFAULT_PRESET_MULTIPLIERS.map((multiplier) => ({
    value: minAmount * multiplier,
  }))
}

/**
 * Merge custom preset amounts with discounts
 */
export function mergePresetAmounts(
  amountOptions: number[],
  discounts: Record<number, number>
): PresetAmount[] {
  if (!amountOptions || amountOptions.length === 0) {
    return []
  }

  return amountOptions.map((amount) => ({
    value: amount,
    discount: discounts[amount] || 1.0,
  }))
}
