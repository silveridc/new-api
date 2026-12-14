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

import type { ReactNode } from 'react';
import type { Vendor } from '../services/vendors';

export function isVendorDTO(value: unknown): value is Vendor {
  return (
    isDomainRecord(value) &&
    typeof value.id === 'number' &&
    ['name', 'description', 'icon', 'version'].every(
      (key) => value[key] === undefined || typeof value[key] === 'string',
    ) &&
    ['model_count', 'status', 'created_time', 'updated_time'].every(
      (key) => value[key] === undefined || typeof value[key] === 'number',
    )
  );
}

export function readUpstreamSyncResult(value: unknown) {
  const data = isDomainRecord(value) ? value : {};
  return {
    created_models:
      typeof data.created_models === 'number' ? data.created_models : 0,
    updated_models:
      typeof data.updated_models === 'number' ? data.updated_models : 0,
    created_vendors:
      typeof data.created_vendors === 'number' ? data.created_vendors : 0,
    skipped_models: Array.isArray(data.skipped_models)
      ? data.skipped_models
      : [],
  };
}

export type UserAgentMode = 'allowlist' | 'denylist';
export type RequestPolicyMode = UserAgentMode | 'off';
export type BlockedProtocol = 'completions' | 'messages' | 'responses';

export interface ModelRequestPolicy {
  user_agent_mode?: UserAgentMode;
  user_agent_keywords?: string[];
  blocked_protocols?: BlockedProtocol[];
  pseudo_non_stream?: boolean;
}

export interface ModelRequestPolicyFormValues {
  request_policy_mode: RequestPolicyMode;
  request_policy_keywords: string;
  request_policy_blocked_protocols: BlockedProtocol[];
  request_policy_pseudo_non_stream: boolean;
}

/** Management metadata (/api/models/), not the public pricing catalog. */
export interface ModelMetadataDTO {
  id: number;
  model_name: string;
  description?: string;
  icon?: string;
  tags?: string;
  vendor_id?: number;
  endpoints?: string;
  request_policy?: unknown;
  name_rule?: number;
  status?: number;
  sync_official?: number;
  created_time?: number;
  updated_time?: number;
  bound_channels?: { name: string; type: number }[];
  enable_groups?: string[];
  quota_types?: number[];
  matched_models?: string[];
  matched_count?: number;
}

export interface ModelMetadataRow extends ModelMetadataDTO {
  key: number;
}

export type EditingModel = Partial<ModelMetadataDTO>;

export interface ModelsFilterValues {
  searchKeyword: string;
  searchVendor: string;
}

export interface ModelMetadataPage {
  items: ModelMetadataDTO[];
  page?: number;
  total?: number;
  vendor_counts?: Record<string, number>;
}

export interface ModelFormValues extends ModelRequestPolicyFormValues {
  id?: number;
  model_name: string;
  description: string;
  icon: string;
  tags: string[];
  vendor_id?: number;
  vendor: string;
  vendor_icon: string;
  endpoints: string;
  name_rule?: number;
  status: boolean;
  sync_official: boolean;
  request_policy?: unknown;
}

export interface ModelMutationDTO extends Omit<
  ModelFormValues,
  | keyof ModelRequestPolicyFormValues
  | 'tags'
  | 'status'
  | 'sync_official'
  | 'request_policy'
> {
  tags: string;
  status: number;
  sync_official: number;
  request_policy?: ModelRequestPolicy;
}

export interface BatchDeleteModelsOptions {
  removeFromChannels?: boolean;
  removePricing?: boolean;
}

export type ModelAction = 'enable' | 'disable' | 'delete';
export type ConflictField =
  'description' | 'icon' | 'tags' | 'vendor' | 'name_rule' | 'status';

export interface UpstreamConflict {
  model_name: string;
  fields?: { field: string; local?: unknown; upstream?: unknown }[];
}

export interface UpstreamPreview {
  missing: unknown[];
  conflicts: UpstreamConflict[];
}

export interface UpstreamOverwrite {
  model_name: string;
  fields: ConflictField[];
}

export interface UpstreamSyncOptions {
  locale?: string;
}

export interface UpstreamOverwriteOptions extends UpstreamSyncOptions {
  overwrite?: UpstreamOverwrite[];
}

