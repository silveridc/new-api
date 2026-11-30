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
import {
  applyAuthBundle,
  clearAuth,
  getAuthBundle,
} from '../../../helpers/authSession';
import {
  markOAuthPopup,
  OAUTH_POPUP_CALLBACK_MESSAGE,
  OAUTH_POPUP_RESULT_MESSAGE,
} from '../../../helpers/oauthPopup';
import { UserContext } from '../../../context/User';
import OAuth2Callback from '../OAuth2Callback';

type TestAdapter = (
  config: InternalAxiosRequestConfig<unknown>,
) => Promise<AxiosResponse<unknown>>;
const i18n = createInstance();
const originalAdapter = API.defaults.adapter;
const openerDescriptor = Object.getOwnPropertyDescriptor(window, 'opener');
const bundle = {
  access_token: 'current-user-access',
  user: { id: 7, role: 1, username: 'current-user' },
  session: { sid: 'current-user-session' },
};
let adapter = vi.fn<TestAdapter>();
let postMessage = vi.fn<(message: unknown, origin: string) => void>();
let opener: Window;

beforeAll(async () => {
  await i18n
    .use(initReactI18next)
    .init({ lng: 'en', resources: {}, fallbackLng: false });
});

beforeEach(() => {
  applyAuthBundle(bundle);
  adapter = vi.fn<TestAdapter>((config) =>
    Promise.resolve({
      config,
      data: { success: true, data: bundle },
      status: 200,
      statusText: 'OK',
      headers: {},
    }),
  );
  API.defaults.adapter = adapter;
  postMessage = vi.fn<(message: unknown, origin: string) => void>();
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  if (!frame.contentWindow) throw new Error('Expected an opener window');
  opener = frame.contentWindow;
  Object.defineProperty(opener, 'closed', { configurable: true, value: false });
  Object.defineProperty(opener, 'postMessage', {
    configurable: true,
    value: postMessage,
  });
  Object.defineProperty(window, 'opener', {
    configurable: true,
    value: opener,
  });
  window.history.replaceState(
    {},
    '',
    '/oauth/github?code=single-code&state=bound-state',
  );
});

afterEach(() => {
  API.defaults.adapter = originalAdapter;
  clearAuth();
  if (openerDescriptor)
    Object.defineProperty(window, 'opener', openerDescriptor);
  else Reflect.deleteProperty(window, 'opener');
  document.querySelectorAll('iframe').forEach((frame) => frame.remove());
  window.history.replaceState({}, '', '/');
});

function renderCallback() {
  return render(
    <StrictMode>
      <I18nextProvider i18n={i18n}>
        <UserContext.Provider value={[{ user: bundle.user }, vi.fn()]}>
          <BrowserRouter
            future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
          >
            <Routes>
              <Route
                path='/oauth/github'
                element={<OAuth2Callback type='github' />}
              />
              <Route path='/console/token' element={<h1>Signed in</h1>} />
            </Routes>
          </BrowserRouter>
        </UserContext.Provider>
      </I18nextProvider>
    </StrictMode>,
  );
}

function deliverResult(
  overrides: Record<string, unknown> = {},
  origin = window.location.origin,
  source: Window = opener,
): void {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin,
      source,
      data: {
        type: OAUTH_POPUP_RESULT_MESSAGE,
        provider: 'github',
        intent: 'verify',
        state: 'bound-state',
        success: true,
        ...overrides,
      },
    }),
  );
}

describe('Classic OAuth callback integration', () => {
  it('hands verification to the original window, rejects unbound acknowledgements and never consumes the code itself', async () => {
    markOAuthPopup(sessionStorage, 'github', 'bound-state', 'verify');
    renderCallback();
    expect(screen.getByText('已完成授权，正在返回原窗口…')).toBeVisible();
    expect(postMessage).toHaveBeenLastCalledWith(
      {
        type: OAUTH_POPUP_CALLBACK_MESSAGE,
        provider: 'github',
        intent: 'verify',
        state: 'bound-state',
        code: 'single-code',
        error: null,
        errorDescription: null,
      },
      window.location.origin,
    );
    const rejected = [
      () => deliverResult({}, 'https://wrong-origin.example'),
      () => deliverResult({}, window.location.origin, window),
      () => deliverResult({ provider: 'discord' }),
      () => deliverResult({ intent: 'login' }),
      () => deliverResult({ state: 'other-state' }),
    ];
    for (const dispatch of rejected) {
      await act(() => {
        dispatch();
        return Promise.resolve();
      });
      expect(
        screen.queryByText('验证完成，可以关闭本窗口。'),
      ).not.toBeInTheDocument();
    }
    await act(() => {
      deliverResult();
      return Promise.resolve();
    });
    expect(screen.getByText('验证完成，可以关闭本窗口。')).toBeVisible();
    expect(adapter).not.toHaveBeenCalled();
    expect(getAuthBundle()).toEqual(bundle);
    await act(() => {
      deliverResult({ success: false, message: 'Replayed result' });
      return Promise.resolve();
    });
    expect(screen.getByText('验证完成，可以关闭本窗口。')).toBeVisible();
    expect(screen.queryByText('Replayed result')).not.toBeInTheDocument();
  });

  it('displays the original window failure without replacing the authenticated session', async () => {
    markOAuthPopup(sessionStorage, 'github', 'bound-state', 'verify');
    renderCallback();
    await act(() => {
      deliverResult({ success: false, message: 'Verification flow expired' });
      return Promise.resolve();
    });
    expect(screen.getByText('Verification flow expired')).toBeVisible();
    expect(adapter).not.toHaveBeenCalled();
    expect(getAuthBundle()).toEqual(bundle);
  });

  it('falls back to normal login when the popup marker has a different state and submits once under StrictMode', async () => {
    clearAuth();
    markOAuthPopup(sessionStorage, 'github', 'different-state', 'verify');
    renderCallback();
    expect(
      await screen.findByRole('heading', { name: 'Signed in' }),
    ).toBeVisible();
    await waitFor(() => expect(adapter).toHaveBeenCalledTimes(1));
    expect(adapter.mock.calls[0]?.[0].url).toBe(
      '/api/oauth/github?code=single-code&state=bound-state',
    );
    expect(postMessage).not.toHaveBeenCalled();
    expect(getAuthBundle()).toEqual(bundle);
  });
});
