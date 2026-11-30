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
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { requestOfficialAlipayPayment } from '../api'
import { PAYMENT_TYPES } from '../constants'
import { requestPaymentAmount, usePayment } from './use-payment'

afterEach(() => vi.restoreAllMocks())

describe('payment quote concurrency', () => {
  test('ignores an older official quote after a newer amount is ready for confirmation', async () => {
    let resolveOlder!: (value: {
      data: { message: string; data: number }
    }) => void
    vi.spyOn(api, 'post').mockImplementation(async (_url, request) => {
      if (
        typeof request === 'object' &&
        request !== null &&
        'amount' in request &&
        request.amount === 20
      ) {
        return new Promise((resolve) => {
          resolveOlder = resolve
        })
      }
      return { data: { message: 'success', data: 219 } }
    })
    const hook = renderHook(() => usePayment())
    let older!: Promise<number>
    act(() => {
      older = hook.result.current.calculatePaymentAmount(
        20,
        PAYMENT_TYPES.ALIPAY_OFFICIAL
      )
    })
    await act(async () => {
      await hook.result.current.calculatePaymentAmount(
        30,
        PAYMENT_TYPES.ALIPAY_OFFICIAL
      )
    })
    expect(hook.result.current.amount).toBe(219)
    await act(async () => {
      resolveOlder({ data: { message: 'success', data: 146 } })
      expect(await older).toBe(0)
    })
    expect(hook.result.current.amount).toBe(219)
    expect(
      hook.result.current.isPaymentQuoteCurrent(
        30,
        PAYMENT_TYPES.ALIPAY_OFFICIAL
      )
    ).toBe(true)
    expect(
      hook.result.current.isPaymentQuoteCurrent(
        20,
        PAYMENT_TYPES.ALIPAY_OFFICIAL
      )
    ).toBe(false)
  })

  test('does not clear loading or publish an official quote after switching providers', async () => {
    let finishOfficial!: (value: {
      data: { message: string; data: number }
    }) => void
    let finishStripe!: (value: {
      data: { message: string; data: number }
    }) => void
    vi.spyOn(api, 'post').mockImplementation(
      async (url) =>
        new Promise((resolve) => {
          if (url === '/api/user/alipay/amount') finishOfficial = resolve
          else finishStripe = resolve
        })
    )
    const hook = renderHook(() => usePayment())
    let official!: Promise<number>
    let stripe!: Promise<number>
    act(() => {
      official = hook.result.current.calculatePaymentAmount(
        20,
        PAYMENT_TYPES.ALIPAY_OFFICIAL
      )
    })
    act(() => {
      stripe = hook.result.current.calculatePaymentAmount(
        20,
        PAYMENT_TYPES.STRIPE
      )
    })
    await act(async () => {
      finishOfficial({ data: { message: 'success', data: 146 } })
      await official
    })
    expect(hook.result.current.calculating).toBe(true)
    expect(hook.result.current.amount).toBe(0)
    expect(
      hook.result.current.isPaymentQuoteCurrent(
        20,
        PAYMENT_TYPES.ALIPAY_OFFICIAL
      )
    ).toBe(false)
    await act(async () => {
      finishStripe({ data: { message: 'success', data: 20 } })
      await stripe
    })
    expect(hook.result.current.calculating).toBe(false)
    expect(hook.result.current.amount).toBe(20)
  })
})

describe('payment amount routing', () => {
  test('quotes official Alipay through its dedicated endpoint and accepts numeric CNY', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { message: 'success', data: 73 } })
    expect(await requestPaymentAmount(10, PAYMENT_TYPES.ALIPAY_OFFICIAL)).toBe(
      73
    )
    expect(post).toHaveBeenCalledWith('/api/user/alipay/amount', { amount: 10 })
  })

  test('rejects the old payment error shape instead of treating its data as a price', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { message: 'error', data: 'Merchant is not configured' },
    })
    await expect(
      requestPaymentAmount(10, PAYMENT_TYPES.ALIPAY_OFFICIAL)
    ).rejects.toThrow('Merchant is not configured')
  })

  test('sends the chosen Next return variant only to the official create endpoint', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: { message: 'error', data: 'disabled' } })
    await requestOfficialAlipayPayment({ amount: 10 })
    expect(post).toHaveBeenCalledWith('/api/user/alipay/pay', {
      amount: 10,
      ui_variant: 'next',
    })
  })
  test('uses the dedicated Waffo amount calculator', async () => {
    const calls: string[] = []
    const amount = await requestPaymentAmount(120, PAYMENT_TYPES.WAFFO, {
      regular: async () => {
        calls.push('regular')
        return { success: true, data: '1' }
      },
      stripe: async () => {
        calls.push('stripe')
        return { success: true, data: '2' }
      },
      waffo: async (request) => {
        calls.push(`waffo:${request.amount}`)
        return { success: true, data: '18.75' }
      },
      waffoPancake: async () => {
        calls.push('pancake')
        return { success: true, data: '4' }
      },
    })

    expect(amount).toBe(18.75)
    expect(calls).toEqual(['waffo:120'])
  })
})
