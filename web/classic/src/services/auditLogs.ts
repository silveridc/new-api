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
import {
  isObject,
  isString,
  isNumber,
  isBoolean,
  optional,
  isList,
  serverMessage,
  serviceText,
} from './dto';

export type AuditScope = 'all' | 'self';
export interface AuditQuery {
  p?: number;
  page_size?: number;
  start_timestamp?: number;
  end_timestamp?: number;
  success?: string;
  category?: string;
  token_ref?: string;
  exclude_token_ref?: string;
  username?: string;
  request_id?: string;
}
export interface AuditFormValues extends AuditQuery {
  dateRange?: (Date | string | number | null)[] | null;
}
/** model.AuditLog. Action-specific metadata is intentionally open JSON. */
export interface AuditLogEntry {
  id?: number;
  event_id?: string;
  user_id?: number;
  username?: string;
  actor_role?: number;
  created_at?: number;
  category?: string;
  action?: string;
  token_ref?: string;
  auth_method?: string;
  ip?: string;
  user_agent?: string;
  method?: string;
  route?: string;
  status?: number;
  success?: boolean;
  request_id?: string;
  content?: string;
  other?: unknown;
}
export interface AuditPage {
  items: AuditLogEntry[];
  total: number;
  page?: number;
  page_size?: number;
}
export class AuditLogError extends Error {
  status?: number;
}
export interface AuditRequestInfo {
  method?: string;
  route?: string;
  path?: string;
  status?: number;
  success?: boolean;
}
export interface AuditDetails {
  action: string;
  summary: string;
  actor: string;
  targetUser: string;
  actorRole: string;
  authentication: string;
  paramsFields: { label: string; value: unknown }[];
  auditInfo: AuditRequestInfo | null;
  extra: Record<string, unknown> & {
    admin_info?: Record<string, unknown>;
    root_info?: Record<string, unknown>;
  };
  metadataUnavailable: boolean;
}
function isAuditEntry(value: unknown): value is AuditLogEntry {
  if (!isObject(value)) return false;
  return (
    ['id', 'user_id', 'actor_role', 'created_at', 'status'].every((key) =>
      optional(value[key], isNumber),
    ) &&
    [
      'event_id',
      'username',
      'category',
      'action',
      'token_ref',
      'auth_method',
      'ip',
      'user_agent',
      'method',
      'route',
      'request_id',
      'content',
    ].every((key) => optional(value[key], isString)) &&
    optional(value.success, isBoolean)
  );
}
function isAuditInfo(value: unknown): value is AuditRequestInfo {
  return (
    isObject(value) &&
    optional(value.method, isString) &&
    optional(value.route, isString) &&
    optional(value.path, isString) &&
    optional(value.status, isNumber) &&
    optional(value.success, isBoolean)
  );
}
function auditText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export const AUDIT_CATEGORIES = [
  { value: 'login', label: '登录' },
  { value: 'security', label: '账户安全' },
  { value: 'operation', label: '操作审计' },
  { value: 'access_token', label: '访问令牌' },
];
export const DEFAULT_AUDIT_PAGE_SIZE = 100;

/** Empty filters and UI sentinels are omitted; timestamps remain seconds. */
export function buildAuditQueryParams(filters: AuditQuery = {}): AuditQuery {
  const params: AuditQuery = {
    p: filters.p && filters.p > 0 ? filters.p : 1,
    page_size:
      filters.page_size && filters.page_size > 0
        ? filters.page_size
        : DEFAULT_AUDIT_PAGE_SIZE,
  };
  const fields = {
    start_timestamp: filters.start_timestamp,
    end_timestamp: filters.end_timestamp,
    success: filters.success,
    category: filters.category,
    token_ref: filters.token_ref,
    exclude_token_ref: filters.exclude_token_ref,
    username: filters.username,
    request_id: filters.request_id,
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null || value === '') continue;
    if ((key === 'success' || key === 'category') && value === 'all') continue;
    Object.assign(params, { [key]: value });
  }
  return params;
}
export function auditFormValuesToQuery(
  values: AuditFormValues = {},
): AuditQuery {
  const dateRange = Array.isArray(values.dateRange) ? values.dateRange : [];
  const start = dateRange[0] ? new Date(dateRange[0]).getTime() : NaN;
  const end = dateRange[1] ? new Date(dateRange[1]).getTime() : NaN;
  return buildAuditQueryParams({
    ...values,
    start_timestamp: Number.isFinite(start)
      ? Math.floor(start / 1000)
      : undefined,
    end_timestamp: Number.isFinite(end) ? Math.floor(end / 1000) : undefined,
  });
}

/** PageInfo is nested in data. Preserve the HTTP status for all -> self fallback. */
export async function getAuditLogs(
  scope: AuditScope,
  params?: AuditQuery,
): Promise<AuditPage> {
  const url = scope === 'all' ? '/api/audit' : '/api/audit/self';
  let response;
  try {
    response = await API.get(url, { params });
  } catch (requestError) {
    const failure = isObject(requestError) ? requestError : {};
    const errorResponse = isObject(failure.response) ? failure.response : {};
    const body = isObject(errorResponse.data) ? errorResponse.data : {};
    const wrapped = new AuditLogError(
      serverMessage(body.message || failure.message, '审计记录加载失败'),
    );
    wrapped.status = isNumber(errorResponse.status)
      ? errorResponse.status
      : undefined;
    throw wrapped;
  }
  const payload = response.data;
  if (
    !isObject(payload) ||
    payload.success !== true ||
    !isObject(payload.data)
  ) {
    throw new Error(
      serverMessage(
        isObject(payload) ? payload.message : undefined,
        '审计记录加载失败',
      ),
    );
  }
  const page = payload.data;
  if (
    !(page.total == null || isNumber(page.total)) ||
    !optional(page.page, isNumber) ||
    !optional(page.page_size, isNumber)
  )
    throw new Error('审计记录加载失败');
  const items: unknown = Array.isArray(page.items) ? page.items : [];
  if (!isList(items, isAuditEntry)) throw new Error('审计记录加载失败');
  return {
    items,
    total: page.total ?? 0,
    page: page.page,
    page_size: page.page_size,
  };
}

