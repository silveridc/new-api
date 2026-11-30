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
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { TitledCard } from '@/components/ui/titled-card'
import {
  useSecureVerification,
  SecureVerificationDialog,
} from '@/features/auth/secure-verification'
import { api } from '@/lib/api'
import { AuthOperationError } from '@/lib/secure-verification'
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'

interface OfficialAlipayConfig {
  enabled: boolean
  sandbox: boolean
  product: 'page' | 'wap'
  app_id: string
  seller_id: string
  alipay_public_key: string
  merchant_private_key_configured: boolean
  exchange_rate: string
}

interface ReconciliationResult {
  checked: number
  completed: number
  closed: number
  pending: number
  failed: number
}

const schema = z.object({
  enabled: z.boolean(),
  sandbox: z.boolean(),
  product: z.enum(['page', 'wap']),
  app_id: z.string().trim(),
  seller_id: z.string().trim(),
  alipay_public_key: z.string().trim(),
  exchange_rate: z
    .string()
    .trim()
    .refine(
      (value) => Number.isFinite(Number(value)) && Number(value) > 0,
      'Enter a positive CNY per USD exchange rate'
    ),
  merchant_private_key: z.string(),
  clear_merchant_private_key: z.boolean(),
})
type FormValues = z.infer<typeof schema>
const defaults: FormValues = {
  enabled: false,
  sandbox: false,
  product: 'page',
  app_id: '',
  seller_id: '',
  alipay_public_key: '',
  exchange_rate: '7.3',
  merchant_private_key: '',
  clear_merchant_private_key: false,
}
const queryKey = ['alipay-official-config']

// Whitelist public fields: an unexpected backend secret is never cached or rendered.
function publicConfig(data: OfficialAlipayConfig): OfficialAlipayConfig {
  return {
    enabled: data.enabled,
    sandbox: data.sandbox,
    product: data.product,
    app_id: data.app_id,
    seller_id: data.seller_id,
    alipay_public_key: data.alipay_public_key,
    merchant_private_key_configured: data.merchant_private_key_configured,
    exchange_rate: data.exchange_rate,
  }
}

