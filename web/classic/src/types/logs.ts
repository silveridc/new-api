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

import type { ReactNode, MouseEvent } from 'react';
import type { TFunction } from 'i18next';
import type { ColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import type { TieredModelPriceOptions } from './pricing-display';
import { getLogOther } from '../helpers/log';
import {
  isObject,
  isNumber,
  isString,
  isBoolean,
  optional,
  isList,
} from '../services/dto';

/** Transport records, form values and enriched table rows are separate contracts. */
export interface UsageLogDTO {
  id: number;
  user_id: number;
  created_at: number;
  type: number;
  content: string;
  username: string;
  token_name: string;
  model_name: string;
  quota: number;
  prompt_tokens: number;
  completion_tokens: number;
  use_time: number;
  is_stream: boolean;
  channel: number;
  channel_name?: string;
  token_id: number;
  group: string;
  ip: string;
  ip_region?: string;
  request_id?: string;
  other: unknown;
}
export interface UsageLogRow extends UsageLogDTO {
  timestamp2string: string;
  key: number;
}
export interface TaskLogDTO {
  id: number;
  created_at: number;
  task_id: string;
  platform: string;
  user_id?: number;
  username?: string;
  channel_id: number;
  action: string;
  status: string;
  submit_time: number;
  finish_time: number;
  progress: string;
  fail_reason: string;
  result_url?: string;
  result_discarded?: boolean;
  data?: unknown;
}
export interface TaskLogRow extends TaskLogDTO {
  timestamp2string: string;
  key: string;
}
export interface MjLogDTO {
  id: number;
  created_at?: number;
  channel_id: number;
  submit_time: number;
  finish_time: number;
  action: string;
  mj_id: string;
  code: number;
  status: string;
  progress: string;
  image_url: string;
  prompt: string;
  prompt_en: string;
  fail_reason: string;
}
export interface MjLogRow extends MjLogDTO {
  timestamp2string: string;
  key: string;
}
export interface LogPage<DTO> {
  items?: DTO[] | null;
  total?: number;
  page?: number;
  page_size?: number;
}
export interface LogResponse<Data> {
  success: boolean;
  message?: string;
  data?: Data;
}
export interface UsageLogStat {
  quota: number;
  token?: number;
  rpm?: number;
  tpm?: number;
}
export interface UsageLogFormValues {
  username?: string;
  token_name?: string;
  model_name?: string;
  channel?: string;
  group?: string;
  request_id?: string;
  dateRange?: string[];
  logType?: string;
}
export interface TaskLogFormValues {
  channel_id?: string;
  task_id?: string;
  dateRange?: string[];
}
export interface MjLogFormValues {
  channel_id?: string;
  mj_id?: string;
  dateRange?: string[];
}
export interface LogDetailRow {
  key: string;
  value: ReactNode;
}
export type LogColumn<Row extends object> = Omit<
  ColumnProps<Row>,
  'key' | 'title' | 'render'
> & {
  key: string;
  title: ReactNode;
  render?: (value: unknown, record: Row, index: number) => ReactNode;
};
export type UsageLogCopy = (event: MouseEvent, text: string) => Promise<void>;
export interface LogColumnOptions<Keys> {
  t: TFunction;
  COLUMN_KEYS: Keys;
  isAdminUser: boolean;
}

export interface ChannelAffinity {
  rule_name?: string;
  reason?: string;
  selected_group?: string;
  using_group?: string;
  key_source?: string;
  key_path?: string;
  key_key?: string;
  key_hint?: string;
  key_fp?: string;
}
export interface ChannelAffinityTarget {
  rule_name: string;
  using_group: string;
  key_hint: string;
  key_fp: string;
}
export interface UsageLogStreamStatus {
  status?: string;
  end_reason?: string;
  error_count?: number;
  end_error?: string;
  errors?: string[];
}
export interface UsageLogAdminInfo {
  is_multi_key?: boolean;
  multi_key_index?: number;
  use_channel?: (string | number)[];
  channel_affinity?: ChannelAffinity;
  channel_ratio?: unknown;
  quota_saturation?: unknown;
  local_count_tokens?: boolean;
  payment_method?: string;
  callback_payment_method?: string;
  caller_ip?: string;
  server_ip?: string;
  node_name?: string;
  version?: string;
  admin_username?: string;
  admin_id?: string | number;
}
export interface UsageLogOther extends TieredModelPriceOptions {
  billing_mode?: string;
  billing_source?: string;
  group?: string;
  claude?: boolean;
  ws?: boolean;
  audio?: boolean;
  text_input?: number;
  text_output?: number;
  is_model_mapped?: boolean;
  upstream_model_name?: string;
  reject_reason?: string;
  reasoning_effort?: string;
  is_task?: boolean;
  task_id?: string;
  reason?: string;
  request_path?: string;
  user_agent?: string;
  frt?: number;
  violation_fee?: unknown;
  violation_fee_code?: unknown;
  violation_fee_marker?: unknown;
  fee_quota?: number;
  actual_quota?: unknown;
  pre_consumed_quota?: unknown;
  subscription_plan_id?: number;
  subscription_plan_title?: string;
  subscription_id?: number;
  subscription_pre_consumed?: number;
  subscription_post_delta?: number;
  subscription_consumed?: number;
  subscription_remain?: number;
  subscription_total?: number;
  content_parts?: { key: string; params?: unknown }[];
  po?: string[];
  request_conversion?: string[];
  stream_status?: UsageLogStreamStatus;
  admin_info?: UsageLogAdminInfo;
}
export interface ParamOverrideTarget {
  lines: string[];
  modelName: string;
  requestId: string;
  requestPath: string;
}
export interface LogUserProfile {
  id?: number;
  username?: string;
  display_name?: string;
  email?: string;
  role?: number;
  status?: number;
  group?: string;
  created_at?: number;
  last_login_at?: number;
  github_id?: string;
  github_login?: string;
  oidc_id?: string;
  discord_id?: string;
  linux_do_id?: string;
  wechat_id?: string;
  telegram_id?: string;
  quota?: number;
  used_quota?: number;
  request_count?: number;
  aff_code?: string;
  aff_count?: number;
  aff_quota?: number;
  remark?: string;
}
export interface AudioClip {
  audio_url: string;
  clip_id?: string;
  id?: string;
  title?: string;
  tags?: string;
  duration?: number;
  image_url?: string;
  image_large_url?: string;
  metadata?: { tags?: string; duration?: number };
}

function projectFields<Key extends string, Value>(
  source: Record<string, unknown>,
  keys: readonly Key[],
  guard: (value: unknown) => value is Value,
): Partial<Record<Key, Value>> {
  const result: Partial<Record<Key, Value>> = {};
  for (const key of keys) {
    const value = source[key];
    if (guard(value)) result[key] = value;
  }
  return result;
}
const isStringList = (value: unknown): value is string[] =>
  isList(value, isString);

/** Closed read projection: no arbitrary metadata or credential fields reach consumers. */
export function readUsageLogOther(value: unknown): UsageLogOther | null {
  if (
    value !== undefined &&
    value !== null &&
    !['string', 'number', 'boolean', 'object'].includes(typeof value)
  )
    return null;
  const parsed: unknown =
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value == null ||
    typeof value === 'object'
      ? getLogOther(value)
      : null;
  if (!isObject(parsed)) return null;
  const result: UsageLogOther = {
    ...projectFields(
      parsed,
      [
        'prompt_tokens',
        'completion_tokens',
        'model_ratio',
        'model_price',
        'completion_ratio',
        'group_ratio',
        'user_group_ratio',
        'cache_tokens',
        'cache_ratio',
        'cache_creation_tokens',
        'cache_creation_ratio',
        'cache_creation_tokens_5m',
        'cache_creation_ratio_5m',
        'cache_creation_tokens_1h',
        'cache_creation_ratio_1h',
        'image_ratio',
        'image_output',
        'web_search_call_count',
        'web_search_price',
        'file_search_call_count',
        'file_search_price',
        'audio_input_token_count',
        'audio_input_price',
        'image_generation_call_price',
        'audio_input',
        'audio_output',
        'audio_completion_ratio',
        'text_input',
        'text_output',
        'frt',
        'fee_quota',
        'subscription_plan_id',
        'subscription_id',
        'subscription_pre_consumed',
        'subscription_post_delta',
        'subscription_consumed',
        'subscription_remain',
        'subscription_total',
      ] as const,
      isNumber,
    ),
    ...projectFields(
      parsed,
      [
        'image',
        'web_search',
        'file_search',
        'audio_input_seperate_price',
        'image_generation_call',
        'is_system_prompt_overwritten',
        'claude',
        'ws',
        'audio',
        'is_model_mapped',
        'is_task',
      ] as const,
      isBoolean,
    ),
    ...projectFields(
      parsed,
      [
        'expr_b64',
        'matched_tier',
        'billing_mode',
        'billing_source',
        'group',
        'upstream_model_name',
        'reject_reason',
        'reasoning_effort',
        'task_id',
        'reason',
        'request_path',
        'user_agent',
        'subscription_plan_title',
      ] as const,
      isString,
    ),
    ...projectFields(
      parsed,
      ['po', 'request_conversion'] as const,
      isStringList,
    ),
    violation_fee: parsed.violation_fee,
    violation_fee_code: parsed.violation_fee_code,
    violation_fee_marker: parsed.violation_fee_marker,
    actual_quota: parsed.actual_quota,
    pre_consumed_quota: parsed.pre_consumed_quota,
  };
  if (Array.isArray(parsed.content_parts)) {
    const parts: unknown[] = parsed.content_parts;
    result.content_parts = parts.flatMap((part) =>
      isObject(part) && isString(part.key)
        ? [{ key: part.key, params: part.params }]
        : [],
    );
  }
  if (isNumber(parsed.audio_ratio) || isString(parsed.audio_ratio))
    result.audio_ratio = parsed.audio_ratio;
  if (isObject(parsed.stream_status)) {
    result.stream_status = {
      ...projectFields(
        parsed.stream_status,
        ['status', 'end_reason', 'end_error'] as const,
        isString,
      ),
      ...projectFields(
        parsed.stream_status,
        ['error_count'] as const,
        isNumber,
      ),
      ...projectFields(parsed.stream_status, ['errors'] as const, isStringList),
    };
  }
  if (isObject(parsed.admin_info)) {
    const admin = parsed.admin_info;
    const info: UsageLogAdminInfo = {
      ...projectFields(
        admin,
        ['is_multi_key', 'local_count_tokens'] as const,
        isBoolean,
      ),
      ...projectFields(admin, ['multi_key_index'] as const, isNumber),
      ...projectFields(
        admin,
        [
          'payment_method',
          'callback_payment_method',
          'caller_ip',
          'server_ip',
          'node_name',
          'version',
          'admin_username',
        ] as const,
        isString,
      ),
      channel_ratio: admin.channel_ratio,
      quota_saturation: admin.quota_saturation,
    };
    if (isString(admin.admin_id) || isNumber(admin.admin_id))
      info.admin_id = admin.admin_id;
    if (
      isList(
        admin.use_channel,
        (item): item is string | number => isString(item) || isNumber(item),
      )
    )
      info.use_channel = admin.use_channel;
    if (isObject(admin.channel_affinity)) {
      info.channel_affinity = projectFields(
        admin.channel_affinity,
        [
          'rule_name',
          'reason',
          'selected_group',
          'using_group',
          'key_source',
          'key_path',
          'key_key',
          'key_hint',
          'key_fp',
        ] as const,
        isString,
      );
    }
    result.admin_info = info;
  }
  return result;
}

/** Select only fields actually displayed; passwords, tokens and auth secrets are never retained. */
export function readLogUserProfile(value: unknown): LogUserProfile | null {
  if (!isObject(value)) return null;
  const strings = [
    'username',
    'display_name',
    'email',
    'group',
    'github_id',
    'github_login',
    'oidc_id',
    'discord_id',
    'linux_do_id',
    'wechat_id',
    'telegram_id',
    'aff_code',
    'remark',
  ] as const;
  const numbers = [
    'id',
    'role',
    'status',
    'created_at',
    'last_login_at',
    'quota',
    'used_quota',
    'request_count',
    'aff_count',
    'aff_quota',
  ] as const;
  if (
    !strings.every((key) => optional(value[key], isString)) ||
    !numbers.every((key) => optional(value[key], isNumber))
  )
    return null;
  return {
    ...projectFields(value, strings, isString),
    ...projectFields(value, numbers, isNumber),
  };
}
export function readColumnVisibility(value: unknown): Record<string, boolean> {
  if (!isObject(value)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, visible] of Object.entries(value))
    if (typeof visible === 'boolean') result[key] = visible;
  return result;
}
export function readLogResponse<Data>(
  value: unknown,
  guard: (value: unknown) => value is Data,
): LogResponse<Data> {
  if (
    !isObject(value) ||
    typeof value.success !== 'boolean' ||
    !optional(value.message, isString)
  )
    throw new Error('Invalid log response');
  if (!value.success) return { success: false, message: value.message };
  if (!guard(value.data)) throw new Error('Invalid log response');
  return { success: true, message: value.message, data: value.data };
}
export function isLogPage<DTO>(
  value: unknown,
  guard: (value: unknown) => value is DTO,
): value is LogPage<DTO> {
  return (
    isObject(value) &&
    (value.items == null || isList(value.items, guard)) &&
    ['total', 'page', 'page_size'].every((key) =>
      optional(value[key], isNumber),
    )
  );
}
export function isUsageLogDTO(value: unknown): value is UsageLogDTO {
  return (
    isObject(value) &&
    [
      'id',
      'user_id',
      'created_at',
      'type',
      'quota',
      'prompt_tokens',
      'completion_tokens',
      'use_time',
      'channel',
      'token_id',
    ].every((key) => isNumber(value[key])) &&
    ['content', 'username', 'token_name', 'model_name', 'group', 'ip'].every(
      (key) => isString(value[key]),
    ) &&
    ['channel_name', 'ip_region', 'request_id'].every((key) =>
      optional(value[key], isString),
    ) &&
    isBoolean(value.is_stream)
  );
}
export function isTaskLogDTO(value: unknown): value is TaskLogDTO {
  return (
    isObject(value) &&
    ['id', 'created_at', 'channel_id', 'submit_time', 'finish_time'].every(
      (key) => isNumber(value[key]),
    ) &&
    [
      'task_id',
      'platform',
      'action',
      'status',
      'progress',
      'fail_reason',
    ].every((key) => isString(value[key])) &&
    ['username', 'result_url'].every((key) => optional(value[key], isString)) &&
    optional(value.user_id, isNumber) &&
    optional(value.result_discarded, isBoolean)
  );
}
export function isMjLogDTO(value: unknown): value is MjLogDTO {
  return (
    isObject(value) &&
    ['id', 'channel_id', 'submit_time', 'finish_time', 'code'].every((key) =>
      isNumber(value[key]),
    ) &&
    [
      'action',
      'mj_id',
      'status',
      'progress',
      'image_url',
      'prompt',
      'prompt_en',
      'fail_reason',
    ].every((key) => isString(value[key])) &&
    optional(value.created_at, isNumber)
  );
}
export function isUsageLogStat(value: unknown): value is UsageLogStat {
  return (
    isObject(value) &&
    isNumber(value.quota) &&
    ['token', 'rpm', 'tpm'].every((key) => optional(value[key], isNumber))
  );
}
export function readAudioClips(value: unknown): AudioClip[] {
  if (!Array.isArray(value)) return [];
  const items: unknown[] = value;
  return items.flatMap((item): AudioClip[] => {
    if (!isObject(item) || !isString(item.audio_url)) return [];
    const metadata = isObject(item.metadata) ? item.metadata : {};
    return [
      {
        audio_url: item.audio_url,
        ...projectFields(
          item,
          [
            'clip_id',
            'id',
            'title',
            'tags',
            'image_url',
            'image_large_url',
          ] as const,
          isString,
        ),
        ...projectFields(item, ['duration'] as const, isNumber),
        metadata: {
          ...projectFields(metadata, ['tags'] as const, isString),
          ...projectFields(metadata, ['duration'] as const, isNumber),
        },
      },
    ];
  });
}
