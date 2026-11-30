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
*/

import { API } from '../helpers/api-client';
import {
  isObject,
  isString,
  isNumber,
  isBoolean,
  isList,
  optional,
  serverMessage,
} from './dto';
import {
  isLocalizedText,
  isUsageSchema,
  isUsageExample,
  isUsageProfile,
} from './usageSchema';
import type {
  LocalizedText,
  UsageSchema,
  UsageExample,
  UsageProfile,
} from './usageSchema';

export interface TaskPluginRoute {
  method?: string;
  path?: string;
  type?: string;
  decode?: string;
  render?: string;
  taskIdParam?: string;
  retainResult?: boolean;
  models?: string[] | null;
}
export interface TaskPluginProtocol {
  name?: string;
  supports?: string[] | null;
  models?: string[] | null;
}
export interface TaskPluginMeta {
  key: string;
  version?: string;
  name?: string;
  name_i18n?: LocalizedText;
  apiVersion?: number;
  icon?: string;
  description?: LocalizedText;
  author?: { name?: string; url?: string };
  baseUrl?: string;
  allowedHosts?: string[] | null;
  channelTypes?: number[] | null;
  models?: string[] | null;
  fetchMode?: string;
  sortPriority?: number;
  website?: string;
  upstreams?: string[] | null;
  routes?: TaskPluginRoute[] | null;
  protocols?: TaskPluginProtocol[] | null;
  usageSchema?: UsageSchema | null;
  usageExamples?: UsageExample[] | null;
  usageProfiles?: UsageProfile[] | null;
  auth?: {
    type?: string;
    tokenUrl?: string;
    scopes?: string[] | null;
    audience?: string;
  };
  requiredCapabilities?: string[] | null;
  submitResponseTypes?: string[] | null;
}
export interface TaskPluginParts {
  task?: boolean;
  provider?: boolean;
  transform?: boolean;
  transform_hooks?: string[] | null;
  login?: boolean;
  refresh?: boolean;
}
export interface InstalledTaskPlugin extends TaskPluginParts {
  meta: TaskPluginMeta;
  source?: string;
  enabled?: boolean;
  active?: boolean;
  source_hash?: string;
  has_icon?: boolean;
  remark?: string;
  runtime_status?: string;
  runtime_error?: string;
  factory_meta?: TaskPluginMeta | null;
  channel_count?: number;
  in_flight_count?: number;
  skipped_routes?: string[] | null;
}
export interface TaskPluginVersion {
  version: string;
  id?: number;
  key?: string;
  api_version?: number;
  source?: string;
  source_hash?: string;
  enabled?: boolean;
  active?: boolean;
  created_at?: number;
  remark?: string;
}
export interface TaskPluginPricingIssue {
  model_name: string;
  plugin_key: string;
  plugin_name: string;
  reason: string;
}
export interface TaskPluginDetail extends TaskPluginParts {
  meta: TaskPluginMeta;
  plugin?: TaskPluginVersion;
  source?: string;
  layer?: string;
  has_icon?: boolean;
  skipped_routes?: string[] | null;
  pricing_issues?: TaskPluginPricingIssue[] | null;
}
export interface MarketplaceSource {
  name: string;
  index_url: string;
}
export interface TaskPluginBindOption {
  key: string;
  name?: string;
  name_i18n?: LocalizedText;
  description?: LocalizedText;
  icon?: string;
  hasIcon?: boolean;
  baseUrl?: string;
  sortPriority?: number;
  website?: string;
  models?: string[] | null;
  channelTypes?: number[] | null;
  upstreams?: string[] | null;
  usageSchema?: UsageSchema | null;
  usageProfiles?: UsageProfile[] | null;
}
export interface TaskPluginUsage {
  channels: { id: number; name: string }[];
  in_flight_count: number;
}
export interface TaskPluginUpload {
  source?: string;
  remark?: string;
  icon?: string;
  enabled?: boolean;
  sourceSha256?: string;
  force?: boolean;
}
export interface TaskPluginDryRunRequest {
  hook: string;
  member?: string;
  args?: unknown[];
}
export interface TaskPluginMutationResult {
  pricing_issues?: TaskPluginPricingIssue[] | null;
}

