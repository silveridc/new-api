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

// 渠道 setting / settings 字段与新版后端契约的纯函数实现。
// 新版后端在 setting JSON（dto.ChannelSettings）里新增了
// responses_websocket_enabled / http_protocol / http2_connection_shards /
// task_plugin_key / task_extend_plugin_keys 字段，并在 settings JSON
// （dto.ChannelOtherSettings）里新增了 advanced_custom（类型 58）。
// 加载时保留未知字段、保存时只覆盖表单认识的字段，保证配置往返不丢。

import { isObject } from '../../../../services/dto';
import type {
  ChannelForm,
  ChannelSettingFields,
  JsonObject,
  ModelQuotaLimit,
  ModelUpstreamRatio,
} from '../../../../types/channels';
import { isJsonObject, parseChannelJson } from '../../../../types/channels';
export const CHANNEL_TYPE_NEW_API = 60;
export const CHANNEL_TYPE_TASK_PLUGIN = 61;
export const CHANNEL_TYPE_ADVANCED_CUSTOM = 58;

// 支持上游 Responses WebSocket 的渠道类型，与后端允许列表一致
export const RESPONSES_WEBSOCKET_CHANNEL_TYPES = new Set([
  1, 57, 58, 59, 60, 64,
]);

export const HTTP_PROTOCOL_AUTO = 'auto';
export const HTTP_PROTOCOL_HTTP1 = 'http1';
export const MAX_HTTP2_CONNECTION_SHARDS = 8;

export function normalizeHttpProtocol(value: unknown) {
  return value === HTTP_PROTOCOL_HTTP1
    ? HTTP_PROTOCOL_HTTP1
    : HTTP_PROTOCOL_AUTO;
}

export function normalizeHttp2ConnectionShards(value: unknown) {
  const shards = Number(value);
  if (!Number.isInteger(shards) || shards < 1) {
    return 1;
  }
  if (shards > MAX_HTTP2_CONNECTION_SHARDS) {
    return MAX_HTTP2_CONNECTION_SHARDS;
  }
  return shards;
}

// New API (60) 渠道：单绑定并入扩展列表去重（与新版 readTaskExtendPluginKeys 一致）
export function readTaskExtendPluginKeys(
  channelType: number,
  parsedSetting: JsonObject | null | undefined,
) {
  if (channelType !== CHANNEL_TYPE_NEW_API || !parsedSetting) {
    return [];
  }
  const keys = Array.isArray(parsedSetting.task_extend_plugin_keys)
    ? parsedSetting.task_extend_plugin_keys.filter(
        (key): key is string => typeof key === 'string' && key.trim() !== '',
      )
    : [];
  const single =
    typeof parsedSetting.task_plugin_key === 'string'
      ? parsedSetting.task_plugin_key.trim()
      : '';
  return [...new Set(single ? [single, ...keys] : keys)];
}

