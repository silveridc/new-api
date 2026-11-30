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

import { API } from '../helpers/api-client';
import { requestVerification } from '../helpers/secureApiCall';
import { securityProofConfig } from '../components/table/users/userSecurity';
import { permissionMatrixToScopes } from '../lib/admin-permissions';
import type {
  AdminPermissionMatrix,
  PermissionCatalog,
  PermissionRoleDef,
} from '../lib/admin-permissions';
import {
  isPermissionCatalog,
  isPermissionMatrix,
} from '../types/users-payments';
import { isObject, isList, isString, serviceData } from './dto';

export interface ManagedRole extends PermissionRoleDef {
  description: string;
  enabled: boolean;
}
export interface RoleAssignment {
  managed: boolean;
  role_keys: string[];
}
export interface RoleValues {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  grants: AdminPermissionMatrix;
}

function isManagedRole(value: unknown): value is ManagedRole {
  return (
    isObject(value) &&
    isString(value.key) &&
    isString(value.name) &&
    isString(value.description) &&
    typeof value.built_in === 'boolean' &&
    typeof value.superuser === 'boolean' &&
    typeof value.enabled === 'boolean' &&
    isPermissionMatrix(value.grants)
  );
}

export async function getAdminRoles(): Promise<ManagedRole[]> {
  const data = serviceData(
    await API.get('/api/authz/roles', { skipErrorHandler: true }),
    'Operation failed',
  );
  if (!isList(data, isManagedRole)) throw new Error('Operation failed');
  return data;
}

export async function getPermissionCatalog(): Promise<PermissionCatalog> {
  const data = serviceData(
    await API.get('/api/authz/catalog', { skipErrorHandler: true }),
    'Operation failed',
  );
  if (!isPermissionCatalog(data)) throw new Error('Operation failed');
  return data;
}

export async function getRoleAssignment(
  userId: number,
): Promise<RoleAssignment> {
  const data = serviceData(
    await API.get('/api/authz/users/' + userId + '/roles', {
      skipErrorHandler: true,
    }),
    'Operation failed',
  );
  if (
    !isObject(data) ||
    typeof data.managed !== 'boolean' ||
    !isList(data.role_keys, isString)
  )
    throw new Error('Operation failed');
  return { managed: data.managed, role_keys: data.role_keys };
}

// Keep a private payload snapshot while the global verification modal is open.
// No saved proof is reused, including after a failed request or cancellation.
export async function saveAdminRole(
  values: RoleValues,
  create: boolean,
): Promise<boolean> {
  const snapshot: RoleValues = {
    key: values.key.trim(),
    name: values.name.trim(),
    description: values.description.trim(),
    enabled: values.enabled,
    grants: Object.fromEntries(
      Object.entries(values.grants).map(([key, actions]) => [
        key,
        { ...actions },
      ]),
    ),
  };
  const proof = await requestVerification({
    scope: 'admin.authz.role.manage',
    context: {
      action: create ? 'create' : 'update',
      role_key: snapshot.key,
      name: snapshot.name,
      description: snapshot.description,
      enabled: snapshot.enabled,
      permissions: permissionMatrixToScopes(snapshot.grants),
    },
  });
  const config = securityProofConfig(proof);
  if (!config) return false;
  const { key, ...update } = snapshot;
  const response = create
    ? await API.post(
        '/api/authz/roles',
        {
          key,
          name: snapshot.name,
          description: snapshot.description,
          grants: snapshot.grants,
        },
        { ...config, skipErrorHandler: true },
      )
    : await API.put('/api/authz/roles/' + encodeURIComponent(key), update, {
        ...config,
        skipErrorHandler: true,
      });
  serviceData(response, 'Operation failed');
  return true;
}

export async function deleteAdminRole(key: string): Promise<boolean> {
  const proof = await requestVerification({
    scope: 'admin.authz.role.manage',
    context: { action: 'delete', role_key: key },
  });
  const config = securityProofConfig(proof);
  if (!config) return false;
  serviceData(
    await API.delete('/api/authz/roles/' + encodeURIComponent(key), {
      ...config,
      skipErrorHandler: true,
    }),
    'Operation failed',
  );
  return true;
}

export async function saveRoleAssignment(
  userId: number,
  assignment: RoleAssignment,
): Promise<boolean> {
  const snapshot = {
    managed: assignment.managed,
    role_keys: assignment.managed ? [...assignment.role_keys].sort() : [],
  };
  const proof = await requestVerification({
    scope: 'admin.authz.assignment.manage',
    context: {
      user_id: userId,
      ...snapshot,
      role_keys: [...snapshot.role_keys],
    },
  });
  const config = securityProofConfig(proof);
  if (!config) return false;
  serviceData(
    await API.put('/api/authz/users/' + userId + '/roles', snapshot, {
      ...config,
      skipErrorHandler: true,
    }),
    'Operation failed',
  );
  return true;
}
