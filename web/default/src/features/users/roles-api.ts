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
import type {
  AdminPermissionMatrix,
  PermissionRoleDef,
} from '@/lib/admin-permissions'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { RoleFormValues } from './lib/role-form'

export type ManagedRole = PermissionRoleDef & {
  description: string
  enabled: boolean
}
export interface RoleAssignment {
  managed: boolean
  role_keys: string[]
}

export const ROLE_QUERY_KEY = ['admin-roles'] as const
export const CATALOG_QUERY_KEY = ['admin-permission-catalog'] as const

export async function getAdminRoles(): Promise<ManagedRole[]> {
  const res = await api.get('/api/authz/roles')
  return requireServerSuccess(res.data).data
}

export async function saveAdminRole(
  values: RoleFormValues,
  create: boolean,
  proofToken: string
): Promise<void> {
  const config = {
    headers: { 'X-Security-Proof': proofToken },
    singleUseAuthorization: true,
  }
  const { key, ...update } = values
  let res
  if (create) {
    res = await api.post(
      '/api/authz/roles',
      {
        key,
        name: values.name,
        description: values.description,
        grants: values.grants,
      },
      config
    )
  } else {
    res = await api.put(
      `/api/authz/roles/${encodeURIComponent(key)}`,
      update,
      config
    )
  }
  requireServerSuccess(res.data)
}

export async function deleteAdminRole(
  key: string,
  proofToken: string
): Promise<void> {
  const res = await api.delete(`/api/authz/roles/${encodeURIComponent(key)}`, {
    headers: { 'X-Security-Proof': proofToken },
    singleUseAuthorization: true,
  })
  requireServerSuccess(res.data)
}

export async function getRoleAssignment(
  userId: number
): Promise<RoleAssignment> {
  const res = await api.get(`/api/authz/users/${userId}/roles`)
  return requireServerSuccess(res.data).data
}

export async function saveRoleAssignment(
  userId: number,
  assignment: RoleAssignment,
  proofToken: string
): Promise<void> {
  const res = await api.put(`/api/authz/users/${userId}/roles`, assignment, {
    headers: { 'X-Security-Proof': proofToken },
    singleUseAuthorization: true,
  })
  requireServerSuccess(res.data)
}

// Role grants start empty. The legacy administrator baseline must never be
// filled into a custom role or unselected permissions become implicit grants.
export const EMPTY_ROLE_GRANTS: AdminPermissionMatrix = {}