function parseObjectJSON(raw: string | null | undefined): JsonObject {
  if (!raw) {
    return {};
  }
  try {
    const parsed = parseChannelJson(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch (_error) {
    return {};
  }
}

function normalizeModelGroupOverrides(
  modelGroups: unknown,
): Record<string, string[]> {
  if (
    !modelGroups ||
    typeof modelGroups !== 'object' ||
    Array.isArray(modelGroups)
  ) {
    return {};
  }
  const overrides: [string, string[]][] = [];
  for (const [model, groups] of Object.entries(modelGroups)) {
    if (!Array.isArray(groups)) continue;
    const items: unknown[] = groups;
    const selected = items.filter(
      (group): group is string =>
        typeof group === 'string' && Boolean(group.trim()),
    );
    if (selected.length) overrides.push([model, [...new Set(selected)]]);
  }
  return Object.fromEntries(overrides);
}

export function readModelGroupOverrides(
  settingsStr: string | null | undefined,
) {
  return normalizeModelGroupOverrides(
    parseObjectJSON(settingsStr).model_groups,
  );
}

export function updateModelGroupOverride(
  settingsStr: string | null | undefined,
  model: string,
  groups: string[],
) {
  const settings = parseObjectJSON(settingsStr);
  const overrides = normalizeModelGroupOverrides({
    ...normalizeModelGroupOverrides(settings.model_groups),
    [model]: groups,
  });
  return writeModelGroupOverrides(settings, overrides);
}

export function pruneModelGroupOverrides(
  settingsStr: string | null | undefined,
  models: string[],
) {
  const settings = parseObjectJSON(settingsStr);
  const overrides = normalizeModelGroupOverrides(settings.model_groups);
  const selectedModels = new Set(models);
  for (const model of Object.keys(overrides)) {
    if (!selectedModels.has(model)) delete overrides[model];
  }
  return writeModelGroupOverrides(settings, overrides);
}

function writeModelGroupOverrides(
  settings: JsonObject,
  overrides: Record<string, string[]>,
) {
  if (Object.keys(overrides).length > 0) {
    settings.model_groups = overrides;
  } else {
    delete settings.model_groups;
  }
  return JSON.stringify(settings);
}

/**
 * 解析渠道 setting JSON 字符串。
 * 返回 { fields, original }：fields 是表单认识的字段，original 是保留
 * 全部未知字段的原始对象（保存时先展开 original 再覆盖表单字段）。
 */
export function parseChannelSettingFields(
  settingStr: string | null | undefined,
  channelType: number,
) {
  const original = parseObjectJSON(settingStr);
  const fields: ChannelSettingFields = {
    force_format: original.force_format === true,
    thinking_to_content: original.thinking_to_content === true,
    proxy: typeof original.proxy === 'string' ? original.proxy : '',
    pass_through_body_enabled: original.pass_through_body_enabled === true,
    responses_websocket_enabled: original.responses_websocket_enabled === true,
    auto_convert_chat_to_responses:
      original.auto_convert_chat_to_responses === true,
    http_protocol: normalizeHttpProtocol(original.http_protocol),
    http2_connection_shards: normalizeHttp2ConnectionShards(
      original.http2_connection_shards,
    ),
    task_plugin_key:
      typeof original.task_plugin_key === 'string'
        ? original.task_plugin_key
        : '',
    task_extend_plugin_keys:
      channelType === CHANNEL_TYPE_NEW_API
        ? readTaskExtendPluginKeys(channelType, original)
        : Array.isArray(original.task_extend_plugin_keys)
          ? original.task_extend_plugin_keys.filter(
              (key): key is string => typeof key === 'string',
            )
          : [],
    system_prompt:
      typeof original.system_prompt === 'string' ? original.system_prompt : '',
    system_prompt_override: original.system_prompt_override === true,
  };
  return { fields, original };
}

/**
 * 保存时构建渠道 setting JSON：
 * 先展开加载时保留的原始对象（未知字段原样带回），再覆盖表单字段。
 * 缺省值不写入（http_protocol 仅在 http1 时写入、分片数仅在 >1 时写入），
 * 与新版 buildSettingJSON 的行为保持一致。
 */
export function buildChannelSettingJSON(
  originalSetting: JsonObject | null | undefined,
  formData: Partial<ChannelForm>,
) {
  const settingObj = { ...(originalSetting || {}) };

  settingObj.force_format = formData.force_format || false;
  settingObj.thinking_to_content = formData.thinking_to_content || false;
  settingObj.proxy = formData.proxy || '';
  settingObj.pass_through_body_enabled =
    formData.pass_through_body_enabled || false;
  settingObj.auto_convert_chat_to_responses =
    formData.auto_convert_chat_to_responses === true;
  settingObj.system_prompt = formData.system_prompt || '';
  settingObj.system_prompt_override = formData.system_prompt_override || false;

  // Responses WebSocket 仅在支持的渠道类型上生效
  settingObj.responses_websocket_enabled =
    RESPONSES_WEBSOCKET_CHANNEL_TYPES.has(formData.type ?? 0) &&
    formData.responses_websocket_enabled === true;

  const protocol = normalizeHttpProtocol(formData.http_protocol);
  if (protocol === HTTP_PROTOCOL_HTTP1) {
    settingObj.http_protocol = HTTP_PROTOCOL_HTTP1;
    delete settingObj.http2_connection_shards;
  } else {
    const shards = normalizeHttp2ConnectionShards(
      formData.http2_connection_shards,
    );
    if (shards > 1) {
      settingObj.http2_connection_shards = shards;
    } else {
      delete settingObj.http2_connection_shards;
    }
    delete settingObj.http_protocol;
  }

  // 任务插件绑定（61）与 New API 扩展插件（60）；
  // undefined 在 JSON.stringify 时被丢弃，等价新版 buildSettingJSON
  settingObj.task_plugin_key =
    formData.type === CHANNEL_TYPE_TASK_PLUGIN
      ? String(formData.task_plugin_key || '').trim()
      : undefined;
  settingObj.task_extend_plugin_keys =
    formData.type === CHANNEL_TYPE_NEW_API &&
    Array.isArray(formData.task_extend_plugin_keys) &&
    formData.task_extend_plugin_keys.length > 0
      ? formData.task_extend_plugin_keys
      : undefined;

  return JSON.stringify(settingObj);
}

/**
 * 从渠道 settings JSON 字符串中读取 advanced_custom（类型 58 路由配置，
 * 对象存储），序列化为编辑用的格式化字符串。
 */
export function parseAdvancedCustomFormValue(
  settingsStr: string | null | undefined,
) {
  const parsed = parseObjectJSON(settingsStr);
  if (
    parsed.advanced_custom &&
    typeof parsed.advanced_custom === 'object' &&
    !Array.isArray(parsed.advanced_custom)
  ) {
    return JSON.stringify(parsed.advanced_custom, null, 2);
  }
  return '';
}

/**
 * 校验 advanced_custom 编辑文本：必须是包含非空 advanced_routes
 * 数组的 JSON 对象。返回 { ok, config | message }。
 */
export function validateAdvancedCustomRaw(
  rawStr: string | null | undefined,
):
  | { ok: true; config: JsonObject }
  | { ok: false; message: 'empty' | 'invalid' } {
  const raw = String(rawStr || '').trim();
  if (raw === '') {
    return { ok: false, message: 'empty' };
  }
  try {
    const parsed = parseChannelJson(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      Array.isArray(parsed.advanced_routes) &&
      parsed.advanced_routes.length > 0
    ) {
      return { ok: true, config: parsed };
    }
  } catch (_error) {
    // 落到 invalid
  }
  return { ok: false, message: 'invalid' };
}

const QUOTA_LIMIT_KEYS = [
  'daily_limit',
  'weekly_limit',
  'total_limit',
] as const;

function normalizeQuotaLimit(
  raw: unknown,
): Record<(typeof QUOTA_LIMIT_KEYS)[number], number> {
  const limit = { daily_limit: 0, weekly_limit: 0, total_limit: 0 };
  for (const key of QUOTA_LIMIT_KEYS) {
    const value = Number(isObject(raw) ? raw[key] : undefined);
    limit[key] = Number.isFinite(value) && value > 0 ? value : 0;
  }
  return limit;
}

/**
 * 把后端返回的 model_quotas 数组格式化成可编辑的 JSON 对象：
 * {"gpt-4o": {"daily_limit": 10, "weekly_limit": 0, "total_limit": 0}}
 */
export function formatModelQuotaOverrides(list: unknown) {
  if (!Array.isArray(list) || list.length === 0) {
    return '';
  }
  const map: JsonObject = {};
  const entries: unknown[] = list;
  for (const entry of entries) {
    if (
      !isObject(entry) ||
      typeof entry.model !== 'string' ||
      entry.model.trim() === ''
    ) {
      continue;
    }
    map[entry.model.trim()] = normalizeQuotaLimit(entry);
  }
  return Object.keys(map).length === 0 ? '' : JSON.stringify(map, null, 2);
}

/**
 * 把编辑文本解析成后端需要的 model_quotas 数组；空文本返回空数组，
 * 非法 JSON 或非对象时抛出错误。
 *
 * 出现在这里的模型即表示该模型启用额度门槛，因此 enabled 恒为 true；
 * 已用量与窗口起点由后端累加，不在编辑文本里，需要按模型从 previousList
 * 带过来，否则保存一次渠道就会把已用量清零。
 */
export function parseModelQuotaOverrides(
  rawStr: string | undefined,
  previousList: unknown = undefined,
): ModelQuotaLimit[] {
  const raw = String(rawStr || '').trim();
  if (raw === '') {
    return [];
  }
  const parsed = parseChannelJson(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('invalid model quota overrides');
  }
  const stored = new Map<string, JsonObject>();
  for (const entry of Array.isArray(previousList) ? previousList : []) {
    if (
      isJsonObject(entry) &&
      typeof entry.model === 'string' &&
      entry.model.trim() !== ''
    ) {
      stored.set(entry.model.trim(), entry);
    }
  }
  const list: ModelQuotaLimit[] = [];
  for (const [model, value] of Object.entries(parsed)) {
    const name = String(model).trim();
    if (name === '') {
      continue;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('invalid model quota override for ' + name);
    }
    const {
      model: _model,
      enabled: _enabled,
      ...kept
    } = stored.get(name) || {};
    list.push({
      model: name,
      ...kept,
      enabled: true,
      ...normalizeQuotaLimit(value),
    });
  }
  return list;
}

/**
 * 把后端返回的 model_upstream_ratios 数组格式化成 {"model": ratio} 文本。
 */
export function formatModelUpstreamRatios(list: unknown) {
  if (!Array.isArray(list) || list.length === 0) {
    return '';
  }
  const map: JsonObject = {};
  const entries: unknown[] = list;
  for (const entry of entries) {
    if (
      !isObject(entry) ||
      typeof entry.model !== 'string' ||
      entry.model.trim() === ''
    ) {
      continue;
    }
    const ratio = Number(entry.multiplier);
    if (Number.isFinite(ratio) && ratio >= 0) {
      map[entry.model.trim()] = ratio;
    }
  }
  return Object.keys(map).length === 0 ? '' : JSON.stringify(map, null, 2);
}

/**
 * 把编辑文本解析成后端需要的 model_upstream_ratios 数组。
 */
export function parseModelUpstreamRatios(
  rawStr: string | undefined,
): ModelUpstreamRatio[] {
  const raw = String(rawStr || '').trim();
  if (raw === '') {
    return [];
  }
  const parsed = parseChannelJson(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('invalid model upstream ratios');
  }
  const list: ModelUpstreamRatio[] = [];
  for (const [model, value] of Object.entries(parsed)) {
    const name = String(model).trim();
    const ratio = Number(value);
    if (name === '' || !Number.isFinite(ratio) || ratio < 0) {
      throw new Error('invalid upstream ratio for ' + name);
    }
    list.push({ model: name, multiplier: ratio });
  }
  return list;
}
