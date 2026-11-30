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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { SettingsPageProvider } from '../../components/settings-page-context'
import { OfficialAlipaySettingsSection } from '../alipay-official-settings-section'
import { PaymentSettingsSection } from '../payment-settings-section'

type PaymentProps = ComponentProps<typeof PaymentSettingsSection>
type PaymentValues = PaymentProps['defaultValues']

const defaults: PaymentValues = {
  PayAddress: 'https://pay.example.com',
  EpayId: '1001',
  EpayKey: '',
  EpaySignType: 'MD5',
  EpayMerchantPrivateKey: '',
  EpayPlatformPublicKey: '',
  Price: 7.3,
  MinTopUp: 1,
  CustomCallbackAddress: '',
  PayMethods: '[]',
  AmountOptions: '[]',
  AmountDiscount: '{}',
  StripeApiSecret: '',
  StripeWebhookSecret: '',
  StripePriceId: '',
  StripeUnitPrice: 8,
  StripeMinTopUp: 1,
  StripePromotionCodesEnabled: false,
  CreemApiKey: '',
  CreemWebhookSecret: '',
  CreemTestMode: false,
  CreemProducts: '[]',
}

function PaymentFixture(props: { values: PaymentValues }) {
  const [actions, setActions] = useState<HTMLDivElement | null>(null)
  return (
    <SettingsPageProvider actionsContainer={actions}>
      <div ref={setActions} />
      <PaymentSettingsSection
        defaultValues={props.values}
        waffoDefaultValues={{
          WaffoEnabled: false,
          WaffoApiKey: '',
          WaffoPrivateKey: '',
          WaffoPublicCert: '',
          WaffoSandboxPublicCert: '',
          WaffoSandboxApiKey: '',
          WaffoSandboxPrivateKey: '',
          WaffoSandbox: false,
          WaffoMerchantId: '',
          WaffoCurrency: 'USD',
          WaffoUnitPrice: 1,
          WaffoMinTopUp: 1,
          WaffoNotifyUrl: '',
          WaffoReturnUrl: '',
          WaffoPayMethods: '[]',
        }}
        waffoPancakeDefaultValues={{
          WaffoPancakeMerchantID: '',
          WaffoPancakePrivateKey: '',
          WaffoPancakeReturnURL: '',
        }}
        complianceDefaults={{
          confirmed: true,
          termsVersion: 'v1',
          confirmedAt: 1,
          confirmedBy: 1,
        }}
      />
    </SettingsPageProvider>
  )
}

async function openEpayTab(values: Partial<PaymentValues> = {}) {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: {
      success: true,
      data: {
        enabled: false,
        sandbox: false,
        product: 'page',
        app_id: '',
        seller_id: '',
        alipay_public_key: '',
        merchant_private_key_configured: false,
        exchange_rate: '7.3',
      },
    },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <PaymentFixture values={{ ...defaults, ...values }} />
    </QueryClientProvider>
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('tab', { name: 'Epay' }))
  return user
}

afterEach(() => vi.restoreAllMocks())