export function OfficialAlipaySettingsSection(props: { disabled: boolean }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const verification = useSecureVerification()
  const operation = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      operation.current?.abort()
    },
    []
  )
  const [confirmClear, setConfirmClear] = useState(false)
  const [reconciliation, setReconciliation] =
    useState<ReconciliationResult | null>(null)
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  })
  const config = useQuery({
    queryKey,
    queryFn: async (): Promise<OfficialAlipayConfig> => {
      const response = requireServerSuccess(
        (await api.get('/api/option/alipay-official')).data
      )
      if (!response.success || !response.data) throw createServerError(response)
      return publicConfig(response.data)
    },
    retry: false,
    refetchOnWindowFocus: false,
  })
  useEffect(() => {
    if (config.data) {
      form.reset({
        ...publicConfig(config.data),
        merchant_private_key: '',
        clear_merchant_private_key: false,
      })
    }
  }, [config.data, form])

  const save = useMutation({
    // No key in mutation variables, query cache, generic options, or localStorage.
    mutationFn: async () => {
      const values = schema.parse(form.getValues())
      const controller = new AbortController()
      operation.current = controller
      const body: Record<string, string | boolean> = {
        enabled: values.enabled,
        sandbox: values.sandbox,
        product: values.product,
        app_id: values.app_id,
        seller_id: values.seller_id,
        alipay_public_key: values.alipay_public_key,
        exchange_rate: values.exchange_rate,
        merchant_private_key_configured:
          config.data?.merchant_private_key_configured === true,
      }
      if (values.merchant_private_key.trim()) {
        body.merchant_private_key = values.merchant_private_key.trim()
      }
      if (values.clear_merchant_private_key) {
        body.clear_merchant_private_key = true
      }
      try {
        const proof = await verification.requestVerification({
          scope: 'payment.alipay.configure',
          context: {},
          title: t('Verify to update payment settings'),
        })
        if (!proof || controller.signal.aborted) return false
        const response = requireServerSuccess(
          (
            await api.put('/api/option/alipay-official', body, {
              headers: { 'X-Security-Proof': proof.proof_token },
              singleUseAuthorization: true,
              signal: controller.signal,
              skipErrorHandler: true,
            })
          ).data
        )
        if (!response.success) throw createServerError(response)
        return true
      } catch (error) {
        const failure = AuthOperationError.from(error)
        // Keep request credentials out of the mutation error cache as well.
        throw new AuthOperationError(failure.message, failure.code)
      } finally {
        operation.current = null
        form.setValue('merchant_private_key', '')
      }
    },
    onSuccess: (saved) => {
      if (!saved) return
      toast.success(t('Official Alipay settings saved'))
      form.setValue('clear_merchant_private_key', false)
      void queryClient.invalidateQueries({ queryKey })
      void queryClient.invalidateQueries({ queryKey: ['topup-info'] })
    },
  })
  const reconcile = useMutation({
    mutationFn: async (): Promise<ReconciliationResult | null> => {
      if (operation.current) return null
      const controller = new AbortController()
      operation.current = controller
      try {
        const proof = await verification.requestVerification({
          scope: 'payment.alipay.configure',
          context: {},
          title: t('Verify to update payment settings'),
        })
        if (!proof || controller.signal.aborted) return null
        const response = requireServerSuccess(
          (
            await api.post('/api/option/alipay-official/reconcile', undefined, {
              headers: { 'X-Security-Proof': proof.proof_token },
              singleUseAuthorization: true,
              skipErrorHandler: true,
              signal: controller.signal,
            })
          ).data
        )
        if (!response.success || !response.data) {
          throw createServerError(
            response,
            t('Official Alipay reconciliation failed')
          )
        }
        return response.data as ReconciliationResult
      } catch (error) {
        const failure = AuthOperationError.from(error)
        throw new AuthOperationError(failure.message, failure.code)
      } finally {
        operation.current = null
      }
    },
    onSuccess: (result) => {
      if (result) setReconciliation(result)
    },
  })
  const submit = form.handleSubmit((values) => {
    if (
      props.disabled ||
      !config.data ||
      save.isPending ||
      reconcile.isPending
    ) {
      return
    }
    if (
      values.enabled &&
      (!values.app_id ||
        !values.seller_id ||
        !values.alipay_public_key ||
        values.clear_merchant_private_key ||
        (!values.merchant_private_key.trim() &&
          !config.data?.merchant_private_key_configured))
    ) {
      form.setError('enabled', {
        message: t(
          'Complete the official Alipay configuration before enabling payments'
        ),
      })
      return
    }
    save.mutate()
  })
  const clearKey = form.watch('clear_merchant_private_key')

  return (
    <TitledCard
      title={t('Official Alipay')}
      description={t(
        'Independent official website redirect payment. Existing Epay Alipay is unchanged.'
      )}
      disableHoverEffect
    >
      {config.isPending && <LoadingState />}
      {config.isError && (
        <ErrorState
          onRetry={() => {
            void config.refetch()
          }}
        />
      )}
      {config.data && (
        <Form {...form}>
          <SettingsForm onSubmit={submit} data-no-autosubmit='true'>
            <Alert>
              <AlertDescription>
                {t(
                  'RSA2 public-key mode only, not certificates. Select PC page.pay or mobile wap.pay to match the product permissions granted to your Alipay application.'
                )}
              </AlertDescription>
            </Alert>
            <fieldset
              disabled={
                props.disabled ||
                save.isPending ||
                reconcile.isPending ||
                config.isFetching
              }
              className='contents'
            >
              {(['enabled', 'sandbox'] as const).map((name) => (
                <FormField
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <SettingsSwitchItem>
                      <SettingsSwitchContent>
                        <FormLabel>
                          {name === 'enabled'
                            ? t('Enable official Alipay')
                            : t('Sandbox')}
                        </FormLabel>
                        <FormMessage />
                      </SettingsSwitchContent>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </SettingsSwitchItem>
                  )}
                />
              ))}
              <FormField
                control={form.control}
                name='product'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Alipay product')}</FormLabel>
                    <Select
                      items={[
                        { value: 'page', label: t('PC website (page.pay)') },
                        { value: 'wap', label: t('Mobile website (wap.pay)') },
                      ]}
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger className='w-full'>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value='page'>
                            {t('PC website (page.pay)')}
                          </SelectItem>
                          <SelectItem value='wap'>
                            {t('Mobile website (wap.pay)')}
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='exchange_rate'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('CNY per USD')}</FormLabel>
                    <FormControl>
                      <Input inputMode='decimal' {...field} />
                    </FormControl>
                    <FormDescription>
                      {t(
                        'CNY charged per USD of wallet balance or subscription price. Independent of Epay and display rates; the server rounds charges to two decimals.'
                      )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {(['app_id', 'seller_id'] as const).map((name) => (
                <FormField
                  key={name}
                  control={form.control}
                  name={name}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {name === 'app_id'
                          ? t('Alipay App ID')
                          : t('Alipay seller ID')}
                      </FormLabel>
                      <FormControl>
                        <Input autoComplete='off' {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
              <FormField
                control={form.control}
                name='alipay_public_key'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Alipay public key')}</FormLabel>
                    <FormControl>
                      <Textarea
                        rows={4}
                        autoComplete='off'
                        spellCheck={false}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='merchant_private_key'
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('New merchant private key')}</FormLabel>
                    <FormControl>
                      <Textarea
                        rows={4}
                        autoComplete='new-password'
                        spellCheck={false}
                        disabled={clearKey}
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      {config.data?.merchant_private_key_configured
                        ? t(
                            'A private key is configured. Leave blank to keep it; the saved key is never returned.'
                          )
                        : t(
                            'No private key configured. Enter a new RSA2 merchant private key.'
                          )}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name='clear_merchant_private_key'
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>
                        {t('Clear saved merchant private key on save')}
                      </FormLabel>
                      <FormDescription>
                        {t('Disable payments before clearing the key.')}
                      </FormDescription>
                    </SettingsSwitchContent>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        disabled={
                          !config.data?.merchant_private_key_configured ||
                          !!form.watch('merchant_private_key').trim()
                        }
                        onCheckedChange={(checked) => {
                          if (checked) setConfirmClear(true)
                          else field.onChange(false)
                        }}
                      />
                    </FormControl>
                  </SettingsSwitchItem>
                )}
              />
              <div>
                <Button
                  type='submit'
                  disabled={
                    props.disabled ||
                    save.isPending ||
                    reconcile.isPending ||
                    config.isFetching
                  }
                >
                  {save.isPending
                    ? t('Saving...')
                    : t('Save official Alipay settings')}
                </Button>
              </div>
            </fieldset>
          </SettingsForm>
        </Form>
      )}
      <div className='mt-4 space-y-3'>
        <Alert>
          <AlertDescription>
            {t(
              'Keep the application and environment unchanged until pending payments are reconciled.'
            )}
          </AlertDescription>
        </Alert>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Reconciliation checks up to 20 expired pending orders using verified Alipay trade queries. You can run it while new payments are disabled.'
          )}
        </p>
        <Button
          type='button'
          variant='outline'
          disabled={config.isPending || save.isPending || reconcile.isPending}
          onClick={() => reconcile.mutate()}
        >
          {t('Reconcile pending official Alipay payments')}
        </Button>
        {reconciliation && (
          <p role='status' className='text-sm'>
            {t(
              'Checked: {{checked}} · Completed: {{completed}} · Closed: {{closed}} · Pending: {{pending}} · Failed: {{failed}}',
              { ...reconciliation }
            )}
          </p>
        )}
      </div>
      <SecureVerificationDialog {...verification.dialogProps} />
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title={t('Clear saved merchant private key on save')}
        desc={t('Disable payments before clearing the key.')}
        destructive
        handleConfirm={() => {
          form.setValue('clear_merchant_private_key', true)
          setConfirmClear(false)
        }}
      />
    </TitledCard>
  )
}