function isRoute(value: unknown): value is TaskPluginRoute {
  return (
    isObject(value) &&
    ['method', 'path', 'type', 'decode', 'render', 'taskIdParam'].every((key) =>
      optional(value[key], isString),
    ) &&
    optional(value.retainResult, isBoolean) &&
    (value.models == null || isList(value.models, isString))
  );
}
function isProtocol(value: unknown): value is TaskPluginProtocol {
  return (
    isObject(value) &&
    optional(value.name, isString) &&
    (value.supports == null || isList(value.supports, isString)) &&
    (value.models == null || isList(value.models, isString))
  );
}
function isMeta(value: unknown): value is TaskPluginMeta {
  if (!isObject(value) || !isString(value.key)) return false;
  return (
    ['version', 'name', 'icon', 'baseUrl', 'fetchMode', 'website'].every(
      (key) => optional(value[key], isString),
    ) &&
    optional(value.apiVersion, isNumber) &&
    optional(value.sortPriority, isNumber) &&
    optional(value.description, isLocalizedText) &&
    optional(value.name_i18n, isLocalizedText) &&
    [
      'allowedHosts',
      'models',
      'upstreams',
      'requiredCapabilities',
      'submitResponseTypes',
    ].every((key) => value[key] == null || isList(value[key], isString)) &&
    (value.channelTypes == null || isList(value.channelTypes, isNumber)) &&
    (value.author === undefined ||
      (isObject(value.author) &&
        optional(value.author.name, isString) &&
        optional(value.author.url, isString))) &&
    (value.auth === undefined ||
      (isObject(value.auth) &&
        optional(value.auth.type, isString) &&
        optional(value.auth.tokenUrl, isString) &&
        optional(value.auth.audience, isString) &&
        (value.auth.scopes == null || isList(value.auth.scopes, isString)))) &&
    (value.routes == null || isList(value.routes, isRoute)) &&
    (value.protocols == null || isList(value.protocols, isProtocol)) &&
    (value.usageSchema == null || isUsageSchema(value.usageSchema)) &&
    (value.usageExamples == null ||
      isList(value.usageExamples, isUsageExample)) &&
    (value.usageProfiles == null || isList(value.usageProfiles, isUsageProfile))
  );
}
function isParts(value: Record<string, unknown>): boolean {
  return (
    ['task', 'provider', 'transform', 'login', 'refresh'].every((key) =>
      optional(value[key], isBoolean),
    ) &&
    (value.transform_hooks == null || isList(value.transform_hooks, isString))
  );
}
function isInstalled(value: unknown): value is InstalledTaskPlugin {
  return (
    isObject(value) &&
    isMeta(value.meta) &&
    isParts(value) &&
    [
      'source',
      'source_hash',
      'remark',
      'runtime_status',
      'runtime_error',
    ].every((key) => optional(value[key], isString)) &&
    ['enabled', 'active', 'has_icon'].every((key) =>
      optional(value[key], isBoolean),
    ) &&
    optional(value.channel_count, isNumber) &&
    optional(value.in_flight_count, isNumber) &&
    (value.factory_meta == null || isMeta(value.factory_meta)) &&
    (value.skipped_routes == null || isList(value.skipped_routes, isString))
  );
}
function isVersion(value: unknown): value is TaskPluginVersion {
  return (
    isObject(value) &&
    isString(value.version) &&
    ['key', 'source', 'source_hash', 'remark'].every((key) =>
      optional(value[key], isString),
    ) &&
    ['id', 'api_version', 'created_at'].every((key) =>
      optional(value[key], isNumber),
    ) &&
    optional(value.enabled, isBoolean) &&
    optional(value.active, isBoolean)
  );
}
function isPricingIssue(value: unknown): value is TaskPluginPricingIssue {
  return (
    isObject(value) &&
    isString(value.model_name) &&
    isString(value.plugin_key) &&
    isString(value.plugin_name) &&
    isString(value.reason)
  );
}
function isDetail(value: unknown): value is TaskPluginDetail {
  return (
    isObject(value) &&
    isMeta(value.meta) &&
    isParts(value) &&
    optional(value.plugin, isVersion) &&
    optional(value.source, isString) &&
    optional(value.layer, isString) &&
    optional(value.has_icon, isBoolean) &&
    (value.skipped_routes == null || isList(value.skipped_routes, isString)) &&
    (value.pricing_issues == null ||
      isList(value.pricing_issues, isPricingIssue))
  );
}
function isSource(value: unknown): value is MarketplaceSource {
  return isObject(value) && isString(value.name) && isString(value.index_url);
}
function isBindOption(value: unknown): value is TaskPluginBindOption {
  return isMeta(value) && isObject(value) && optional(value.hasIcon, isBoolean);
}
function mutationResult(
  data: unknown,
): TaskPluginMutationResult | null | undefined {
  if (data == null) return data;
  if (
    !isObject(data) ||
    !(
      data.pricing_issues == null || isList(data.pricing_issues, isPricingIssue)
    )
  )
    throw new Error('请求失败');
  return data;
}

