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

import React from 'react';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { BrowserRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import App from '../../../App';
import PageLayout from '../PageLayout';
import { ThemeProvider } from '../../../context/Theme';
import { API } from '../../../helpers/api';
import { clearAuth, applyAuthBundle } from '../../../helpers/authSession';
import { StatusContext } from '../../../context/Status';
import { UserContext } from '../../../context/User';

// The third-party widget ships uncompiled JSX in .js and touches Telegram's
// external script; it is not part of root navigation or the callback contract.
vi.mock('react-telegram-login', () => ({ default: () => null }));
vi.mock('react-telegram-login/src', () => ({ default: () => null }));
// Chart rendering requires a real canvas and is unrelated to navigation.
vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }));
vi.mock('@visactor/vchart-semi-theme', () => ({
  initVChartSemiTheme: vi.fn(),
}));

const i18n = createInstance();
beforeAll(async () => {
  await i18n
    .use(initReactI18next)
    .init({ lng: 'en', resources: {}, fallbackLng: false });
});
const originalAdapter = API.defaults.adapter;
const admin = {
  access_token: 'callback-admin',
  user: { id: 7, role: 10 },
  session: { sid: 'callback-session' },
};

function renderApp(element: React.ReactNode = <App />) {
  return render(
    <I18nextProvider i18n={i18n}>
      <BrowserRouter>
        <StatusContext.Provider
          value={[
            { status: { setup: true, default_ui_variant: 'next' } },
            vi.fn(),
          ]}
        >
          <UserContext.Provider value={[{ user: undefined }, vi.fn()]}>
            <ThemeProvider>{element}</ThemeProvider>
          </UserContext.Provider>
        </StatusContext.Provider>
      </BrowserRouter>
    </I18nextProvider>,
  );
}

type TestAdapter = (
  config: InternalAxiosRequestConfig<unknown>,
) => Promise<AxiosResponse<unknown>>;

describe('Classic root navigation wiring', () => {
  let adapter = vi.fn<TestAdapter>();

  beforeEach(() => {
    clearAuth();
    adapter = vi.fn<TestAdapter>((config) =>
      Promise.resolve({
        config,
        data: { success: true, data: {} },
        status: 200,
        statusText: 'OK',
        headers: {},
      }),
    );
    API.defaults.adapter = adapter;
  });

  afterEach(() => {
    API.defaults.adapter = originalAdapter;
    clearAuth();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('opens an existing login page from the root sign-in alias with query and hash intact', async () => {
    window.history.replaceState(
      {},
      '',
      '/sign-in?redirect=%2Foauth2%2Fauthorize%3Fclient_id%3Dtest#login',
    );
    renderApp();

    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(window.location.search).toBe(
      '?redirect=%2Foauth2%2Fauthorize%3Fclient_id%3Dtest',
    );
    expect(window.location.hash).toBe('#login');
  });

  it.each([
    ['/\\evil.example', false],
    ['/\t/evil.example', false],
    ['//evil.example', false],
    ['/oidc/authorize?client_id=fixture&state=one#consent', true],
  ])(
    'after login, redirects target %j only when it remains a safe local path',
    async (redirect, allowed) => {
      window.history.replaceState(
        {},
        '',
        `/sign-in?${new URLSearchParams({ redirect })}`,
      );
      const assign = vi.fn();
      const browserLocation = window.location;
      vi.stubGlobal(
        'window',
        new Proxy(window, {
          get(target, property): unknown {
            if (property === 'location')
              return {
                get pathname() {
                  return browserLocation.pathname;
                },
                get search() {
                  return browserLocation.search;
                },
                get hash() {
                  return browserLocation.hash;
                },
                get href() {
                  return browserLocation.href;
                },
                get origin() {
                  return browserLocation.origin;
                },
                assign,
              };
            return Reflect.get(target, property);
          },
        }),
      );
      adapter.mockImplementation((config) =>
        Promise.resolve({
          config,
          data: {
            success: true,
            data: config.url?.startsWith('/api/user/login') ? admin : {},
          },
          status: 200,
          statusText: 'OK',
          headers: {},
        }),
      );
      renderApp();
      fireEvent.change(
        await screen.findByPlaceholderText('请输入您的用户名或邮箱地址'),
        { target: { value: 'fixture-admin' } },
      );
      fireEvent.change(screen.getByPlaceholderText('请输入您的密码'), {
        target: { value: 'fixture-only-password' },
      });
      fireEvent.click(screen.getByRole('button', { name: '继续' }));

      if (allowed) {
        await waitFor(() =>
          expect(assign).toHaveBeenCalledExactlyOnceWith(redirect),
        );
      } else {
        await waitFor(() => expect(window.location.pathname).toBe('/console'));
        expect(assign).not.toHaveBeenCalled();
      }
    },
  );

  it.each(['/wallet?payment=alipay&status=pending', '/ui-deployment'])(
    'retains the existing authorization guard behind alias %s',
    async (source) => {
      window.history.replaceState({}, '', source);
      renderApp();

      await waitFor(() => expect(window.location.pathname).toBe('/login'));
    },
  );

  it('routes a provider-plugin callback to its API without invoking the user OAuth callback', async () => {
    applyAuthBundle(admin);
    window.history.replaceState(
      {},
      '',
      '/oauth/plugin/provider-one/callback?code=one&state=bound-flow',
    );
    adapter.mockImplementation((config) =>
      Promise.resolve({
        config,
        data: {
          success: true,
          data: { channel_id: 23, step: { type: 'done' } },
        },
        status: 200,
        statusText: 'OK',
        headers: {},
      }),
    );
    vi.stubGlobal('BroadcastChannel', undefined);
    renderApp();

    await screen.findByText('You can close this tab.');
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(adapter.mock.calls[0][0].url).toBe(
      '/api/channel/plugin_login/callback',
    );
    expect(window.location.search).toBe('');
  });

  it('keeps a server-selected Classic root at root even when status reports next', async () => {
    const replace = vi.fn();
    const browserWindow = window;
    vi.stubGlobal(
      'window',
      new Proxy(browserWindow, {
        get(target, property): unknown {
          if (property === 'location')
            return { pathname: '/', search: '', hash: '', replace };
          return Reflect.get(target, property);
        },
      }),
    );
    renderApp(<PageLayout />);

    await waitFor(() => expect(adapter).toHaveBeenCalled());
    expect(replace).not.toHaveBeenCalled();
  });
});