export interface PrefillGroupDTO {
  id: number;
  name: string;
  type: string;
  description?: string;
  items: unknown;
}

export type EditingPrefillGroup = Partial<PrefillGroupDTO>;

export interface PrefillGroupFormValues {
  id?: number;
  name: string;
  type: string;
  description: string;
  items: string | string[];
}

export interface VendorFormValues {
  id?: number;
  name: string;
  description: string;
  icon: string;
  status: boolean;
}

export interface TokenDTO {
  id: number;
  user_id?: number;
  key: string;
  name: string;
  status: number;
  created_time: number;
  accessed_time: number;
  expired_time: number;
  remain_quota: number;
  used_quota: number;
  unlimited_quota: boolean;
  model_limits_enabled: boolean;
  model_limits: string;
  allow_ips: string | null;
  group: string;
  cross_group_retry: boolean;
  auto_groups?: string[] | null;
  allow_user_quota_query?: boolean;
}

/** No additional presentation fields are currently added by the token list. */
export type TokenRow = TokenDTO;
export type EditingToken = Partial<TokenDTO>;
export type TokenAction = 'enable' | 'disable' | 'delete';
export type TokenCopyType = 'name+key' | 'key-only';

export interface TokensFilterValues {
  searchKeyword: string;
  searchToken: string;
}

export interface TokenPage {
  items?: TokenDTO[];
  total?: number;
  page?: number;
  page_size?: number;
}

export interface TokenFormValues {
  key_format?: string;
  key_length?: number;
  key_charset?: 'alphanumeric' | 'hex';
  id?: number;
  name: string;
  remain_quota: number | string;
  remain_amount: number | string;
  expired_time: number | string | Date;
  unlimited_quota: boolean;
  model_limits_enabled: boolean;
  model_limits: string[];
  allow_ips: string | null;
  group: string;
  cross_group_retry: boolean;
  tokenCount: number | string;
}

export interface TokenMutationDTO extends Omit<
  TokenFormValues,
  'model_limits' | 'tokenCount' | 'expired_time' | 'remain_quota'
> {
  auto_groups: string[];
  model_limits: string;
  expired_time: number;
  remain_quota: number;
}

export interface TokenGroupInfo {
  desc: string;
  ratio: number;
}

export interface TokenGroupOption {
  value: string;
  label: ReactNode;
  ratio?: number;
}

export interface TokenModelOption {
  label: ReactNode;
  value: string;
}

export interface TokenAutoGroupValue {
  mode: 'inherit' | 'custom';
  groups: string[];
}

export function isDomainRecord(
  value: unknown,
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Decode only the envelope; endpoint data remains untrusted until narrowed. */
export function readDomainResponse(value: unknown): {
  success: boolean;
  message: string;
  data: unknown;
} {
  if (!isDomainRecord(value)) throw new Error('Invalid API response');
  return {
    success: value.success === true,
    message: typeof value.message === 'string' ? value.message : '',
    data: value.data,
  };
}

export function domainErrorMessage(error: unknown): string | undefined {
  if (
    !isDomainRecord(error) ||
    !isDomainRecord(error.response) ||
    !isDomainRecord(error.response.data)
  )
    return undefined;
  return typeof error.response.data.message === 'string'
    ? error.response.data.message
    : undefined;
}

export function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => typeof item === 'string')
  );
}

export function isModelMetadataDTO(value: unknown): value is ModelMetadataDTO {
  if (
    !isDomainRecord(value) ||
    typeof value.id !== 'number' ||
    typeof value.model_name !== 'string'
  )
    return false;
  for (const field of ['description', 'icon', 'tags', 'endpoints']) {
    if (value[field] !== undefined && typeof value[field] !== 'string')
      return false;
  }
  for (const field of [
    'vendor_id',
    'name_rule',
    'status',
    'sync_official',
    'created_time',
    'updated_time',
    'matched_count',
  ]) {
    if (value[field] !== undefined && typeof value[field] !== 'number')
      return false;
  }
  for (const field of ['enable_groups', 'matched_models']) {
    if (value[field] !== undefined && !isStringArray(value[field]))
      return false;
  }
  if (
    value.quota_types !== undefined &&
    (!Array.isArray(value.quota_types) ||
      !value.quota_types.every((item: unknown) => typeof item === 'number'))
  )
    return false;
  if (
    value.bound_channels !== undefined &&
    (!Array.isArray(value.bound_channels) ||
      !value.bound_channels.every(
        (item: unknown) =>
          isDomainRecord(item) &&
          typeof item.name === 'string' &&
          typeof item.type === 'number',
      ))
  )
    return false;
  return true;
}

