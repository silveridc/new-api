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
import { render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { UserProvider } from '../../../context/User';
import { API } from '../../../helpers/api';
import PersonalSetting from '../PersonalSetting';

const originalAdapter = API.defaults.adapter;
const originalRangeRect = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getBoundingClientRect',
);

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'zh-CN',
    fallbackLng: 'zh-CN',
    resources: { 'zh-CN': { translation: {} } },
  });
});

beforeEach(() => {
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(),
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  API.defaults.adapter = (config) => {
    let data: unknown;
    switch (config.url) {
      case '/api/status':
        data = { checkin_enabled: false };
        break;
      case '/api/user/self':
        data = {
          id: 1,
          username: 'layout-fixture',
          role: 10,
          setting: '{}',
          permissions: { sidebar_settings: false },
        };
        break;
      case '/api/user/passkey':
      case '/api/user/2fa/status':
        data = { enabled: false, locked: false };
        break;
      case '/api/user/oauth/bindings':
        data = [];
        break;
      case '/api/verify/methods':
        data = { methods: [] };
        break;
      case '/api/user/sessions':
        data = [
          {
            sid: 'fixture-session',
            current: true,
            login_method: 'passkey',
            ip: '192.0.2.1',
            user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0.0.0',
            created_at: 1795901400,
            last_active_at: 1795980600,
            expires_at: 1796067000,
          },
        ];
        break;
      case '/api/user/access_tokens':
        data = { items: [], legacy: null };
        break;
      case '/api/user/access_tokens/catalog':
        data = { groups: [], max_tokens: 10, default_expiry_days: 30 };
        break;
      default:
        throw new Error(`Unexpected layout fixture request: ${config.url}`);
    }
    return Promise.resolve({
      data: { success: true, data },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    });
  };
});

afterEach(() => {
  API.defaults.adapter = originalAdapter;
  vi.unstubAllGlobals();
  if (originalRangeRect) {
    Object.defineProperty(
      Range.prototype,
      'getBoundingClientRect',
      originalRangeRect,
    );
  } else {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  }
});

it('stacks login sessions below preferences instead of extending the taller notifications column', async () => {
  render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <UserProvider>
        <PersonalSetting />
      </UserProvider>
    </MemoryRouter>,
  );
  await screen.findByText('192.0.2.1');

  const preferences = screen.getByText('偏好设置').closest('.semi-card');
  const sessions = screen.getByText('登录会话').closest('.semi-card');
  const notifications = screen.getByText('其他设置').closest('.semi-card');
  expect(preferences).not.toBeNull();
  expect(sessions).not.toBeNull();
  expect(notifications).not.toBeNull();

  const accountColumn = preferences?.parentElement;
  expect(accountColumn).toHaveClass('flex', 'flex-col');
  expect(accountColumn?.contains(sessions)).toBe(true);
  expect(preferences?.nextElementSibling).toBe(sessions);
  expect(notifications?.parentElement).not.toBe(accountColumn);

  // The same DOM order is used when the responsive grid becomes one column.
  const grid = accountColumn?.parentElement;
  expect(grid).toHaveClass('grid', 'grid-cols-1', 'xl:grid-cols-2');
  expect(sessions?.compareDocumentPosition(notifications as Node)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );

  // Keep the many-column access-token table outside the two-column grid.
  const tokens = screen
    .getByText('访问令牌')
    .closest<HTMLDivElement>('.semi-card');
  expect(grid).not.toContainElement(tokens);
  expect(grid?.nextElementSibling).toContainElement(tokens);
});
