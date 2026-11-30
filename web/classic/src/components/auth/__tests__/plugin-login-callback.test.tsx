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

import React, { StrictMode } from 'react';
import axios from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { act, render, screen, waitFor } from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { API } from '../../../helpers/api';
import { AdminRoute } from '../../../helpers/auth';
import {
  applyAuthBundle,
  clearAuth,
  getAuthBundle,
} from '../../../helpers/authSession';
import PluginLoginCallback from '../PluginLoginCallback';

const i18n = createInstance();
beforeAll(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    resources: {},
    fallbackLng: false,
    interpolation: { escapeValue: false },
  });
});
const callbackPath = '/oauth/plugin/provider-one/callback';
const originalAdapter = API.defaults.adapter;
const bundle = {
  access_token: 'admin-access',
  user: { id: 7, role: 10 },
  session: { sid: 'admin-session' },
};

function renderCallback() {
  return render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <BrowserRouter>
          <Routes>
            <Route
              path='/oauth/plugin/:key/callback'
              element={
                <AdminRoute>
                  <PluginLoginCallback />
                </AdminRoute>
              }
            />
            <Route path='/login' element={<h1>Login required</h1>} />
            <Route path='/forbidden' element={<h1>Access denied</h1>} />
          </Routes>
        </BrowserRouter>
      </I18nextProvider>
    </StrictMode>,
  );
}

type TestAdapter = (
  config: InternalAxiosRequestConfig<unknown>,
) => Promise<AxiosResponse<unknown>>;

function apiReply(
  config: InternalAxiosRequestConfig<unknown>,
  body: unknown,
): AxiosResponse<unknown> {
  return { config, data: body, status: 200, statusText: 'OK', headers: {} };
}

