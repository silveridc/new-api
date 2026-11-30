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

import React, { useEffect, useRef, useState } from 'react';
import { Banner, Card, Typography } from '@douyinfe/semi-ui';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { API } from '../../helpers/api';
import {
  getServerMessage,
  translateServerText,
} from '../../helpers/serverMessage';
import Loading from '../common/ui/Loading';

import { isRecord, readApiBody } from '../../types/auth-layout';

type PluginStepType =
  'redirect' | 'paste' | 'device' | 'pending' | 'fields' | 'done';
interface PluginStep extends Record<string, unknown> {
  type: PluginStepType;
}
type CallbackResult =
  | { status: 'pending' }
  | { status: 'failed'; message: string }
  | { status: 'received'; step: PluginStep };
type PluginLoginMessage =
  { channel_id: number; step: PluginStep } | { state: string; error: string };

const stepTypes = new Set<string>([
  'redirect',
  'paste',
  'device',
  'pending',
  'fields',
  'done',
]);

// The provider login opens a noopener tab, not an account-verification popup.
// Match web/default's same-origin BroadcastChannel contract; never send codes,
// credentials or a fabricated success through postMessage or browser storage.
function isPluginStep(value: unknown): value is PluginStep {
  return (
    isRecord(value) &&
    typeof value.type === 'string' &&
    stepTypes.has(value.type)
  );
}

function tellLoginDialog(message: PluginLoginMessage): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel('new-api-plugin-login');
    channel.postMessage(message);
    channel.close();
  } catch {
    // A disabled cross-tab channel cannot undo a confirmed server result.
  }
}

const PluginLoginCallback = () => {
  const { t } = useTranslation();
  const { key } = useParams();
  const [params] = useState(() =>
    Object.fromEntries(new URLSearchParams(window.location.search)),
  );
  const [result, setResult] = useState<CallbackResult>({ status: 'pending' });
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    // Keep authorization parameters out of the address bar and history. The
    // query is held only in this component until its single-use submission.
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname,
    );
    if (!key || !params.state) {
      setResult({ status: 'failed', message: t('授权失败') });
      return;
    }

    API.post(
      '/api/channel/plugin_login/callback',
      { plugin: key, params },
      { singleUseAuthorization: true, skipErrorHandler: true },
    )
      .then((response) => {
        const payload = readApiBody(response.data);
        if (payload.success !== true) {
          throw new Error(
            getServerMessage(payload) ||
              (typeof payload.message === 'string' &&
                translateServerText(payload.message)) ||
              t('授权失败'),
          );
        }
        const data = readApiBody(payload.data);
        if (
          typeof data.channel_id !== 'number' ||
          !Number.isInteger(data.channel_id) ||
          data.channel_id <= 0 ||
          !isPluginStep(data.step)
        ) {
          throw new Error(t('授权失败'));
        }
        setResult({ status: 'received', step: data.step });
        tellLoginDialog({ channel_id: data.channel_id, step: data.step });
      })
      .catch((error: unknown) => {
        const response =
          isRecord(error) && isRecord(error.response)
            ? error.response
            : undefined;
        const body = readApiBody(response?.data || error);
        const message =
          getServerMessage(error) ||
          (typeof body.message === 'string' &&
            translateServerText(body.message)) ||
          t('授权失败');
        setResult({ status: 'failed', message });
        tellLoginDialog({ state: params.state, error: message });
      });
  }, [key, params, t]);

  let content;
  if (result.status === 'pending') {
    content = (
      <div role='status' aria-live='polite'>
        <Loading />
        <span className='sr-only'>{t('Finishing sign-in...')}</span>
      </div>
    );
  } else if (result.status === 'failed') {
    content = (
      <>
        <Banner type='danger' description={result.message} closeIcon={null} />
        <p>{t('Close this tab and try again from the login dialog.')}</p>
      </>
    );
  } else if (result.step.type === 'done') {
    content = (
      <div role='status' aria-live='polite'>
        <p>{t('登录成功！')}</p>
        <p>{t('You can close this tab.')}</p>
      </div>
    );
  } else {
    content = (
      <p role='status' aria-live='polite'>
        {t('Continue in the login dialog. You can close this tab.')}
      </p>
    );
  }

  return (
    <div className='mt-[80px] flex justify-center p-6'>
      <Card
        className='w-full max-w-md'
        title={<Typography.Title heading={4}>{t('登录')}</Typography.Title>}
      >
        <div className='space-y-4'>{content}</div>
      </Card>
    </div>
  );
};

export default PluginLoginCallback;
