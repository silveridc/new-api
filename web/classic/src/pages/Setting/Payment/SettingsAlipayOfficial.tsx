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
import { Banner, Button, Form, Modal, Spin } from '@douyinfe/semi-ui';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SecureVerificationModal from '../../../components/common/modals/SecureVerificationModal';
import { API, showError, showSuccess } from '../../../helpers';
import { getPaymentErrorMessage } from '../../../helpers/payment';
import { useSecureVerification } from '../../../hooks/common/useSecureVerification';
import type {
  SettingsDataResponse,
  SettingsMutationResponse,
} from '../../../types/settings-pages';
import type {
  AlipayPublicSettings,
  AlipayReconciliation,
  AlipaySettingsFormValues,
  AlipaySettingsUpdate,
} from '../../../types/settings-payments';

const defaults: AlipaySettingsFormValues = {
  enabled: false,
  sandbox: false,
  product: 'page',
  app_id: '',
  seller_id: '',
  alipay_public_key: '',
  exchange_rate: '7.3',
  merchant_private_key: '',
  clear_merchant_private_key: false,
};

export default function SettingsAlipayOfficial(props: { disabled?: boolean }) {
  const { t } = useTranslation();
  const formApi = useRef<FormApi<AlipaySettingsFormValues> | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reconciliation, setReconciliation] =
    useState<AlipayReconciliation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [clearKey, setClearKey] = useState(false);
  const [values, setValues] = useState(defaults);
  const verification = useSecureVerification();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const load = async () => {
    setLoading(true);
    try {
      const res = await API.get<SettingsDataResponse<AlipayPublicSettings>>(
        '/api/option/alipay-official',
        {
          skipErrorHandler: true,
        },
      );
      if (!res.data?.success || !res.data.data) {
        showError(
          getPaymentErrorMessage(
            res.data,
            t('Failed to load official Alipay settings'),
          ),
        );
        return;
      }
      const data = res.data.data;
      // Whitelist public fields; never place a returned private key in the form.
      const next = {
        enabled: data.enabled,
        sandbox: data.sandbox,
        product: data.product,
        app_id: data.app_id,
        seller_id: data.seller_id,
        alipay_public_key: data.alipay_public_key,
        exchange_rate: data.exchange_rate,
        merchant_private_key: '',
        clear_merchant_private_key: false,
      };
      setConfigured(data.merchant_private_key_configured === true);
      setClearKey(false);
      setValues(next);
      formApi.current?.setValues(next);
      setLoaded(true);
    } catch (error) {
      showError(
        getPaymentErrorMessage(
          error,
          t('Failed to load official Alipay settings'),
        ),
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const save = async (proofToken: string) => {
    if (!mounted.current || props.disabled || !loaded || saving || reconciling)
      return;
    const rate = Number(values.exchange_rate);
    if (!Number.isFinite(rate) || rate <= 0) {
      showError(t('Enter a positive CNY per USD exchange rate'));
      return;
    }
    if (
      values.enabled &&
      (!values.app_id.trim() ||
        !values.seller_id.trim() ||
        !values.alipay_public_key.trim() ||
        clearKey ||
        (!values.merchant_private_key.trim() && !configured))
    ) {
      showError(
        t(
          'Complete the official Alipay configuration before enabling payments',
        ),
      );
      return;
    }
    setSaving(true);
    const body: AlipaySettingsUpdate = {
      enabled: values.enabled,
      sandbox: values.sandbox,
      product: values.product,
      app_id: values.app_id.trim(),
      seller_id: values.seller_id.trim(),
      alipay_public_key: values.alipay_public_key.trim(),
      exchange_rate: String(values.exchange_rate).trim(),
      merchant_private_key_configured: configured,
    };
    if (values.merchant_private_key.trim())
      body.merchant_private_key = values.merchant_private_key.trim();
    if (clearKey) body.clear_merchant_private_key = true;
    try {
      const res = await API.put<SettingsMutationResponse>(
        '/api/option/alipay-official',
        body,
        {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
          skipErrorHandler: true,
        },
      );
      if (!res.data?.success) {
        showError(
          getPaymentErrorMessage(
            res.data,
            t('Failed to save official Alipay settings'),
          ),
        );
        return;
      }
      showSuccess(t('Official Alipay settings saved'));
      await load();
    } catch (error) {
      showError(
        getPaymentErrorMessage(
          error,
          t('Failed to save official Alipay settings'),
        ),
      );
    } finally {
      formApi.current?.setValue('merchant_private_key', '');
      setValues((previous) => ({ ...previous, merchant_private_key: '' }));
      setSaving(false);
    }
  };

  const reconcile = async (proofToken: string) => {
    if (!mounted.current || saving || reconciling) return;
    setReconciling(true);
    try {
      const res = await API.post<SettingsDataResponse<AlipayReconciliation>>(
        '/api/option/alipay-official/reconcile',
        undefined,
        {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
          skipErrorHandler: true,
        },
      );
      if (!res.data?.success || !res.data.data) {
        showError(
          getPaymentErrorMessage(
            res.data,
            t('Official Alipay reconciliation failed'),
          ),
        );
        return;
      }
      setReconciliation(res.data.data);
    } catch (error) {
      showError(
        getPaymentErrorMessage(
          error,
          t('Official Alipay reconciliation failed'),
        ),
      );
    } finally {
      setReconciling(false);
    }
  };

  return (
    <Spin spinning={loading || saving || reconciling}>
      {!loaded && !loading && (
        <Button
          onClick={() => {
            void load();
          }}
        >
          {t('Retry')}
        </Button>
      )}
      <Form<AlipaySettingsFormValues>
        initValues={defaults}
        getFormApi={(api) => {
          formApi.current = api;
        }}
        onValueChange={setValues}
      >
        <Form.Section>
          <Banner
            type='info'
            closeIcon={null}
            description={t(
              'Independent official website redirect payment. Existing Epay Alipay is unchanged.',
            )}
          />
          <Banner
            type='info'
            closeIcon={null}
            description={t(
              'RSA2 public-key mode only, not certificates. Select PC page.pay or mobile wap.pay to match the product permissions granted to your Alipay application.',
            )}
          />
          <Form.Switch
            field='enabled'
            label={t('Enable official Alipay')}
            disabled={props.disabled || !loaded}
          />
          <Form.Switch
            field='sandbox'
            label={t('Sandbox')}
            disabled={props.disabled || !loaded}
          />
          <Form.Select
            field='product'
            label={t('Alipay product')}
            optionList={[
              { value: 'page', label: t('PC website (page.pay)') },
              { value: 'wap', label: t('Mobile website (wap.pay)') },
            ]}
            disabled={props.disabled || !loaded}
          />
          <Form.Input
            field='exchange_rate'
            label={t('CNY per USD')}
            extraText={t(
              'CNY charged per USD of wallet balance or subscription price. Independent of Epay and display rates; the server rounds charges to two decimals.',
            )}
            disabled={props.disabled || !loaded}
          />
          <Form.Input
            field='app_id'
            label={t('Alipay App ID')}
            autoComplete='off'
            disabled={props.disabled || !loaded}
          />
          <Form.Input
            field='seller_id'
            label={t('Alipay seller ID')}
            autoComplete='off'
            disabled={props.disabled || !loaded}
          />
          <Form.TextArea
            field='alipay_public_key'
            label={t('Alipay public key')}
            rows={4}
            spellCheck={false}
            autoComplete='off'
            disabled={props.disabled || !loaded}
          />
          <Form.TextArea
            field='merchant_private_key'
            label={t('New merchant private key')}
            rows={4}
            spellCheck={false}
            autoComplete='new-password'
            disabled={props.disabled || !loaded || clearKey}
            extraText={
              configured
                ? t(
                    'A private key is configured. Leave blank to keep it; the saved key is never returned.',
                  )
                : t(
                    'No private key configured. Enter a new RSA2 merchant private key.',
                  )
            }
          />
          <Form.Slot label={t('Clear saved merchant private key on save')}>
            <Button
              type='danger'
              disabled={
                !loaded ||
                !configured ||
                props.disabled ||
                !!values.merchant_private_key.trim()
              }
              onClick={() => {
                Modal.confirm({
                  title: t('Clear saved merchant private key on save'),
                  content: t('Disable payments before clearing the key.'),
                  onOk: () => {
                    setClearKey(true);
                  },
                });
              }}
            >
              {t('Clear saved merchant private key on save')}
            </Button>
            {clearKey && (
              <Button onClick={() => setClearKey(false)}>{t('Cancel')}</Button>
            )}
          </Form.Slot>
          <Button
            onClick={() => {
              void verification.startVerification(save, {
                scope: 'payment.alipay.configure',
                context: {},
                title: t('Verify to update payment settings'),
              });
            }}
            loading={saving}
            disabled={
              !loaded ||
              props.disabled ||
              saving ||
              reconciling ||
              verification.isModalVisible
            }
          >
            {t('Save official Alipay settings')}
          </Button>
        </Form.Section>
      </Form>
      <Banner
        type='warning'
        closeIcon={null}
        description={t(
          'Keep the application and environment unchanged until pending payments are reconciled.',
        )}
      />
      <p>
        {t(
          'Reconciliation checks up to 20 expired pending orders using verified Alipay trade queries. You can run it while new payments are disabled.',
        )}
      </p>
      <Button
        disabled={
          loading || saving || reconciling || verification.isModalVisible
        }
        loading={reconciling}
        onClick={() => {
          void verification.startVerification(reconcile, {
            scope: 'payment.alipay.configure',
            context: {},
            title: t('Verify to update payment settings'),
          });
        }}
      >
        {t('Reconcile pending official Alipay payments')}
      </Button>
      {reconciliation && (
        <p role='status'>
          {t(
            'Checked: {{checked}} · Completed: {{completed}} · Closed: {{closed}} · Pending: {{pending}} · Failed: {{failed}}',
            { ...reconciliation },
          )}
        </p>
      )}
      <SecureVerificationModal
        visible={verification.isModalVisible}
        verificationMethods={verification.verificationMethods}
        verificationState={verification.verificationState}
        onVerify={verification.executeVerification}
        onCancel={() => {
          verification.cancelVerification();
          formApi.current?.setValue('merchant_private_key', '');
        }}
        onCodeChange={verification.setVerificationCode}
        onPasswordChange={verification.setVerificationPassword}
        onMethodSwitch={verification.switchVerificationMethod}
        title={t('Verify to update payment settings')}
      />
    </Spin>
  );
}
