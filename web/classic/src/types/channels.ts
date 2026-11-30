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

import type { TagProps } from '@douyinfe/semi-ui/lib/es/tag';
import type { FileItem } from '@douyinfe/semi-ui/lib/es/upload/interface';
import type { ReactNode } from 'react';
import {
  isBoolean,
  isList,
  isNumber,
  isObject,
  isString,
  optional,
  serviceText,
} from '../services/dto';

export type JsonValue =
  null | boolean | number | string | JsonValue[] | JsonObject;
export interface JsonObject {
  [key: string]: JsonValue | undefined;
}
export function isJsonValue(value: unknown): value is JsonValue {
  return (
    value === null ||
    isString(value) ||
    isNumber(value) ||
    isBoolean(value) ||
    isList(value, isJsonValue) ||
    (isObject(value) && Object.values(value).every(isJsonValue))
  );
}
export function isJsonObject(value: unknown): value is JsonObject {
  return isObject(value) && Object.values(value).every(isJsonValue);
}
/** JSON.parse is deliberately confined to this untrusted JSON boundary. */
export function parseChannelJson(raw: string | null | undefined): JsonValue {
  const value: unknown = JSON.parse(String(raw));
  if (!isJsonValue(value)) throw new Error('Invalid JSON value');
  return value;
}
export function channelErrorMessage(error: unknown): string {
  const failure = isObject(error) ? error : {};
  const response = isObject(failure.response) ? failure.response : {};
  const body = isObject(response.data) ? response.data : {};
  return serviceText(body.message || failure.message);
}
export type ChannelResponse<T> =
  | { success: true; data: T; message?: string }
  | { success: false; data?: undefined; message?: string };