const AUDIT_ROLE_NAMES: Record<string, string> = {
  1: '普通用户',
  10: '管理员',
  100: '超级管理员',
};
export function auditRoleName(role: unknown): string {
  return AUDIT_ROLE_NAMES[String(role)] || serviceText(role ?? '');
}

/** Keep all admin/root extension fields, including billing and plugin metadata. */
export function buildAuditDetails(entry: AuditLogEntry = {}): AuditDetails {
  const metadata = isObject(entry.other) ? entry.other : {};
  const op = isObject(metadata.op) ? metadata.op : null;
  const opParams = isObject(op?.params) ? { ...op.params } : {};
  const admin = isObject(metadata.admin_info) ? metadata.admin_info : null;
  const auditInfo = isAuditInfo(metadata.audit_info)
    ? metadata.audit_info
    : null;
  const rootInfo = isObject(metadata.root_info) ? metadata.root_info : null;
  const actorName = auditText(admin?.admin_username) || entry.username || '';
  const actorId = admin?.admin_id ?? entry.user_id;
  let actor = actorName;
  if (actorId !== undefined && actorId !== null && actorId !== '')
    actor = actorName
      ? `${actorName} (ID: ${serviceText(actorId)})`
      : `ID: ${serviceText(actorId)}`;
  const adminExtra: Record<string, unknown> = {};
  if (admin) {
    for (const [key, value] of Object.entries(admin)) {
      if (
        !['admin_id', 'admin_username', 'admin_role', 'auth_method'].includes(
          key,
        )
      )
        adminExtra[key] = value;
    }
  }
  const fields = Object.entries(opParams)
    .filter(([key]) => !['id', 'name', 'username'].includes(key))
    .map(([key, value]) => ({ label: key, value }));
  const extra: AuditDetails['extra'] = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (!['op', 'admin_info', 'audit_info', 'root_info'].includes(key))
      extra[key] = value;
  }
  if (rootInfo) extra.root_info = rootInfo;
  if (Object.keys(adminExtra).length) extra.admin_info = adminExtra;
  const targetId = opParams.target_user_id;
  let targetUser = '';
  if (targetId !== undefined && targetId !== null && targetId !== '')
    targetUser = opParams.username
      ? `${serviceText(opParams.username)} (ID: ${serviceText(targetId)})`
      : `ID: ${serviceText(targetId)}`;
  return {
    action: auditText(op?.action) || entry.action || '',
    summary: entry.content || auditText(op?.action) || entry.action || '',
    actor,
    targetUser,
    actorRole: AUDIT_ROLE_NAMES[String(entry.actor_role)] || '',
    authentication: auditText(admin?.auth_method) || entry.auth_method || '',
    paramsFields: fields,
    auditInfo,
    extra,
    metadataUnavailable:
      !op && !admin && !auditInfo && Object.keys(extra).length === 0,
  };
}

export function describeAuditTaskPlugin(
  entry: AuditLogEntry = {},
): { key: string; name: string; version: string; platform: string } | null {
  const metadata = isObject(entry.other) ? entry.other : {};
  const admin = isObject(metadata.admin_info) ? metadata.admin_info : null;
  const root = isObject(metadata.root_info) ? metadata.root_info : null;
  const plugin = admin?.task_plugin || root?.task_plugin || null;
  if (!isObject(plugin)) return null;
  return {
    key: auditText(plugin.key),
    name: auditText(plugin.name ?? plugin.key),
    version: auditText(plugin.version),
    platform: auditText(plugin.platform ?? plugin.name ?? plugin.key),
  };
}

/** List metadata accepts both structured AuditOther and legacy JSON text. */
export function getAuditListFields(entry: AuditLogEntry = {}) {
  let raw: unknown = entry.other;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const metadata = isObject(raw) ? raw : {};
  const op = isObject(metadata.op) ? metadata.op : {};
  const params = isObject(op.params) ? op.params : {};
  const admin = isObject(metadata.admin_info) ? metadata.admin_info : {};
  const auditInfo = isObject(metadata.audit_info) ? metadata.audit_info : {};
  const pick = (...keys: string[]): string | number => {
    for (const key of keys) {
      const value = params[key];
      if (
        (typeof value === 'string' && value !== '') ||
        typeof value === 'number'
      )
        return value;
    }
    return '';
  };
  return {
    action: auditText(op.action) || entry.action || '',
    targetUserId: pick('target_user_id', 'user_id'),
    verificationMethod:
      pick('verification_method') ||
      auditText(admin.auth_method) ||
      entry.auth_method ||
      '',
    loginMethod: auditText(metadata.login_method) || pick('method') || '',
    provider: pick('provider'),
    providerUserId: pick('provider_user_id'),
    providerUsername: pick('provider_username'),
    userAgent: auditText(metadata.user_agent) || entry.user_agent || '',
    requestMethod: auditText(auditInfo.method) || entry.method || '',
    requestRoute:
      auditText(auditInfo.route) ||
      auditText(auditInfo.path) ||
      entry.route ||
      '',
    status:
      (isNumber(auditInfo.status) ? auditInfo.status : 0) || entry.status || '',
    success:
      typeof auditInfo.success === 'boolean'
        ? auditInfo.success
        : entry.success,
  };
}
