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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { afterEach, expect, it, vi } from 'vitest'

import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import type { ManagedRole, RoleAssignment } from '../../roles-api'
import type { User } from '../../types'
import { AdminRolesDialog } from '../admin-roles-dialog'
import { UserRolesDialog } from '../user-roles-dialog'
import { UsersPrimaryButtons } from '../users-primary-buttons'
import { UsersProvider, useUsers } from '../users-provider'

const reader: ManagedRole = {
  key: 'billing-reader',
  name: 'Billing reader',
  description: 'View billing records',
  built_in: false,
  superuser: false,
  enabled: true,
  grants: { billing: { read: true } },
}
const operator: ManagedRole = {
  ...reader,
  key: 'channel-operator',
  name: 'Channel operator',
  description: '',
  grants: { channel: { read: true } },
}
const builtIn: ManagedRole = {
  key: 'admin',
  name: 'Administrator',
  description: '',
  built_in: true,
  superuser: false,
  enabled: true,
  grants: { billing: { read: true, write: true } },
}
const target: User = {
  id: 2,
  username: 'limited-admin',
  display_name: 'Limited admin',
  role: 10,
  status: 1,
  quota: 0,
  used_quota: 0,
  request_count: 0,
  group: 'default',
}
const clients: QueryClient[] = []

function AssignmentEntry() {
  const { setCurrentRow, setOpen } = useUsers()
  return (
    <Button
      onClick={() => {
        setCurrentRow(target)
        setOpen('assignment')
      }}
    >
      Assign test roles
    </Button>
  )
}

function renderRoles(
  options: {
    role?: number
    roles?: ManagedRole[]
    assignment?: RoleAssignment
  } = {}
) {
  useAuthStore
    .getState()
    .auth.setUser({ id: 1, username: 'operator', role: options.role ?? 100 })
  const get = vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    if (url === '/api/authz/roles') {
      return {
        data: {
          success: true,
          data: options.roles ?? [builtIn, reader, operator],
        },
      }
    }
    if (url === '/api/authz/catalog') {
      return {
        data: {
          success: true,
          data: {
            resources: [
              {
                resource: 'billing',
                label_key: 'Billing',
                actions: [
                  {
                    action: 'read',
                    label_key: 'Read billing',
                    description_key: 'Read billing records',
                  },
                  {
                    action: 'write',
                    label_key: 'Manage billing',
                    description_key: 'Manage billing records',
                  },
                ],
              },
              {
                resource: 'channel',
                label_key: 'Channels',
                actions: [
                  {
                    action: 'read',
                    label_key: 'Read channels',
                    description_key: 'View channels',
                  },
                  {
                    action: 'secret_view',
                    label_key: 'View channel keys',
                    description_key: 'View full channel keys',
                  },
                ],
              },
            ],
            roles: [builtIn],
          },
        },
      }
    }
    if (url === '/api/authz/users/2/roles') {
      return {
        data: {
          success: true,
          data: options.assignment ?? { managed: false, role_keys: [] },
        },
      }
    }
    if (url === '/api/verify/methods') {
      return {
        data: {
          success: true,
          data: {
            scope: (config?.params as { scope?: string } | undefined)?.scope,
            methods: [{ method: '2fa', available: true }],
            oauth_providers: [],
            password_encryption_enabled: false,
          },
        },
      }
    }
    throw new Error(`Unexpected GET ${url}`)
  })
  const post = vi
    .spyOn(api, 'post')
    .mockImplementation(async (url, body: unknown) => {
      if (url === '/api/verify') {
        const scope = (body as { scope: string }).scope
        return {
          data: {
            success: true,
            data: {
              proof_token: 'bound-proof',
              method: '2fa',
              scope,
              expires_at: Math.floor(Date.now() / 1000) + 60,
            },
          },
        }
      }
      return { data: { success: true } }
    })
  const put = vi
    .spyOn(api, 'put')
    .mockResolvedValue({ data: { success: true } })
  const remove = vi
    .spyOn(api, 'delete')
    .mockResolvedValue({ data: { success: true } })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  render(
    <QueryClientProvider client={client}>
      <UsersProvider>
        <UsersPrimaryButtons />
        <AssignmentEntry />
        <AdminRolesDialog />
        <UserRolesDialog />
      </UsersProvider>
    </QueryClientProvider>
  )
  return { get, post, put, remove, client }
}

async function verify() {
  await userEvent.type(
    await screen.findByLabelText('Authenticator code or backup code'),
    '123456'
  )
  await userEvent.click(screen.getByRole('button', { name: 'Verify' }))
}