const BASE_URL = '/api/plugin/task';

/**
 * 任务插件「仍在使用」业务错误：禁用/删除插件时，后端返回
 * success=false 且 data 携带 { channels, in_flight_count }。
 * 对应后端 controller/task_plugin.go 中 SetTaskPluginStatus /
 * DeleteTaskPluginVersion 的冲突响应。
 */
export class TaskPluginUsageError extends Error {
  readonly usage: TaskPluginUsage;
  constructor(message: string, usage?: TaskPluginUsage) {
    super(message);
    this.name = 'TaskPluginUsageError';
    this.usage = usage || { channels: [], in_flight_count: 0 };
  }
}

function isUsagePayload(data: unknown): data is TaskPluginUsage {
  return (
    isObject(data) &&
    isList(
      data.channels,
      (channel): channel is { id: number; name: string } =>
        isObject(channel) && isNumber(channel.id) && isString(channel.name),
    ) &&
    isNumber(data.in_flight_count)
  );
}

/**
 * 解包 classic API 约定的 { success, message, data } 响应体。
 * 失败时识别「仍在使用」负载并抛出 TaskPluginUsageError，其余抛普通 Error。
 */
export function unwrapTaskPluginPayload(
  response: { data: unknown } | null | undefined,
): unknown {
  const payload = response?.data;
  if (!isObject(payload) || payload.success !== true) {
    const message = serverMessage(
      isObject(payload) ? payload.message : undefined,
      '请求失败',
    );
    const data = isObject(payload) ? payload.data : undefined;
    if (isUsagePayload(data)) {
      throw new TaskPluginUsageError(message, data);
    }
    throw new Error(message);
  }
  return payload.data;
}

function encodeKey(key: string): string {
  return encodeURIComponent(key);
}

/** GET /api/plugin/task —— 已安装插件列表（含 factory/override 分层与运行状态） */
export async function listTaskPlugins(): Promise<InstalledTaskPlugin[]> {
  const response = await API.get(BASE_URL);
  const data = unwrapTaskPluginPayload(response) ?? [];
  if (!isList(data, isInstalled)) throw new Error('请求失败');
  return data;
}

/** GET /api/plugin/task/:key —— 单个插件详情；version 可选（查看历史版本） */
export async function getTaskPlugin(
  key: string,
  version?: string,
): Promise<TaskPluginDetail> {
  const response = await API.get(`${BASE_URL}/${encodeKey(key)}`, {
    params: version ? { version } : undefined,
  });
  const data = unwrapTaskPluginPayload(response);
  if (!isDetail(data)) throw new Error('请求失败');
  return data;
}

/** GET /api/plugin/task/:key/versions —— 插件全部已保存版本 */
export async function getTaskPluginVersions(
  key: string,
): Promise<TaskPluginVersion[]> {
  const response = await API.get(`${BASE_URL}/${encodeKey(key)}/versions`);
  const data = unwrapTaskPluginPayload(response) ?? [];
  if (!isList(data, isVersion)) throw new Error('请求失败');
  return data;
}

/**
 * POST /api/plugin/task —— 上传/安装插件。
 * 后端 taskPluginUploadRequest 字段：source(必填)、enabled、remark、force、
 * sourceSha256、icon。force 仅用于显式覆盖路由冲突。
 */
export async function uploadTaskPlugin(
  payload: TaskPluginUpload,
): Promise<TaskPluginDetail> {
  const { source, remark, icon, enabled, sourceSha256, force } = payload || {};
  const body: TaskPluginUpload = { source };
  if (remark !== undefined) body.remark = remark;
  if (icon) body.icon = icon;
  if (enabled !== undefined) body.enabled = enabled;
  if (sourceSha256) body.sourceSha256 = sourceSha256;
  if (force) body.force = true;
  const response = await API.post(BASE_URL, body);
  const data = unwrapTaskPluginPayload(response);
  if (!isDetail(data)) throw new Error('请求失败');
  return data;
}

