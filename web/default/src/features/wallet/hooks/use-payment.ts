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
import { useState, useCallback, useRef, useEffect } from 'react'
import { toast } from 'sonner'

import { handleServerError } from '@/lib/handle-server-error'

import {
  calculateAmount,
  calculateOfficialAlipayAmount,
  requestOfficialAlipayPayment,
  calculateStripeAmount,
  calculateWaffoAmount,
  calculateWaffoPancakeAmount,
  requestPayment,
  requestStripePayment,
  isApiSuccess,
} from '../api'
import {
  isStripePayment,
  isOfficialAlipayPayment,
  isOfficialAlipayRedirect,
  getPaymentErrorMessage,
  isWaffoPayment,
  isWaffoPancakePayment,
  submitPaymentForm,
} from '../lib'
import type { AmountRequest, AmountResponse } from '../types'

// ============================================================================
// Payment Hook
// ============================================================================

type AmountCalculator = (request: AmountRequest) => Promise<AmountResponse>

export interface PaymentAmountCalculators {
  regular: AmountCalculator
  officialAlipay?: AmountCalculator
  stripe: AmountCalculator
  waffo: AmountCalculator
  waffoPancake: AmountCalculator
}

const defaultPaymentAmountCalculators: PaymentAmountCalculators = {
  regular: calculateAmount,
  officialAlipay: calculateOfficialAlipayAmount,
  stripe: calculateStripeAmount,
  waffo: calculateWaffoAmount,
  waffoPancake: calculateWaffoPancakeAmount,
}

export async function requestPaymentAmount(
  topupAmount: number,
  paymentType: string,
  calculators: PaymentAmountCalculators = defaultPaymentAmountCalculators
): Promise<number> {
  let calculator = calculators.regular
  if (isOfficialAlipayPayment(paymentType)) {
    calculator = calculators.officialAlipay ?? calculateOfficialAlipayAmount
  } else if (isStripePayment(paymentType)) {
    calculator = calculators.stripe
  } else if (isWaffoPayment(paymentType)) {
    calculator = calculators.waffo
  } else if (isWaffoPancakePayment(paymentType)) {
    calculator = calculators.waffoPancake
  }

  const response = await calculator({ amount: topupAmount })
  if (!isApiSuccess(response)) {
    throw new Error(
      getPaymentErrorMessage(
        response,
        i18next.t('Failed to calculate payment amount')
      )
    )
  }
  const amount = Number(response.data)
  return Number.isFinite(amount) && amount > 0 ? amount : 0
}

export function usePayment() {
  const [amount, setAmount] = useState<number>(0)
  const [calculating, setCalculating] = useState(false)
  const [processing, setProcessing] = useState(false)
  const quoteRequestId = useRef(0)
  const currentQuote = useRef<{
    topupAmount: number
    paymentType: string
    amount: number
  } | null>(null)
  useEffect(
    () => () => {
      quoteRequestId.current++
      currentQuote.current = null
    },
    []
  )
  const invalidatePaymentQuote = useCallback(() => {
    quoteRequestId.current++
    currentQuote.current = null
    setAmount(0)
    setCalculating(false)
  }, [])
  const isPaymentQuoteCurrent = useCallback(
    (topupAmount: number, paymentType: string) => {
      const quote = currentQuote.current
      return (
        quote?.topupAmount === topupAmount &&
        quote.paymentType === paymentType &&
        quote.amount > 0
      )
    },
    []
  )

  // Calculate payment amount
  const calculatePaymentAmount = useCallback(
    async (topupAmount: number, paymentType: string) => {
      const requestId = ++quoteRequestId.current
      currentQuote.current = null
      setAmount(0)
      setCalculating(true)
      try {
        const calculatedAmount = await requestPaymentAmount(
          topupAmount,
          paymentType
        )
        if (requestId !== quoteRequestId.current) return 0
        currentQuote.current = {
          topupAmount,
          paymentType,
          amount: calculatedAmount,
        }
        setAmount(calculatedAmount)
        return calculatedAmount
      } catch (error) {
        if (requestId !== quoteRequestId.current) return 0
        setAmount(0)
        handleServerError(
          error,
          i18next.t('Failed to calculate payment amount')
        )
        return 0
      } finally {
        if (requestId === quoteRequestId.current) setCalculating(false)
      }
    },
    []
  )

  // Process payment
  const processPayment = useCallback(
    async (topupAmount: number, paymentType: string) => {
      try {
        setProcessing(true)

        const isStripe = isStripePayment(paymentType)
        const amount = Math.floor(topupAmount)

        if (isOfficialAlipayPayment(paymentType)) {
          const response = await requestOfficialAlipayPayment({ amount })
          if (!isOfficialAlipayRedirect(response)) {
            handleServerError(response, undefined, {
              title: getPaymentErrorMessage(
                response,
                i18next.t('Payment request failed')
              ),
            })
            return false
          }
          submitPaymentForm(response.url, response.data)
          toast.info(
            i18next.t(
              'Payment pending. Balance and subscriptions update only after server confirmation.'
            )
          )
          return true
        }

        const response = isStripe
          ? await requestStripePayment({
              amount,
              payment_method: 'stripe',
            })
          : await requestPayment({
              amount,
              payment_method: paymentType,
            })

        if (!isApiSuccess(response)) {
          handleServerError(response, i18next.t('Payment request failed'))
          return false
        }

        // Handle Stripe payment
        if (isStripe && response.data?.pay_link) {
          window.open(response.data.pay_link as string, '_blank')
          toast.success(i18next.t('Redirecting to payment page...'))
          return true
        }

        // Handle non-Stripe payment
        if (!isStripe && response.data) {
          const url = (response as unknown as { url?: string }).url
          if (url) {
            submitPaymentForm(url, response.data)
            toast.success(i18next.t('Redirecting to payment page...'))
            return true
          }
        }

        return false
      } catch (error) {
        handleServerError(error, undefined, {
          title: getPaymentErrorMessage(
            error,
            i18next.t('Payment request failed')
          ),
        })
        return false
      } finally {
        setProcessing(false)
      }
    },
    []
  )

  return {
    amount,
    calculating,
    processing,
    calculatePaymentAmount,
    invalidatePaymentQuote,
    isPaymentQuoteCurrent,
    processPayment,
    setAmount,
  }
}