export function channelResponse<T>(
  body: unknown,
  guard: (value: unknown) => value is T,
): ChannelResponse<T> {
  if (!isObject(body)) throw new Error('Invalid channel response');
  const message =
    body.message === undefined ? undefined : serviceText(body.message);
  if (!body.success) return { success: false, message };
  if (!guard(body.data)) throw new Error('Invalid channel response');
  return { success: true, data: body.data, message };
}
export function channelEnvelope(body: unknown): {
  success: boolean;
  data?: unknown;
  message?: string;
} {
  if (!isObject(body)) throw new Error('Invalid channel response');
  return {
    ...body,
    success: !!body.success,
    message: body.message === undefined ? undefined : serviceText(body.message),
  };
}
export interface ChannelInfo {
  is_multi_key: boolean;
  multi_key_size?: number;
  multi_key_mode?: string;
  multi_key_status_list?: Record<string, number> | null;
  multi_key_disabled_reason?: Record<string, string> | null;
  multi_key_disabled_time?: Record<string, number> | null;
  multi_key_polling_index?: number;
}
/** Wire representation: nullable pointers are not UI form values. */
export interface ChannelDto {
  id: number;
  type: number;
  name: string;
  status: number;
  models: string;
  group: string;
  used_quota: number;
  response_time: number;
  key?: string;
  openai_organization?: string | null;
  test_model?: string | null;
  weight?: number | null;
  priority?: number | null;
  created_time?: number;
  test_time?: number;
  base_url?: string | null;
  other?: string;
  balance?: number;
  balance_updated_time?: number;
  model_mapping?: string | null;
  max_input_tokens?: number | null;
  status_code_mapping?: string | null;
  auto_ban?: number | null;
  other_info?: string;
  tag?: string | null;
  setting?: string | JsonObject | null;
  param_override?: string | null;
  header_override?: string | null;
  remark?: string | null;
  channel_info?: ChannelInfo;
  settings?: string;
}
export interface UpstreamUpdateMeta {
  enabled: boolean;
  pendingAddModels: string[];
  pendingRemoveModels: string[];
}
export interface ChannelRow extends ChannelDto {
  key: string;
  children?: undefined;
  upstreamUpdateMeta?: UpstreamUpdateMeta;
}
/** A tag has a string identity and mixed priority/weight display, never a channel id. */
export interface AggregateTagRow {
  key: string;
  id: string;
  tag: string;
  name: string;
  group: string;
  used_quota: number;
  response_time: number;
  priority: number | '' | null | undefined;
  weight: number | '' | null | undefined;
  children: ChannelRow[];
  status?: number;
  type?: undefined;
  models?: undefined;
  channel_info?: undefined;
  other_info?: undefined;
  remark?: undefined;
  setting?: undefined;
  settings?: undefined;
  upstreamUpdateMeta?: undefined;
  balance?: undefined;
}
export type ChannelTableRow = ChannelRow | AggregateTagRow;
export type EditingChannel = Partial<ChannelDto>;
export interface ChannelPage {
  items: ChannelDto[];
  total: number;
  type_counts?: Record<string, number>;
}
export function isChannelInfo(value: unknown): value is ChannelInfo {
  return (
    isObject(value) &&
    isBoolean(value.is_multi_key) &&
    optional(value.multi_key_size, isNumber) &&
    optional(value.multi_key_mode, isString) &&
    optional(value.multi_key_polling_index, isNumber) &&
    ['multi_key_status_list', 'multi_key_disabled_time'].every(
      (key) =>
        value[key] == null ||
        (isObject(value[key]) && Object.values(value[key]).every(isNumber)),
    ) &&
    (value.multi_key_disabled_reason == null ||
      (isObject(value.multi_key_disabled_reason) &&
        Object.values(value.multi_key_disabled_reason).every(isString)))
  );
}
export function isChannel(value: unknown): value is ChannelDto {
  return (
    isObject(value) &&
    ['id', 'type', 'status', 'used_quota', 'response_time'].every((key) =>
      isNumber(value[key]),
    ) &&
    ['name', 'models', 'group'].every((key) => isString(value[key])) &&
    ['key', 'other', 'other_info', 'settings'].every((key) =>
      optional(value[key], isString),
    ) &&
    ['balance', 'balance_updated_time', 'created_time', 'test_time'].every(
      (key) => optional(value[key], isNumber),
    ) &&
    ['weight', 'priority', 'max_input_tokens', 'auto_ban'].every(
      (key) => value[key] == null || isNumber(value[key]),
    ) &&
    [
      'openai_organization',
      'test_model',
      'base_url',
      'model_mapping',
      'status_code_mapping',
      'tag',
      'param_override',
      'header_override',
      'remark',
    ].every((key) => value[key] == null || isString(value[key])) &&
    (value.setting == null ||
      isString(value.setting) ||
      isJsonObject(value.setting)) &&
    optional(value.channel_info, isChannelInfo)
  );
}
export function isChannelPage(value: unknown): value is ChannelPage {
  return (
    isObject(value) &&
    isList(value.items, isChannel) &&
    isNumber(value.total) &&
    (value.type_counts === undefined ||
      (isObject(value.type_counts) &&
        Object.values(value.type_counts).every(isNumber)))
  );
}
export interface ChannelOption {
  key?: string;
  value: string;
  label: ReactNode;
}
export interface ChannelSearchValues {
  searchKeyword?: string | null;
  searchGroup?: string | null;
  searchModel?: string | null;
}
export type ChannelColumnKey =
  | 'id'
  | 'name'
  | 'group'
  | 'type'
  | 'status'
  | 'response_time'
  | 'balance'
  | 'priority'
  | 'weight'
  | 'operate';
export interface ChannelColumnKeys {
  ID: 'id';
  NAME: 'name';
  GROUP: 'group';
  TYPE: 'type';
  STATUS: 'status';
  RESPONSE_TIME: 'response_time';
  BALANCE: 'balance';
  PRIORITY: 'priority';
  WEIGHT: 'weight';
  OPERATE: 'operate';
}
export type ChannelVisibility = Partial<Record<ChannelColumnKey, boolean>>;
export type ChannelAction =
  'delete' | 'enable' | 'disable' | 'priority' | 'weight' | 'enable_all';
