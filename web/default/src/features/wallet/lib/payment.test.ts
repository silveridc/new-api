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
import { describe, expect, test } from 'vitest'

import { PAYMENT_TYPES } from '../constants'
import {
  dispatchSelectedPayment,
  getEpayMethods,
  getMinTopupAmount,
  getOfficialAlipayCnyAmount,
  isOfficialAlipayReady,
  isOfficialAlipayRedirect,
  isStripePayment,
  isWaffoPayment,
  isWaffoPancakePayment,
} from './payment'

describe('official Alipay isolation', () => {
  test('uses the lowest enabled numeric provider minimum, not official Alipay for Stripe or Pancake', () => {
    const info = {
      enable_online_topup: false,
      enable_alipay_official_topup: true,
      alipay_official_exchange_rate: '7.3',
      pay_methods: [
        { name: 'Official Alipay', type: 'alipay_official', min_topup: 100 },
      ],
      min_topup: 100,
      enable_stripe_topup: true,
      stripe_min_topup: 1,
      amount_options: [],
      discount: {},
      enable_creem_topup: true,
    }
    expect(getMinTopupAmount(info)).toBe(1)
    expect(
      getMinTopupAmount({
        ...info,
        enable_stripe_topup: false,
        enable_waffo_pancake_topup: true,
        waffo_pancake_min_topup: 5,
      })
    ).toBe(5)
    expect(getMinTopupAmount({ ...info, enable_stripe_topup: false })).toBe(100)
  })
  test('keeps existing Epay Alipay and other methods but never falls back to Epay for official Alipay', () => {
    const methods = [
      'alipay',
      'wxpay',
      'stripe',
      'creem',
      'alipay_official',
      'custom',
    ].map((type) => ({ name: type, type }))
    expect(getEpayMethods(methods).map((method) => method.type)).toEqual([
      'alipay',
      'wxpay',
      'custom',
    ])
  })

  test('accepts only official fixed gateways with string POST fields and success status', () => {
    const body = {
      message: 'success',
      url: 'https://openapi.alipay.com/gateway.do',
      data: { sign: 'signature' },
    }
    expect(isOfficialAlipayRedirect(body)).toBe(true)
    expect(
      isOfficialAlipayRedirect({
        ...body,
        url: 'https://openapi-sandbox.dl.alipaydev.com/gateway.do',
      })
    ).toBe(true)
    expect(isOfficialAlipayRedirect({ ...body, message: 'error' })).toBe(false)
    expect(isOfficialAlipayRedirect({ ...body, data: 'disabled' })).toBe(false)
    expect(
      isOfficialAlipayRedirect({
        ...body,
        url: 'https://openapi.alipay.com.evil.test/gateway.do',
      })
    ).toBe(false)
    expect(
      isOfficialAlipayRedirect({ ...body, url: 'javascript:alert(1)' })
    ).toBe(false)
  })

  test('shows rounded CNY for USD subscriptions only when a valid dedicated rate is available', () => {
    expect(getOfficialAlipayCnyAmount(10, '7.3')).toBe('73.00')
    expect(getOfficialAlipayCnyAmount(1.15, '7.3')).toBe('8.40')
    expect(getOfficialAlipayCnyAmount(10, undefined)).toBeNull()
    expect(getOfficialAlipayCnyAmount(10, '0')).toBeNull()
    expect(isOfficialAlipayReady(null)).toBe(false)
  })
})

describe('payment type classification', () => {
  test('keeps Waffo and Waffo Pancake on their dedicated flows', () => {
    expect(isWaffoPayment(PAYMENT_TYPES.WAFFO)).toBe(true)
    expect(isWaffoPayment(PAYMENT_TYPES.WAFFO_PANCAKE)).toBe(false)
    expect(isWaffoPancakePayment(PAYMENT_TYPES.WAFFO_PANCAKE)).toBe(true)
    expect(isWaffoPancakePayment(PAYMENT_TYPES.WAFFO)).toBe(false)
    expect(isStripePayment(PAYMENT_TYPES.STRIPE)).toBe(true)
  })
})

describe('payment dispatch', () => {
  test('keeps the selected Waffo method index through confirmation', async () => {
    const calls: string[] = []
    const success = await dispatchSelectedPayment(
      { name: 'Waffo Card', type: PAYMENT_TYPES.WAFFO },
      120,
      3,
      {
        regular: async () => {
          calls.push('regular')
          return false
        },
        waffo: async (amount, index) => {
          calls.push(`waffo:${amount}:${index}`)
          return true
        },
        waffoPancake: async () => {
          calls.push('pancake')
          return false
        },
      }
    )

    expect(success).toBe(true)
    expect(calls).toEqual(['waffo:120:3'])
  })

  test('does not create a Waffo order without a selected method index', async () => {
    let called = false
    const success = await dispatchSelectedPayment(
      { name: 'Waffo Card', type: PAYMENT_TYPES.WAFFO },
      120,
      null,
      {
        regular: async () => false,
        waffo: async () => {
          called = true
          return true
        },
        waffoPancake: async () => false,
      }
    )

    expect(success).toBe(false)
    expect(called).toBe(false)
  })
})