async function openRoleEditor() {
  await userEvent.click(
    screen.getByRole('button', { name: 'Administrator roles' })
  )
  await userEvent.click(
    await screen.findByRole('button', { name: 'Create role' })
  )
  await userEvent.type(await screen.findByLabelText('Role key'), 'new-reader')
  await userEvent.type(
    screen.getByLabelText('Name', { exact: true }),
    'New reader'
  )
}

afterEach(() => {
  cleanup()
  for (const client of clients.splice(0)) client.clear()
  useAuthStore.getState().auth.reset()
  vi.restoreAllMocks()
})

it('root creates an explicitly selected grant after verification bound to the complete role snapshot', async () => {
  const { post } = renderRoles()
  await openRoleEditor()
  expect(screen.getByRole('button', { name: 'Read billing' })).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  expect(
    screen.queryByRole('button', { name: 'View channel keys' })
  ).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Read billing' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(post).not.toHaveBeenCalledWith(
    '/api/authz/roles',
    expect.anything(),
    expect.anything()
  )
  await verify()
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/authz/roles',
      {
        key: 'new-reader',
        name: 'New reader',
        description: '',
        grants: { billing: { read: true } },
      },
      expect.objectContaining({
        headers: { 'X-Security-Proof': 'bound-proof' },
        singleUseAuthorization: true,
      })
    )
  )
  expect(post).toHaveBeenCalledWith(
    '/api/verify',
    expect.objectContaining({
      scope: 'admin.authz.role.manage',
      context: {
        action: 'create',
        role_key: 'new-reader',
        name: 'New reader',
        description: '',
        enabled: true,
        permissions: ['billing:read'],
      },
    }),
    expect.anything()
  )
})

it('cancelling verification preserves the role draft and sends no mutation', async () => {
  const { post } = renderRoles()
  await openRoleEditor()
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await screen.findByLabelText('Authenticator code or backup code')
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(await screen.findByDisplayValue('new-reader')).toBeInTheDocument()
  expect(post).not.toHaveBeenCalled()
})

it('an invalid role key shows a field error without requesting verification', async () => {
  const { get, post } = renderRoles()
  await openRoleEditor()
  const key = screen.getByLabelText('Role key')
  await userEvent.clear(key)
  await userEvent.type(key, 'root')
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(key).toHaveAttribute('aria-invalid', 'true'))
  expect(get.mock.calls.some(([url]) => url === '/api/verify/methods')).toBe(
    false
  )
  expect(post).not.toHaveBeenCalled()
})

it('built-in roles can be inspected but have no mutation controls', async () => {
  const { post } = renderRoles()
  await userEvent.click(
    screen.getByRole('button', { name: 'Administrator roles' })
  )
  const row = await screen.findByRole('row', { name: /Administrator/ })
  expect(
    within(row).queryByRole('button', { name: 'Delete' })
  ).not.toBeInTheDocument()
  await userEvent.click(within(row).getByRole('button', { name: 'View role' }))
  expect(await screen.findByLabelText('Name', { exact: true })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Read billing' })).toBeDisabled()
  expect(
    screen.queryByRole('button', { name: 'Save changes' })
  ).not.toBeInTheDocument()
  expect(post).not.toHaveBeenCalled()
})

it('disabling a custom role verifies the disabled flag before updating it', async () => {
  const { post, put } = renderRoles()
  await userEvent.click(
    screen.getByRole('button', { name: 'Administrator roles' })
  )
  const row = await screen.findByRole('row', { name: /Billing reader/ })
  await userEvent.click(within(row).getByRole('button', { name: 'Edit' }))
  await userEvent.click(await screen.findByRole('switch', { name: 'Enabled' }))
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await verify()
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/authz/roles/billing-reader',
      expect.objectContaining({ enabled: false }),
      expect.objectContaining({ singleUseAuthorization: true })
    )
  )
  expect(post).toHaveBeenCalledWith(
    '/api/verify',
    expect.objectContaining({
      context: expect.objectContaining({
        action: 'update',
        role_key: reader.key,
        enabled: false,
      }),
    }),
    expect.anything()
  )
})

it('deleting a role requires confirmation and a proof bound to its key', async () => {
  const { post, remove } = renderRoles()
  await userEvent.click(
    screen.getByRole('button', { name: 'Administrator roles' })
  )
  const row = await screen.findByRole('row', { name: /Billing reader/ })
  await userEvent.click(within(row).getByRole('button', { name: 'Delete' }))
  expect(remove).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await verify()
  await waitFor(() =>
    expect(remove).toHaveBeenCalledWith(
      '/api/authz/roles/billing-reader',
      expect.objectContaining({
        headers: { 'X-Security-Proof': 'bound-proof' },
        singleUseAuthorization: true,
      })
    )
  )
  expect(post).toHaveBeenCalledWith(
    '/api/verify',
    expect.objectContaining({
      context: { action: 'delete', role_key: reader.key },
    }),
    expect.anything()
  )
})

