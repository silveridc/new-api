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
import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { calls as API, transport } from '../../../services/__tests__/http';
import { applyAuthBundle } from '../../../helpers/authSession';
import AuditPanel from '../AuditPanel';

const getUserMock = vi.fn<() => Promise<{ data: unknown }>>();
const getAuditLogsMock = vi.fn<() => Promise<{ data: unknown }>>();
const originalRangeRect = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getBoundingClientRect',
);

beforeAll(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    resources: {},
    interpolation: { escapeValue: false },
  });
});
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class implements ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => new DOMRect(0, 0, 100, 20),
  });
  applyAuthBundle({
    access_token: 'test-audit-access',
    user: {
      id: 1,
      role: 10,
      permissions: { admin_permissions: { audit: { read: true } } },
    },
    session: { sid: 'test-audit-session' },
  });
  transport.get.mockImplementation((config) => {
    if (config.url?.startsWith('/api/audit')) return getAuditLogsMock();
    if (config.url?.startsWith('/api/user/')) return getUserMock();
    throw new Error(`Unexpected request: ${config.url}`);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  if (originalRangeRect)
    Object.defineProperty(
      Range.prototype,
      'getBoundingClientRect',
      originalRangeRect,
    );
  else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
});

describe('AuditPanel usage-log layout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({
      data: {
        success: true,
        data: {
          id: 7,
          username: 'alice',
          display_name: 'Alice',
          email: 'alice@example.com',
          role: 1,
          status: 1,
          group: 'default',
          github_id: '12345',
          github_login: 'alice-github',
          quota: 500000,
          used_quota: 20000,
          request_count: 800,
        },
      },
    });
    getAuditLogsMock.mockResolvedValue({
      data: {
        success: true,
        data: {
          items: [
            {
              event_id: 'event-1',
              created_at: 1794701000,
              user_id: 7,
              username: 'alice',
              category: 'security',
              success: true,
              content: 'Account binding',
              other: {
                op: {
                  action: 'user.binding_bind',
                  params: { provider: 'oidc' },
                },
                admin_info: { auth_method: 'session' },
              },
            },
          ],
          total: 1,
        },
      },
    });
  });

  it('renders the responsive audit filters, selectable columns and shared pagination', async () => {
    render(<AuditPanel />);

    expect(await screen.findByText('Account binding')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('令牌标识')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('请求 ID')).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: '分类' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('columnheader', { name: '操作码' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: '方法' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '全部' })).toBeInTheDocument();
    expect(screen.getByText(/显示第/)).toBeInTheDocument();
    const table = screen.getByRole('treegrid');
    expect(table.closest('.semi-table-wrapper')).toHaveClass('rounded-xl');
    const actions = screen.getByRole('button', { name: '查询' }).parentElement;
    if (!actions) throw new Error('Search action group is missing');
    expect(actions).toHaveClass('w-full', 'sm:w-auto', 'flex-wrap');
    expect(actions.parentElement).toHaveClass('flex-col', 'sm:flex-row');
    expect(
      within(actions).getByRole('button', { name: '列设置' }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: '紧凑列表' }));
    expect(
      screen.getByRole('button', { name: '自适应列表' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '列设置' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('列设置');
  });

  it.each([false, true])(
    'opens full audit details directly with a bounded scrolling body (mobile=%s)',
    async (mobile) => {
      const matchMedia = window.matchMedia;
      const media = vi
        .spyOn(window, 'matchMedia')
        .mockImplementation((query) => ({
          ...matchMedia(query),
          matches: mobile && query === '(max-width: 767px)',
        }));
      try {
        render(<AuditPanel />);
        const trigger = await screen.findByRole(
          'button',
          { name: '审计详情' },
          { timeout: 3000 },
        );
        expect(trigger).toBeVisible();
        expect(
          screen.queryByRole('dialog', { name: '审计详情' }),
        ).not.toBeInTheDocument();
        if (mobile) {
          expect(
            screen.getByRole('button', { name: /^(?:chevron_down)?详情$/ }),
          ).toBeInTheDocument();
        } else {
          expect(
            screen.getByRole('row', { name: /Account binding/ }),
          ).toHaveAttribute('aria-expanded', 'false');
        }
        fireEvent.click(trigger);

        const dialog = await screen.findByRole('dialog', { name: '审计详情' });
        const eventId = within(dialog).getByText('event-1');
        const body = eventId.closest('.semi-modal-body');
        if (!(body instanceof HTMLElement))
          throw new Error('Audit dialog body is missing');
        expect(body).toHaveStyle({ overflowY: 'auto', overflowX: 'hidden' });
        expect(body.style.maxHeight).toBe('min(72dvh, 720px)');
        expect(within(dialog).getByText('alice (ID: 7)')).toBeVisible();
        expect(
          within(dialog).getByText('请求信息').closest('section'),
        ).toHaveClass('space-y-1.5');
      } finally {
        media.mockRestore();
      }
    },
  );

  it('uses personal audit records for administrators without audit read permission', async () => {
    applyAuthBundle({
      access_token: 'test-audit-access',
      user: { id: 1, role: 10, permissions: { admin_permissions: {} } },
      session: { sid: 'test-audit-session' },
    });
    render(<AuditPanel />);
    expect(await screen.findByText('Account binding')).toBeInTheDocument();
    expect(API.get).toHaveBeenCalledWith('/api/audit/self', expect.anything());
    expect(screen.queryByRole('tab', { name: '全部' })).not.toBeInTheDocument();
  });

  it('opens the audit actor profile with identity fields instead of billing statistics', async () => {
    render(<AuditPanel />);
    fireEvent.click(
      await screen.findByRole('button', { name: '用户信息 alice' }),
    );

    expect(await screen.findByText('alice@example.com')).toBeInTheDocument();
    expect(API.get).toHaveBeenCalledWith('/api/user/7', {
      skipErrorHandler: true,
    });
    expect(screen.getByText('@alice-github (12345)')).toBeInTheDocument();
    expect(screen.getByText('用户 ID')).toBeInTheDocument();
    for (const label of [
      '余额',
      '已用额度',
      '请求次数',
      '邀请码',
      '邀请人数',
    ]) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });

  it('retains the recorded actor identity when the account is unavailable', async () => {
    getUserMock.mockRejectedValueOnce(new Error('account not found'));
    render(<AuditPanel />);
    fireEvent.click(
      await screen.findByRole('button', { name: '用户信息 alice' }),
    );

    expect(
      await screen.findByText('Identity recorded in this audit event'),
    ).toBeInTheDocument();
    expect(screen.getByText('用户 ID')).toBeInTheDocument();
    expect(screen.queryByText('alice@example.com')).not.toBeInTheDocument();
  });
});
