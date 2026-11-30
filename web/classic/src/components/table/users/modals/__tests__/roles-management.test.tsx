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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { AxiosError, AxiosHeaders } from 'axios';
import { transport, calls } from '../../../../../services/__tests__/http';
import { applyAuthBundle } from '../../../../../helpers/authSession';
import SecureVerificationProvider from '../../../../common/SecureVerificationProvider';
import AdminRolesModal from '../AdminRolesModal';
import UserRolesModal from '../UserRolesModal';
import { isObject } from '../../../../../services/dto';
import {
  registerRequestVerificationHandler,
  unregisterRequestVerificationHandler,
} from '../../../../../helpers/secureApiCall';
import { saveAdminRole } from '../../../../../services/adminRoles';
import type { ManagedRole } from '../../../../../services/adminRoles';
import type { UserRow } from '../../../../../types/users-payments';
import type { RequestVerificationHandler } from '../../../../../helpers/secureApiCall';

const i18n = createInstance();
await i18n.init({
  lng: 'en',
  resources: { en: { translation: {} } },
  keySeparator: false,
  interpolation: { escapeValue: false },
});
const role = (key: string, enabled = true): ManagedRole => ({
  key,
  name: key,
  description: '',
  enabled,
  built_in: false,
  superuser: false,
  grants: { user: { read: true } },
});
const builtIn: ManagedRole = { ...role('admin'), built_in: true };
const target: UserRow = {
  id: 8,
  key: 8,
  username: 'operator',
  role: 10,
  status: 1,
  quota: 0,
  DeletedAt: null,
};
const catalog = {
  resources: [
    {
      resource: 'user',
      label_key: 'Users',
      actions: [
        {
          action: 'read',
          label_key: 'Read users',
          description_key: 'View users',
        },
        {
          action: 'write',
          label_key: 'Manage users',
          description_key: 'Modify users',
        },
      ],
    },
    {
      resource: 'channel',
      label_key: 'Channels',
      actions: [
        {
          action: 'secret_view',
          label_key: 'Full channel keys',
          description_key: 'Root only',
        },
      ],
    },
  ],
  roles: [builtIn],
};
const ok = (data: unknown = null) => ({ data: { success: true, data } });
const changed = vi.fn();
const closed = vi.fn();

function mount(element: React.ReactNode) {
  return render(
    <I18nextProvider i18n={i18n}>
      <SecureVerificationProvider>{element}</SecureVerificationProvider>
    </I18nextProvider>,
  );
}

beforeEach(() => {
  applyAuthBundle({
    access_token: 'test-access',
    user: { id: 1, role: 100 },
    session: { sid: 'test-session' },
  });
  transport.get.mockImplementation((config) => {
    if (config.url === '/api/authz/roles')
      return Promise.resolve(
        ok([
          builtIn,
          role('support'),
          role('finance'),
          role('inactive', false),
        ]),
      );
    if (config.url === '/api/authz/catalog')
      return Promise.resolve(ok(catalog));
    if (config.url === '/api/authz/users/8/roles')
      return Promise.resolve(ok({ managed: true, role_keys: [] }));
    if (config.url === '/api/verify/methods')
      return Promise.resolve(
        ok({ methods: [{ method: 'password', available: true }] }),
      );
    throw new Error('Unexpected GET: ' + config.url);
  });
  transport.post.mockImplementation((config) => {
    if (config.url === '/api/verify') {
      const body: unknown =
        typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      if (!isObject(body)) throw new Error('Invalid verification body');
      return Promise.resolve(
        ok({
          proof_token: 'test-proof',
          method: 'password',
          scope: body.scope,
          expires_at: 9999999999,
        }),
      );
    }
    return Promise.resolve(ok());
  });
  transport.put.mockResolvedValue(ok());
  transport.delete.mockResolvedValue(ok());
  changed.mockClear();
  closed.mockClear();
});

afterEach(() => {
  unregisterRequestVerificationHandler();
});

async function verify() {
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: '安全验证' });
  await user.type(
    within(dialog).getByPlaceholderText('请输入账号密码'),
    'test-only-password',
  );
  await user.click(within(dialog).getByRole('button', { name: /^验证$/ }));
}