export function readModelMetadataPage(payload: unknown): ModelMetadataPage {
  const record = isDomainRecord(payload) ? payload : undefined;
  const source: unknown = record?.items || payload || [];
  const items = Array.isArray(source) ? source.filter(isModelMetadataDTO) : [];
  let vendorCounts: Record<string, number> | undefined;
  if (isDomainRecord(record?.vendor_counts)) {
    vendorCounts = {};
    for (const [id, count] of Object.entries(record.vendor_counts)) {
      if (typeof count === 'number') vendorCounts[id] = count;
    }
  }
  return {
    items,
    page: typeof record?.page === 'number' ? record.page : undefined,
    total: typeof record?.total === 'number' ? record.total : undefined,
    vendor_counts: vendorCounts,
  };
}

export function isPrefillGroupDTO(value: unknown): value is PrefillGroupDTO {
  return (
    isDomainRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.name === 'string' &&
    typeof value.type === 'string' &&
    (value.description === undefined || typeof value.description === 'string')
  );
}

export function readUpstreamPreview(value: unknown): UpstreamPreview {
  const data = isDomainRecord(value) ? value : undefined;
  const conflicts: UpstreamConflict[] = [];
  if (Array.isArray(data?.conflicts)) {
    for (const item of data.conflicts as unknown[]) {
      if (!isDomainRecord(item) || typeof item.model_name !== 'string')
        continue;
      const fields: NonNullable<UpstreamConflict['fields']> = [];
      if (Array.isArray(item.fields)) {
        for (const field of item.fields as unknown[]) {
          if (isDomainRecord(field) && typeof field.field === 'string')
            fields.push({
              field: field.field,
              local: field.local,
              upstream: field.upstream,
            });
        }
      }
      conflicts.push({ model_name: item.model_name, fields });
    }
  }
  return {
    missing: Array.isArray(data?.missing) ? data.missing : [],
    conflicts,
  };
}

export function isTokenDTO(value: unknown): value is TokenDTO {
  if (!isDomainRecord(value)) return false;
  for (const field of [
    'id',
    'status',
    'created_time',
    'accessed_time',
    'expired_time',
    'remain_quota',
    'used_quota',
  ]) {
    if (typeof value[field] !== 'number') return false;
  }
  for (const field of ['key', 'name', 'model_limits', 'group']) {
    if (typeof value[field] !== 'string') return false;
  }
  for (const field of [
    'unlimited_quota',
    'model_limits_enabled',
    'cross_group_retry',
  ]) {
    if (typeof value[field] !== 'boolean') return false;
  }
  return (
    (value.allow_ips === null || typeof value.allow_ips === 'string') &&
    (value.user_id === undefined || typeof value.user_id === 'number') &&
    (value.auto_groups == null || isStringArray(value.auto_groups)) &&
    (value.allow_user_quota_query === undefined ||
      typeof value.allow_user_quota_query === 'boolean')
  );
}

export function readTokenPage(value: unknown): TokenPage {
  if (!isDomainRecord(value)) throw new Error('Invalid token list');
  return {
    items: Array.isArray(value.items) ? value.items.filter(isTokenDTO) : [],
    total: typeof value.total === 'number' ? value.total : undefined,
    page: typeof value.page === 'number' ? value.page : undefined,
    page_size:
      typeof value.page_size === 'number' ? value.page_size : undefined,
  };
}

export function readTokenGroups(
  value: unknown,
): Record<string, TokenGroupInfo> {
  const groups: Record<string, TokenGroupInfo> = {};
  if (!isDomainRecord(value)) return groups;
  for (const [name, info] of Object.entries(value)) {
    if (
      isDomainRecord(info) &&
      typeof info.desc === 'string' &&
      typeof info.ratio === 'number'
    )
      groups[name] = { desc: info.desc, ratio: info.ratio };
  }
  return groups;
}
