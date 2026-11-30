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

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  hasPermission,
  canAccessAdminPage,
} from '../../../lib/admin-permissions';
import { applyAuthBundle, clearAuth } from '../../../helpers/authSession';
import { AdminRoute } from '../../../helpers/auth';
import { UserContext } from '../../../context/User';
import UsersActions from '../../../components/table/users/UsersActions';
import { getUsersColumns } from '../../../components/table/users/UsersColumnDefs';
import CardTable from '../../../components/common/ui/CardTable';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import type { UserRow } from '../../../types/users-payments';

const i18n = createInstance();
await i18n.init({
  lng: 'en',
  resources: { en: { translation: {} } },
  keySeparator: false,
});
const viewer = {
  id: 2,
  role: 10,
  permissions: {
    admin_permissions: {
      user: { read: true, write: false },
      channel: { read: false, secret_view: true },
    },
  },
};

describe('Semi administrator capability controls', () => {
  it('uses the effective matrix and never grants missing or root-only permissions to administrators', () => {
    expect(canAccessAdminPage(viewer, 'user')).toBe(true);
    expect(canAccessAdminPage(viewer, 'channel')).toBe(false);
    expect(hasPermission(viewer, 'user', 'write')).toBe(false);
    expect(hasPermission(viewer, 'channel', 'secret_view')).toBe(false);
    expect(canAccessAdminPage({ role: 10 }, 'user')).toBe(false);
    expect(hasPermission({ ...viewer, role: 1 }, 'user', 'read')).toBe(false);
    expect(canAccessAdminPage({ role: 100 }, 'setting')).toBe(true);
  });

  it('blocks a forbidden deep link and reacts to an updated effective permission matrix', () => {
    applyAuthBundle({
      access_token: 'test',
      user: viewer,
      session: { sid: 'test' },
    });
    const app = (read: boolean) => (
      <UserContext.Provider
        value={[
          {
            user: {
              ...viewer,
              permissions: { admin_permissions: { user: { read } } },
            },
          },
          () => {},
        ]}
      >
        <MemoryRouter initialEntries={['/users']}>
          <Routes>
            <Route
              path='/users'
              element={
                <AdminRoute page='user'>
                  <div>Users page</div>
                </AdminRoute>
              }
            />
            <Route path='/forbidden' element={<div>Access denied</div>} />
          </Routes>
        </MemoryRouter>
      </UserContext.Provider>
    );
    const view = render(app(true));
    expect(screen.getByText('Users page')).toBeInTheDocument();
    view.rerender(app(false));
    expect(screen.getByText('Access denied')).toBeInTheDocument();
    clearAuth();
  });

  it('disables user writes and hides root-only role tools for a read-only administrator', () => {
    const row: UserRow = {
      id: 8,
      key: 8,
      username: 'customer',
      role: 1,
      status: 1,
      quota: 0,
      DeletedAt: null,
    };
    const noop = () => {};
    render(
      <I18nextProvider i18n={i18n}>
        <UserContext.Provider value={[{ user: viewer }, noop]}>
          <UsersActions setShowAddUser={noop} t={i18n.t} onManageRoles={noop} />
          <CardTable
            dataSource={[row]}
            rowKey='id'
            pagination={false}
            columns={getUsersColumns({
              t: i18n.t,
              setEditingUser: noop,
              setShowEditUser: noop,
              canWrite: false,
              canManageBilling: false,
              isRoot: false,
              viewerId: 2,
              showRolesModal: noop,
              showPromoteModal: noop,
              showDemoteModal: noop,
              showEnableDisableModal: noop,
              showDeleteModal: noop,
              showResetPasskeyModal: noop,
              showResetTwoFAModal: noop,
              showUserSubscriptionsModal: noop,
            }).filter((column) => column.dataIndex === 'operate')}
          />
        </UserContext.Provider>
      </I18nextProvider>,
    );
    expect(screen.getByRole('button', { name: '添加用户' })).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Administrator roles' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '编辑' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '禁用' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '提升' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '降级' })).toBeDisabled();
  });
});