describe('Semi administrator role management', () => {
  it('creates a custom role with only selected grants and a proof bound to the complete payload', async () => {
    const user = userEvent.setup();
    mount(<AdminRolesModal visible onClose={closed} onChanged={changed} />);
    await user.click(
      await screen.findByRole('button', { name: 'Create role' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Create role' });
    await user.type(within(dialog).getByLabelText('Role key'), 'viewer');
    await user.type(within(dialog).getByLabelText('名称'), 'Help desk');
    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Read users' }),
    );
    expect(
      within(dialog).getByRole('checkbox', { name: 'Manage users' }),
    ).not.toBeChecked();
    expect(
      within(dialog).queryByRole('checkbox', { name: 'Full channel keys' }),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '保存' }));
    expect(transport.post).not.toHaveBeenCalled();
    await verify();
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(calls.post).toHaveBeenCalledWith(
      '/api/verify',
      expect.objectContaining({
        scope: 'admin.authz.role.manage',
        context: {
          action: 'create',
          role_key: 'viewer',
          name: 'Help desk',
          description: '',
          enabled: true,
          permissions: ['user:read'],
        },
      }),
    );
    expect(calls.post).toHaveBeenCalledWith(
      '/api/authz/roles',
      {
        key: 'viewer',
        name: 'Help desk',
        description: '',
        grants: { user: { read: true } },
      },
      expect.objectContaining({
        singleUseAuthorization: true,
        headers: { 'X-Security-Proof': 'test-proof' },
      }),
    );
  });

  it('keeps built-in roles read-only and does not offer deletion', async () => {
    const user = userEvent.setup();
    mount(<AdminRolesModal visible onClose={closed} onChanged={changed} />);
    const row = (
      await screen.findByText('admin', { selector: '.break-all' })
    ).closest('tr');
    if (!row) throw new Error('Role row missing');
    expect(
      within(row).queryByRole('button', { name: '删除' }),
    ).not.toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'View role' }));
    const dialog = await screen.findByRole('dialog', { name: 'View role' });
    expect(within(dialog).getByLabelText('名称')).toBeDisabled();
    expect(
      within(dialog).queryByRole('button', { name: '保存' }),
    ).not.toBeInTheDocument();
  });

  it('assigns multiple roles and submits sorted keys after secure verification', async () => {
    const user = userEvent.setup();
    mount(
      <UserRolesModal user={target} onClose={closed} onChanged={changed} />,
    );
    await user.click(await screen.findByRole('checkbox', { name: 'support' }));
    await user.click(screen.getByRole('checkbox', { name: 'finance' }));
    expect(screen.getByRole('checkbox', { name: 'inactive' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '保存' }));
    await verify();
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(calls.put).toHaveBeenCalledWith(
      '/api/authz/users/8/roles',
      { managed: true, role_keys: ['finance', 'support'] },
      expect.objectContaining({ singleUseAuthorization: true }),
    );
    expect(calls.post).toHaveBeenCalledWith(
      '/api/verify',
      expect.objectContaining({
        context: {
          user_id: 8,
          managed: true,
          role_keys: ['finance', 'support'],
        },
      }),
    );
  });

  it('saves an empty managed assignment without restoring legacy administrator permissions', async () => {
    const user = userEvent.setup();
    mount(
      <UserRolesModal user={target} onClose={closed} onChanged={changed} />,
    );
    await screen.findByRole('checkbox', { name: 'support' });
    await user.click(screen.getByRole('button', { name: '保存' }));
    await verify();
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(calls.put).toHaveBeenCalledWith(
      '/api/authz/users/8/roles',
      { managed: true, role_keys: [] },
      expect.anything(),
    );
  });

  it('turns custom roles off using an explicit legacy assignment without sending stale selected keys', async () => {
    const user = userEvent.setup();
    mount(
      <UserRolesModal user={target} onClose={closed} onChanged={changed} />,
    );
    await user.click(await screen.findByRole('checkbox', { name: 'support' }));
    await user.click(screen.getByRole('switch', { name: 'Use custom roles' }));
    expect(
      screen.queryByRole('checkbox', { name: 'support' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '保存' }));
    await verify();
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(calls.put).toHaveBeenCalledWith(
      '/api/authz/users/8/roles',
      { managed: false, role_keys: [] },
      expect.anything(),
    );
  });

  it('cancels verification without saving and preserves the role selection draft', async () => {
    const user = userEvent.setup();
    mount(
      <UserRolesModal user={target} onClose={closed} onChanged={changed} />,
    );
    await user.click(await screen.findByRole('checkbox', { name: 'support' }));
    await user.click(screen.getByRole('button', { name: '保存' }));
    const dialog = await screen.findByRole('dialog', { name: '安全验证' });
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存' })).toBeEnabled(),
    );
    expect(screen.getByRole('checkbox', { name: 'support' })).toBeChecked();
    expect(transport.put).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
  });

  it('requires assigned disabled and missing roles to be removed before saving', async () => {
    transport.get.mockImplementation((config) => {
      if (config.url === '/api/authz/roles')
        return Promise.resolve(ok([role('inactive', false)]));
      return Promise.resolve(
        ok({ managed: true, role_keys: ['inactive', 'missing'] }),
      );
    });
    const user = userEvent.setup();
    mount(
      <UserRolesModal user={target} onClose={closed} onChanged={changed} />,
    );
    expect(
      await screen.findByRole('checkbox', { name: 'inactive' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'inactive' }));
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove missing' }));
    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled();
  });

  it('fails closed on loading errors and allows retrying', async () => {
    transport.get.mockRejectedValueOnce(new Error('Offline'));
    const user = userEvent.setup();
    mount(<AdminRolesModal visible onClose={closed} onChanged={changed} />);
    const retry = await screen.findByRole('button', { name: '重试' });
    expect(screen.getByRole('button', { name: 'Create role' })).toBeDisabled();
    await user.click(retry);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Create role' })).toBeEnabled(),
    );
  });

  it('edits and disables a custom role using a proof bound to its new name and status', async () => {
    const user = userEvent.setup();
    mount(<AdminRolesModal visible onClose={closed} onChanged={changed} />);
    const row = (
      await screen.findByText('support', { selector: '.break-all' })
    ).closest('tr');
    if (!row) throw new Error('Role row missing');
    await user.click(within(row).getByRole('button', { name: '编辑' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit role' });
    await user.clear(within(dialog).getByLabelText('名称'));
    await user.type(within(dialog).getByLabelText('名称'), 'Support readers');
    await user.click(within(dialog).getByRole('switch', { name: '已启用' }));
    await user.click(within(dialog).getByRole('button', { name: '保存' }));
    await verify();
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(calls.put).toHaveBeenCalledWith(
      '/api/authz/roles/support',
      {
        name: 'Support readers',
        description: '',
        enabled: false,
        grants: { user: { read: true } },
      },
      expect.objectContaining({ singleUseAuthorization: true }),
    );
    expect(calls.post).toHaveBeenCalledWith(
      '/api/verify',
      expect.objectContaining({
        context: {
          action: 'update',
          role_key: 'support',
          name: 'Support readers',
          description: '',
          enabled: false,
          permissions: ['user:read'],
        },
      }),
    );
  });

  it('requires confirmation and secure verification before deleting a custom role', async () => {
    const user = userEvent.setup();
    mount(<AdminRolesModal visible onClose={closed} onChanged={changed} />);
    const row = (
      await screen.findByText('support', { selector: '.break-all' })
    ).closest('tr');
    if (!row) throw new Error('Role row missing');
    await user.click(within(row).getByRole('button', { name: '删除' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete role support?',
    });
    expect(transport.delete).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: '删除' }));
    await verify();
    await waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(calls.delete).toHaveBeenCalledWith(
      '/api/authz/roles/support',
      expect.objectContaining({
        headers: { 'X-Security-Proof': 'test-proof' },
        singleUseAuthorization: true,
      }),
    );
    expect(calls.post).toHaveBeenCalledWith(
      '/api/verify',
      expect.objectContaining({
        context: { action: 'delete', role_key: 'support' },
      }),
    );
  });

  it('keeps the assignment draft open when a save returns a business failure', async () => {
    transport.put.mockResolvedValue({
      data: { success: false, message: 'Permission denied' },
    });
    const user = userEvent.setup();
    mount(
      <UserRolesModal user={target} onClose={closed} onChanged={changed} />,
    );
    await user.click(await screen.findByRole('checkbox', { name: 'support' }));
    await user.click(screen.getByRole('button', { name: '保存' }));
    await verify();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '保存' })).toBeEnabled(),
    );
    expect(screen.getByRole('checkbox', { name: 'support' })).toBeChecked();
    expect(transport.put).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
  });

  it('does not render management controls or fetch data for non-root viewers or root targets', () => {
    applyAuthBundle({
      access_token: 'test',
      user: { id: 2, role: 10 },
      session: { sid: 'test' },
    });
    const view = mount(
      <>
        <AdminRolesModal visible onClose={closed} onChanged={changed} />
        <UserRolesModal user={target} onClose={closed} onChanged={changed} />
      </>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(transport.get).not.toHaveBeenCalled();
    applyAuthBundle({
      access_token: 'test',
      user: { id: 1, role: 100 },
      session: { sid: 'test' },
    });
    view.rerender(
      <UserRolesModal
        user={{ ...target, role: 100 }}
        onClose={closed}
        onChanged={changed}
      />,
    );
    expect(transport.get).not.toHaveBeenCalled();
  });

  it('keeps the verified role payload immutable and never replays a proof-bearing 401', async () => {
    let release:
      | ((value: Awaited<ReturnType<RequestVerificationHandler>>) => void)
      | undefined;
    const handler: RequestVerificationHandler = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    registerRequestVerificationHandler(handler);
    const values = {
      key: 'viewer',
      name: 'Original',
      description: '',
      enabled: true,
      grants: { user: { read: true } },
    };
    transport.put.mockImplementation((config) =>
      Promise.reject(
        new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          config,
          data: { success: false },
          status: 401,
          statusText: 'Unauthorized',
          headers: new AxiosHeaders(),
        }),
      ),
    );
    const saving = saveAdminRole(values, false);
    const rejected = expect(saving).rejects.toThrow('Unauthorized');
    values.name = 'Changed';
    values.grants.user.read = false;
    if (!release) throw new Error('Verification was not requested');
    release({
      proof_token: 'proof-once',
      method: 'password',
      scope: 'admin.authz.role.manage',
      expires_at: 9999999999,
    });
    await rejected;
    expect(calls.put).toHaveBeenCalledWith(
      '/api/authz/roles/viewer',
      {
        name: 'Original',
        description: '',
        enabled: true,
        grants: { user: { read: true } },
      },
      expect.objectContaining({ singleUseAuthorization: true }),
    );
    expect(transport.put).toHaveBeenCalledOnce();
    unregisterRequestVerificationHandler(handler);
  });
});
