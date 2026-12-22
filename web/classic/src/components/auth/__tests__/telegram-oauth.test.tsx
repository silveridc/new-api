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
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { API } from '../../../helpers/api';
import { applyAuthBundle, clearAuth } from '../../../helpers/authSession';
import { StatusContext } from '../../../context/Status';
import { UserContext } from '../../../context/User';
import LoginForm from '../LoginForm';
import RegisterForm from '../RegisterForm';
import AccountManagement from '../../settings/personal/cards/AccountManagement';

const { verify } = vi.hoisted(() => ({ verify: vi.fn() }));
vi.mock('../../../helpers', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../helpers')>()),
  requestVerification: verify,
}));

const i18n = createInstance();
const originalAdapter = API.defaults.adapter;
const assign = vi.fn();
const requests: Array<{ url?: string; body: unknown; proof?: unknown }> = [];
const state = 'server-generated-state';
const authorizationUrl = `https://oauth.telegram.org/auth?client_id=123&response_type=code&state=${state}&code_challenge=server-challenge&code_challenge_method=S256`;
let returnedUrl = authorizationUrl;

beforeAll(async () => {
  await i18n
    .use(initReactI18next)
    .init({ lng: 'en', resources: {}, fallbackLng: false });
});

beforeEach(() => {
  requests.length = 0;
  returnedUrl = authorizationUrl;
  verify.mockResolvedValue({ proof_token: 'verified-binding-proof' });
  const location = window.location;
  vi.stubGlobal(
    'window',
    new Proxy(window, {
      get(target, property): unknown {
        if (property === 'location')
          return {
            origin: location.origin,
            search: '',
            pathname: '/',
            assign,
          };
        return Reflect.get(target, property);
      },
    }),
  );
  API.defaults.adapter = (config) => {
    requests.push({
      url: config.url,
      body:
        typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
      proof: config.headers.get('X-Security-Proof'),
    });
    const data =
      config.url === '/api/oauth/state'
        ? { flow_token: state, authorization_url: returnedUrl }
        : [];
    return Promise.resolve({
      config,
      data: { success: true, data },
      status: 200,
      statusText: 'OK',
      headers: {},
    });
  };
});

afterEach(() => {
  API.defaults.adapter = originalAdapter;
  clearAuth();
  vi.unstubAllGlobals();
});

function renderEntry(entry: 'login' | 'register' | 'bind', terms = false) {
  if (entry === 'bind') {
    applyAuthBundle({
      access_token: 'binding-fixture-access',
      user: { id: 7, role: 1 },
      session: { sid: 'binding-fixture-session' },
    });
  }
  const status = { telegram_oauth: true, user_agreement_enabled: terms };
  let content = entry === 'login' ? <LoginForm /> : <RegisterForm />;
  if (entry === 'bind')
    content = (
      <AccountManagement
        t={i18n.t}
        userState={{ user: { id: 7 } }}
        status={status}
        systemToken=''
        setShowEmailBindModal={vi.fn()}
        setShowWeChatBindModal={vi.fn()}
        generateAccessToken={vi.fn()}
        handleSystemTokenClick={vi.fn()}
        setShowChangePasswordModal={vi.fn()}
        setShowAccountDeleteModal={vi.fn()}
        passkeyStatus={{ enabled: false }}
        passkeySupported={false}
        passkeyRegisterLoading={false}
        passkeyDeleteLoading={false}
        onPasskeyRegister={vi.fn()}
        onPasskeyDelete={vi.fn()}
      />
    );
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <StatusContext value={[{ status }, vi.fn()]}>
          <UserContext value={[{ user: undefined }, vi.fn()]}>
            {content}
          </UserContext>
        </StatusContext>
      </MemoryRouter>
    </I18nextProvider>,
  );
}

describe('Telegram OAuth entry points', () => {
  it.each(['login', 'register'] as const)(
    '%s requests a server OAuth flow and uses its PKCE authorization URL',
    async (entry) => {
      const { container } = renderEntry(entry);
      fireEvent.click(
        screen.getByRole('button', { name: '使用 Telegram 继续' }),
      );
      await waitFor(() =>
        expect(assign).toHaveBeenCalledWith(authorizationUrl),
      );
      expect(
        requests.find((request) => request.url === '/api/oauth/state')?.body,
      ).toMatchObject({ provider: 'telegram', intent: 'login' });
      expect(
        requests.some((request) => request.url === '/api/user/auth/logout'),
      ).toBe(true);
      expect(
        requests.some((request) => request.url?.includes('/oauth/telegram/')),
      ).toBe(false);
      expect(container.querySelector('script')).toBeNull();
    },
  );

  it.each(['login', 'register'] as const)(
    '%s does not start Telegram authorization before required terms are accepted',
    (entry) => {
      renderEntry(entry, true);
      fireEvent.click(
        screen.getByRole('button', { name: '使用 Telegram 继续' }),
      );
      expect(requests).toHaveLength(0);
      expect(assign).not.toHaveBeenCalled();
    },
  );

  it('starts a bind flow only after collecting the provider-bound security proof', async () => {
    renderEntry('bind');
    const card = screen.getByText('Telegram').closest('.semi-card');
    const button = card?.querySelector('button');
    if (!button) throw new Error('Telegram bind button missing');
    fireEvent.click(button);
    await waitFor(() => expect(assign).toHaveBeenCalledWith(authorizationUrl));
    expect(verify).toHaveBeenCalledWith({
      scope: 'account.binding.bind',
      context: { provider: 'telegram' },
    });
    expect(
      requests.find((request) => request.url === '/api/oauth/state'),
    ).toMatchObject({
      body: { provider: 'telegram', intent: 'bind' },
      proof: 'verified-binding-proof',
    });
    expect(
      requests.some((request) => request.url === '/api/user/auth/logout'),
    ).toBe(false);
  });

  it('does not create a bind flow when verification is cancelled', async () => {
    verify.mockResolvedValue(null);
    renderEntry('bind');
    const button = screen
      .getByText('Telegram')
      .closest('.semi-card')
      ?.querySelector('button');
    if (!button) throw new Error('Telegram bind button missing');
    fireEvent.click(button);
    await waitFor(() => expect(verify).toHaveBeenCalled());
    expect(requests.some((request) => request.url === '/api/oauth/state')).toBe(
      false,
    );
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    'https://evil.example/auth',
    'http://oauth.telegram.org/auth',
    'https://oauth.telegram.org/auth?state=wrong',
    '',
  ])(
    'does not navigate to an invalid server authorization URL (%s)',
    async (url) => {
      returnedUrl = url;
      renderEntry('login');
      const button = screen.getByRole('button', { name: '使用 Telegram 继续' });
      fireEvent.click(button);
      await waitFor(() =>
        expect(
          requests.some((request) => request.url === '/api/oauth/state'),
        ).toBe(true),
      );
      await waitFor(() => expect(button).not.toBeDisabled());
      expect(assign).not.toHaveBeenCalled();
    },
  );
});