describe('Classic provider-plugin callback', () => {
  let adapter = vi.fn<TestAdapter>();
  let broadcast = vi.fn<(message: unknown) => void>();
  let close = vi.fn<() => void>();
  let channels: string[];

  beforeEach(() => {
    applyAuthBundle(bundle);
    adapter = vi.fn<TestAdapter>();
    API.defaults.adapter = adapter;
    broadcast = vi.fn<(message: unknown) => void>();
    close = vi.fn<() => void>();
    channels = [];
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage = broadcast;
        close = close;
        constructor(name: string) {
          channels.push(name);
        }
      },
    );
    window.history.replaceState(
      {},
      '',
      `${callbackPath}?code=once&state=bound-flow&iss=https%3A%2F%2Fvendor.example&extra=one#sensitive`,
    );
  });

  afterEach(() => {
    API.defaults.adapter = originalAdapter;
    clearAuth();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('submits the bound query once in StrictMode, clears history and broadcasts only the server result', async () => {
    let finish: (body: unknown) => void = () => {
      throw new Error('Request was not started');
    };
    adapter.mockImplementation(
      (config) =>
        new Promise((resolve) => {
          finish = (body) => resolve(apiReply(config, body));
        }),
    );
    renderCallback();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Finishing sign-in...',
    );
    await waitFor(() => expect(adapter).toHaveBeenCalledTimes(1));
    expect(window.location.href).toBe(
      `${window.location.origin}${callbackPath}`,
    );
    const request = adapter.mock.calls[0][0];
    expect(request.url).toBe('/api/channel/plugin_login/callback');
    expect(request.method).toBe('post');
    expect(typeof request.data).toBe('string');
    if (typeof request.data !== 'string')
      throw new Error('Expected serialized callback body');
    const submittedBody: unknown = JSON.parse(request.data);
    expect(submittedBody).toEqual({
      plugin: 'provider-one',
      params: {
        code: 'once',
        state: 'bound-flow',
        iss: 'https://vendor.example',
        extra: 'one',
      },
    });
    expect(request.singleUseAuthorization).toBe(true);
    expect(request.skipAuthRefresh).toBe(true);
    expect(request.skipErrorHandler).toBe(true);
    expect(request.headers.get('Authorization')).toBe('Bearer admin-access');
    expect(broadcast).not.toHaveBeenCalled();

    const step = {
      type: 'done',
      credential: {
        index: 0,
        label: 'Vendor account',
        account_id: 'account-one',
      },
    };
    await act(() => {
      finish({ success: true, data: { channel_id: 23, step } });
      return Promise.resolve();
    });

    expect(screen.getByRole('status')).toHaveTextContent(
      'You can close this tab.',
    );
    expect(channels).toEqual(['new-api-plugin-login']);
    expect(broadcast).toHaveBeenCalledExactlyOnceWith({ channel_id: 23, step });
    expect(close).toHaveBeenCalledTimes(1);
    expect(getAuthBundle()).toEqual(bundle);
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('shows the continuation instruction instead of claiming a pending step succeeded', async () => {
    const step = {
      type: 'fields',
      fields: [{ name: 'tenant', type: 'text', required: true }],
    };
    adapter.mockImplementation((config) =>
      Promise.resolve(
        apiReply(config, { success: true, data: { channel_id: 23, step } }),
      ),
    );
    renderCallback();

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Continue in the login dialog. You can close this tab.',
      ),
    );
    expect(screen.queryByText('登录成功！')).not.toBeInTheDocument();
    expect(broadcast).toHaveBeenCalledExactlyOnceWith({ channel_id: 23, step });
  });

  it('reports a rejected or expired flow only by its original state, without retry or success', async () => {
    adapter.mockImplementation((config) =>
      Promise.resolve(
        apiReply(config, {
          success: false,
          message: 'Login flow is invalid or has expired',
        }),
      ),
    );
    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Login flow is invalid or has expired',
    );
    expect(
      screen.getByText('Close this tab and try again from the login dialog.'),
    ).toBeInTheDocument();
    expect(broadcast).toHaveBeenCalledExactlyOnceWith({
      state: 'bound-flow',
      error: 'Login flow is invalid or has expired',
    });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('登录成功！')).not.toBeInTheDocument();
  });

  it('never refreshes or replays a submitted authorization after HTTP 401', async () => {
    adapter.mockImplementation((config) =>
      Promise.reject(
        new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, {
          ...apiReply(config, { code: 'AUTH_FLOW_INVALID' }),
          status: 401,
        }),
      ),
    );
    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '验证流程已过期',
    );
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledExactlyOnceWith({
      state: 'bound-flow',
      error: '验证流程已过期',
    });
    expect(getAuthBundle()).toEqual(bundle);
  });

  it.each([
    null,
    { channel_id: 23 },
    { channel_id: 23, step: { type: 'unexpected' } },
  ])(
    'does not turn malformed success data %j into authorization success',
    async (data) => {
      adapter.mockImplementation((config) =>
        Promise.resolve(apiReply(config, { success: true, data })),
      );
      renderCallback();

      expect(await screen.findByRole('alert')).toHaveTextContent('授权失败');
      expect(broadcast).toHaveBeenCalledExactlyOnceWith({
        state: 'bound-flow',
        error: '授权失败',
      });
    },
  );

  it('does not submit or broadcast an unbound callback without state', async () => {
    window.history.replaceState({}, '', `${callbackPath}?code=unbound`);
    renderCallback();

    expect(await screen.findByRole('alert')).toHaveTextContent('授权失败');
    expect(adapter).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it.each(['unavailable', 'throws'])(
    'keeps the confirmed result usable when BroadcastChannel is %s',
    async (mode) => {
      vi.stubGlobal('BroadcastChannel', undefined);
      if (mode === 'throws')
        vi.stubGlobal(
          'BroadcastChannel',
          class {
            constructor() {
              throw new Error('disabled');
            }
          },
        );
      adapter.mockImplementation((config) =>
        Promise.resolve(
          apiReply(config, {
            success: true,
            data: { channel_id: 23, step: { type: 'done' } },
          }),
        ),
      );
      renderCallback();

      await waitFor(() =>
        expect(screen.getByRole('status')).toHaveTextContent(
          'You can close this tab.',
        ),
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(adapter).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [null, 'Login required'],
    [{ ...bundle, user: { id: 7, role: 1 } }, 'Access denied'],
  ])(
    'uses the existing admin guard for identity %j before submitting',
    async (identity, heading) => {
      clearAuth();
      if (identity) applyAuthBundle(identity);
      renderCallback();

      expect(
        await screen.findByRole('heading', { name: heading }),
      ).toBeInTheDocument();
      expect(adapter).not.toHaveBeenCalled();
      expect(broadcast).not.toHaveBeenCalled();
    },
  );
});