it('root assigns multiple custom roles with sorted keys and bound verification', async () => {
  const { post, put } = renderRoles()
  await userEvent.click(
    screen.getByRole('button', { name: 'Assign test roles' })
  )
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Use custom roles' })
  )
  await userEvent.click(
    screen.getByRole('checkbox', { name: 'Channel operator' })
  )
  await userEvent.click(
    screen.getByRole('checkbox', { name: 'Billing reader' })
  )
  expect(
    screen.queryByRole('checkbox', { name: 'Administrator' })
  ).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(put).not.toHaveBeenCalled()
  await verify()
  const assignment = {
    managed: true,
    role_keys: ['billing-reader', 'channel-operator'],
  }
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/authz/users/2/roles',
      assignment,
      expect.objectContaining({ singleUseAuthorization: true })
    )
  )
  expect(post).toHaveBeenCalledWith(
    '/api/verify',
    expect.objectContaining({
      scope: 'admin.authz.assignment.manage',
      context: { user_id: 2, ...assignment },
    }),
    expect.anything()
  )
})

it('managed assignment with no roles remains managed', async () => {
  const { put } = renderRoles({
    assignment: { managed: true, role_keys: [reader.key] },
  })
  await userEvent.click(
    screen.getByRole('button', { name: 'Assign test roles' })
  )
  await userEvent.click(
    await screen.findByRole('checkbox', { name: 'Billing reader' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await verify()
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/authz/users/2/roles',
      { managed: true, role_keys: [] },
      expect.anything()
    )
  )
})

it('disabling managed mode sends an empty role list to restore the legacy baseline', async () => {
  const { put } = renderRoles({
    assignment: { managed: true, role_keys: [reader.key] },
  })
  await userEvent.click(
    screen.getByRole('button', { name: 'Assign test roles' })
  )
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Use custom roles' })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await verify()
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(
      '/api/authz/users/2/roles',
      { managed: false, role_keys: [] },
      expect.anything()
    )
  )
})

it('disabled assigned roles must be removed before any assignment mutation', async () => {
  const { get, put } = renderRoles({
    roles: [{ ...reader, enabled: false }],
    assignment: { managed: true, role_keys: [reader.key] },
  })
  await userEvent.click(
    screen.getByRole('button', { name: 'Assign test roles' })
  )
  const choice = await screen.findByRole('checkbox', { name: 'Billing reader' })
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(get.mock.calls.some(([url]) => url === '/api/verify/methods')).toBe(
    false
  )
  expect(put).not.toHaveBeenCalled()
  await userEvent.click(choice)
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await verify()
  await waitFor(() => expect(put).toHaveBeenCalled())
})

it('ordinary administrators never request role management data or see root-only entry points', async () => {
  const { get } = renderRoles({ role: 10 })
  expect(
    screen.queryByRole('button', { name: 'Administrator roles' })
  ).not.toBeInTheDocument()
  await userEvent.click(
    screen.getByRole('button', { name: 'Assign test roles' })
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(get).not.toHaveBeenCalled()
})

it('role-loading errors offer retry without enabling creation with an empty catalog', async () => {
  const { get } = renderRoles()
  get.mockRejectedValueOnce(new Error('network unavailable'))
  await userEvent.click(
    screen.getByRole('button', { name: 'Administrator roles' })
  )
  const retry = await screen.findByRole('button', { name: 'Retry' })
  expect(screen.getByRole('button', { name: 'Create role' })).toBeDisabled()
  await userEvent.click(retry)
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Create role' })).toBeEnabled()
  )
})

it('HTTP 409 role failure keeps the draft open and requires a fresh verification on retry', async () => {
  const { post } = renderRoles()
  const original = post.getMockImplementation()
  if (!original) throw new Error('Expected the API mock to be initialized')
  post.mockImplementation(async (url, body, config) => {
    if (url === '/api/authz/roles') {
      const error = new AxiosError('Conflict')
      error.response = {
        status: 409,
        statusText: 'Conflict',
        headers: {},
        config: {} as never,
        data: {
          success: false,
          message: 'The authorization change was rejected.',
        },
      }
      throw error
    }
    return original(url, body, config)
  })
  await openRoleEditor()
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await verify()
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  )
  expect(screen.getByDisplayValue('new-reader')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await screen.findByLabelText('Authenticator code or backup code')
  await act(async () => {
    expect(
      post.mock.calls.filter(([url]) => url === '/api/authz/roles')
    ).toHaveLength(1)
  })
})