export interface TagEdit {
  tag: string;
  priority?: string | number;
  weight?: string | number;
  name?: string;
  models?: string[] | string;
  group?: string;
}
export interface ModelTestResult {
  success: boolean;
  message?: string;
  time: number;
  timestamp: number;
  errorCode: string | null;
}
export interface ChannelSettingFields {
  force_format: boolean;
  thinking_to_content: boolean;
  proxy: string;
  pass_through_body_enabled: boolean;
  responses_websocket_enabled: boolean;
  auto_convert_chat_to_responses: boolean;
  http_protocol: string;
  http2_connection_shards: number;
  task_plugin_key: string;
  task_extend_plugin_keys: string[];
  system_prompt: string;
  system_prompt_override: boolean;
}
export interface ChannelForm extends ChannelSettingFields {
  id?: number;
  name: string;
  type: number;
  key: string;
  openai_organization: string | null;
  max_input_tokens: number | null;
  base_url: string | null;
  other: string;
  model_mapping: string | null;
  param_override: string | null;
  status_code_mapping: string | null;
  models: string[];
  auto_ban: number | boolean | null;
  test_model: string | null;
  groups: string[];
  priority: number | null;
  weight: number | null;
  tag: string | null;
  multi_key_mode?: string;
  tls_insecure_skip_verify: boolean;
  advanced_custom: string;
  settings: string;
  setting?: string | JsonObject | null;
  vertex_key_type: string;
  aws_key_type: string;
  vertex_files?: FileItem[];
  azure_responses_version?: string;
  region?: string;
  key_mode?: string;
  is_enterprise_account: boolean;
  allow_service_tier: boolean;
  disable_store: boolean;
  allow_safety_identifier: boolean;
  allow_include_obfuscation: boolean;
  allow_inference_geo: boolean;
  allow_speed: boolean;
  claude_beta_query: boolean;
  upstream_model_update_check_enabled: boolean;
  upstream_model_update_auto_sync_enabled: boolean;
  upstream_model_update_last_check_time: number;
  upstream_model_update_last_detected_models: string[];
  upstream_model_update_ignored_models: string;
  quota_enabled: boolean;
  quota_daily_limit: number;
  quota_weekly_limit: number;
  quota_total_limit: number;
  quota_daily_reset_mode: string;
  quota_daily_reset_hour: number;
  quota_weekly_reset_mode: string;
  quota_weekly_reset_day: number;
  quota_weekly_reset_hour: number;
  quota_reset_timezone: string;
  quota_model_overrides: string;
  upstream_ratio: number;
  upstream_model_ratios: string;
  header_override?: string | null;
  remark?: string | null;
  other_info?: string;
  channel_info?: ChannelInfo;
}
/** Loaded channels retain their wire nulls and absent members; only actual form fields are projected by Semi. */
export type ChannelEditorValues = Partial<ChannelForm> &
  Pick<ChannelForm, 'name' | 'type' | 'models' | 'groups'>;
export interface QuotaDimension {
  limit: number;
  used: number;
  remaining: number | null;
}
export interface QuotaScope {
  model?: string;
  enabled?: boolean;
  daily?: QuotaDimension;
  weekly?: QuotaDimension;
  total?: QuotaDimension;
}
export interface ChannelQuota {
  scopes?: QuotaScope[];
}
export function isChannelQuota(value: unknown): value is ChannelQuota {
  const isDimension = (dimension: unknown): dimension is QuotaDimension =>
    isObject(dimension) &&
    isNumber(dimension.limit) &&
    isNumber(dimension.used) &&
    (dimension.remaining === null || isNumber(dimension.remaining));
  return (
    isObject(value) &&
    optional(value.scopes, (v) =>
      isList(
        v,
        (scope): scope is QuotaScope =>
          isObject(scope) &&
          optional(scope.model, isString) &&
          optional(scope.enabled, isBoolean) &&
          optional(scope.daily, isDimension) &&
          optional(scope.weekly, isDimension) &&
          optional(scope.total, isDimension),
      ),
    )
  );
}
export interface IonetChannelMetadata extends JsonObject {
  source: 'ionet';
  deployment_id?: string;
}
export function isIonetMetadata(value: unknown): value is IonetChannelMetadata {
  return (
    isJsonObject(value) &&
    value.source === 'ionet' &&
    optional(value.deployment_id, isString)
  );
}
export interface ModelQuotaLimit extends JsonObject {
  model: string;
  enabled?: boolean;
  daily_limit?: number;
  weekly_limit?: number;
  total_limit?: number;
}
export interface ModelUpstreamRatio extends JsonObject {
  model: string;
  multiplier: number;
}
export type ChannelTagColor = TagProps['color'];

/**
 * Semi's legacy runtime accepts a numeric icon size but ignores it (no size
 * preset class). Keep that exact prop; converting it to fontSize changes UI.
 */
export function legacyChannelIconSize(size: number): object {
  return { size };
}