/** POST /api/plugin/task/:key/activate —— 切换激活版本（body: { version }） */
export async function activateTaskPlugin(
  key: string,
  version: string,
): Promise<TaskPluginMutationResult | null | undefined> {
  const response = await API.post(`${BASE_URL}/${encodeKey(key)}/activate`, {
    version,
  });
  return mutationResult(unwrapTaskPluginPayload(response));
}

/**
 * POST /api/plugin/task/:key/status —— 启用/禁用插件。
 * options.cascade / options.force 以 query 参数传递（后端 c.Query 读取）。
 */
export async function setTaskPluginStatus(
  key: string,
  enabled: boolean,
  options?: { cascade?: boolean; force?: boolean },
): Promise<TaskPluginMutationResult | null | undefined> {
  const params: { cascade?: boolean; force?: boolean } = {};
  if (options?.cascade) params.cascade = true;
  if (options?.force) params.force = true;
  const response = await API.post(
    `${BASE_URL}/${encodeKey(key)}/status`,
    { enabled },
    { params: Object.keys(params).length ? params : undefined },
  );
  return mutationResult(unwrapTaskPluginPayload(response));
}

/** DELETE /api/plugin/task/:key/versions/:version —— 删除插件版本（force 覆盖占用） */
export async function deleteTaskPluginVersion(
  key: string,
  version: string,
  force = false,
): Promise<TaskPluginMutationResult | null | undefined> {
  const response = await API.delete(
    `${BASE_URL}/${encodeKey(key)}/versions/${encodeURIComponent(version)}`,
    { params: force ? { force: true } : undefined },
  );
  return mutationResult(unwrapTaskPluginPayload(response));
}

/**
 * POST /api/plugin/task/:key/dryrun —— 试运行插件钩子。
 * body: { hook(必填), member, args }。
 */
export async function dryRunTaskPlugin(
  key: string,
  request: TaskPluginDryRunRequest,
): Promise<unknown> {
  const body: TaskPluginDryRunRequest = {
    hook: request?.hook,
    args: request?.args ?? [],
  };
  if (request?.member) body.member = request.member;
  const response = await API.post(`${BASE_URL}/${encodeKey(key)}/dryrun`, body);
  return unwrapTaskPluginPayload(response);
}

/** GET /api/plugin/task/marketplace/sources —— 市场源列表 */
export async function listMarketplaceSources(): Promise<MarketplaceSource[]> {
  const response = await API.get(`${BASE_URL}/marketplace/sources`);
  const data = unwrapTaskPluginPayload(response) ?? [];
  if (!isList(data, isSource)) throw new Error('请求失败');
  return data;
}

/** PUT /api/plugin/task/marketplace/sources —— 更新市场源（body: [{name, index_url}]） */
export async function updateMarketplaceSources(
  sources: MarketplaceSource[] | null | undefined,
): Promise<MarketplaceSource[]> {
  const response = await API.put(
    `${BASE_URL}/marketplace/sources`,
    Array.isArray(sources) ? sources : [],
  );
  const data = unwrapTaskPluginPayload(response) ?? [];
  if (!isList(data, isSource)) throw new Error('请求失败');
  return data;
}

/** GET /api/task_plugin_options —— 渠道绑定用的插件选项列表 */
export async function getTaskPluginBindOptions(): Promise<
  TaskPluginBindOption[]
> {
  const response = await API.get('/api/task_plugin_options');
  const data = unwrapTaskPluginPayload(response) ?? [];
  if (!isList(data, isBindOption)) throw new Error('请求失败');
  return data;
}

/** GET /api/option/ —— 读取 TaskPluginEnabled 总开关 */
export async function getTaskPluginEnabledOption(): Promise<boolean> {
  const response = await API.get('/api/option/');
  const options = unwrapTaskPluginPayload(response) ?? [];
  if (
    !isList(
      options,
      (item): item is { key: string; value: string } =>
        isObject(item) && isString(item.key) && isString(item.value),
    )
  )
    throw new Error('请求失败');
  const entry = options.find((option) => option.key === 'TaskPluginEnabled');
  return entry?.value === 'true';
}

/** PUT /api/option/ —— 写入 TaskPluginEnabled 总开关 */
export async function setTaskPluginEnabledOption(
  enabled: boolean,
): Promise<unknown> {
  const response = await API.put('/api/option/', {
    key: 'TaskPluginEnabled',
    value: String(enabled),
  });
  return unwrapTaskPluginPayload(response);
}