describe('Official Alipay configuration', () => {
  it('reconciles with a fresh proof and no body even while new payment configuration is disabled', async () => {
    const config = {
      enabled: false,
      sandbox: false,
      product: 'page',
      app_id: 'app',
      seller_id: 'seller',
      alipay_public_key: 'public-key',
      exchange_rate: '7.3',
      merchant_private_key_configured: true,
    }
    vi.spyOn(api, 'get').mockImplementation(async (url) => ({
      data: {
        success: true,
        data:
          url === '/api/verify/methods'
            ? {
                scope: 'payment.alipay.configure',
                methods: [{ method: 'password', available: true }],
                oauth_providers: [],
                password_encryption_enabled: false,
              }
            : config,
      },
    }))
    let proofNumber = 0
    const post = vi.spyOn(api, 'post').mockImplementation(async (url) => ({
      data: {
        success: true,
        data:
          url === '/api/verify'
            ? {
                proof_token: `proof-${++proofNumber}`,
                scope: 'payment.alipay.configure',
                method: 'password',
                expires_at: 9999999999,
              }
            : { checked: 3, completed: 1, closed: 1, pending: 1, failed: 0 },
      },
    }))
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    render(
      <QueryClientProvider client={client}>
        <OfficialAlipaySettingsSection disabled />
      </QueryClientProvider>
    )
    const user = userEvent.setup()
    const reconcile = await screen.findByRole('button', {
      name: 'Reconcile pending official Alipay payments',
    })
    await waitFor(() => expect(reconcile).toBeEnabled())
    for (const proof of ['proof-1', 'proof-2']) {
      await user.click(reconcile)
      await user.type(
        await screen.findByLabelText('Password', { selector: 'input' }),
        'current-password'
      )
      await user.click(screen.getByRole('button', { name: 'Verify' }))
      await waitFor(() =>
        expect(post).toHaveBeenCalledWith(
          '/api/option/alipay-official/reconcile',
          undefined,
          expect.objectContaining({
            headers: { 'X-Security-Proof': proof },
            singleUseAuthorization: true,
            skipErrorHandler: true,
          })
        )
      )
      await waitFor(() => expect(reconcile).toBeEnabled())
    }
    expect(screen.getByRole('status')).toHaveTextContent('Completed: 1')
  })
  it('keeps the saved key hidden, verifies before a private-key-only update, and clears the new key after saving', async () => {
    const config = {
      enabled: false,
      sandbox: false,
      product: 'page',
      app_id: 'app',
      seller_id: 'seller',
      alipay_public_key: 'public-key',
      exchange_rate: '7.3',
      merchant_private_key_configured: true,
    }
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/verify/methods') {
        return {
          data: {
            success: true,
            data: {
              scope: 'payment.alipay.configure',
              methods: [{ method: 'password', available: true }],
              oauth_providers: [],
              password_encryption_enabled: false,
            },
          },
        }
      }
      return {
        data: {
          success: true,
          data: { ...config, merchant_private_key: 'must-never-be-shown' },
        },
      }
    })
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: {
          proof_token: 'configure-proof',
          scope: 'payment.alipay.configure',
          method: 'password',
          expires_at: 9999999999,
        },
      },
    })
    const put = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true } })
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })
    render(
      <QueryClientProvider client={client}>
        <OfficialAlipaySettingsSection disabled={false} />
      </QueryClientProvider>
    )
    const user = userEvent.setup()
    const key = await screen.findByRole('textbox', {
      name: 'New merchant private key',
    })
    expect(key).toHaveValue('')
    expect(screen.queryByText('must-never-be-shown')).not.toBeInTheDocument()
    await user.type(key, 'new-private-key')
    await user.click(
      screen.getByRole('button', { name: 'Save official Alipay settings' })
    )
    expect(put).not.toHaveBeenCalled()
    await user.type(
      await screen.findByLabelText('Password', { selector: 'input' }),
      'current-password'
    )
    await user.click(screen.getByRole('button', { name: 'Verify' }))
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        '/api/option/alipay-official',
        { ...config, merchant_private_key: 'new-private-key' },
        expect.objectContaining({
          headers: { 'X-Security-Proof': 'configure-proof' },
          singleUseAuthorization: true,
          skipErrorHandler: true,
        })
      )
    )
    expect(post).toHaveBeenCalledWith(
      '/api/verify',
      expect.objectContaining({
        scope: 'payment.alipay.configure',
        context: {},
      }),
      expect.anything()
    )
    await waitFor(() => expect(key).toHaveValue(''))
    expect(
      client
        .getMutationCache()
        .getAll()
        .every((mutation) => mutation.state.variables === undefined)
    ).toBe(true)
  })
})

describe('Epay signature type', () => {
  it('shows only the MD5 secret by default and only the RSA keys after choosing RSA', async () => {
    const user = await openEpayTab()
    expect(
      screen.getByRole('combobox', { name: 'Signature type' })
    ).toHaveTextContent('MD5')
    expect(screen.getByLabelText('Epay secret key')).toHaveAttribute(
      'type',
      'password'
    )
    expect(
      screen.queryByRole('textbox', { name: 'Merchant private key' })
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'Signature type' }))
    await user.click(screen.getByRole('option', { name: 'RSA' }))

    expect(screen.queryByLabelText('Epay secret key')).not.toBeInTheDocument()
    expect(
      screen.getByRole('textbox', { name: 'Merchant private key' })
    ).toBeVisible()
    expect(
      screen.getByRole('textbox', { name: 'Platform public key' })
    ).toBeVisible()
  })

  it('saves both RSA keys before switching the signature type', async () => {
    const request = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true } })
    const user = await openEpayTab()
    await user.click(screen.getByRole('combobox', { name: 'Signature type' }))
    await user.click(screen.getByRole('option', { name: 'RSA' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Merchant private key' }),
      ' merchant-private-key\n'
    )
    await user.type(
      screen.getByRole('textbox', { name: 'Platform public key' }),
      'platform-public-key'
    )

    await user.click(screen.getByRole('button', { name: 'Save all settings' }))

    await waitFor(() => expect(request).toHaveBeenCalledTimes(3))
    expect(request.mock.calls.map((call) => call[1])).toEqual([
      {
        key: 'payment_setting.epay_merchant_private_key',
        value: 'merchant-private-key',
      },
      {
        key: 'payment_setting.epay_platform_public_key',
        value: 'platform-public-key',
      },
      { key: 'payment_setting.epay_sign_type', value: 'RSA' },
    ])
  })

  it('keeps saved RSA keys when switching back to MD5 with blank key fields', async () => {
    const request = vi
      .spyOn(api, 'put')
      .mockResolvedValue({ data: { success: true } })
    const user = await openEpayTab({
      EpaySignType: 'RSA',
      EpayPlatformPublicKey: 'saved-platform-public-key',
    })
    expect(
      screen.getByRole('textbox', { name: 'Merchant private key' })
    ).toHaveValue('')
    expect(
      screen.getByRole('textbox', { name: 'Platform public key' })
    ).toHaveValue('saved-platform-public-key')

    await user.click(screen.getByRole('combobox', { name: 'Signature type' }))
    await user.click(screen.getByRole('option', { name: 'MD5' }))
    await user.click(screen.getByRole('button', { name: 'Save all settings' }))

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/api/option/', {
        key: 'payment_setting.epay_sign_type',
        value: 'MD5',
      })
    )
    expect(request).toHaveBeenCalledTimes(1)
  })
})
