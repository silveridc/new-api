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
  serviceData,
  serverMessage,
} from './dto';

export interface PerfAggregate {
  avg_latency_ms?: number;
  success_rate?: number;
  avg_tps?: number;
}
export interface PerfBucket extends PerfAggregate {
  ts?: number;
  avg_ttft_ms?: number;
}
export interface PerfModelSummary extends PerfAggregate {
  model_name?: string;
  request_count?: number;
  recent_success_series?: PerfBucket[] | null;
}
export interface PerfSummary {
  summary?: PerfAggregate | null;
  window_start?: number;
  window_end?: number;
  models?: PerfModelSummary[] | null;
  recent_success_series?: Record<string, PerfBucket[]>;
}
export interface PerfGroup extends PerfAggregate {
  group?: string;
  avg_ttft_ms?: number;
  series?: PerfBucket[] | null;
}
export interface PerfMetrics {
  model_name?: string;
  series_schema?: string;
  summary?: PerfAggregate | null;
  series?: PerfBucket[] | null;
  window_start?: number;
  window_end?: number;
  groups?: PerfGroup[] | null;
}
export interface DiskCacheStats {
  active_disk_files?: number;
  current_disk_usage_bytes?: number;
  active_memory_buffers?: number;
  current_memory_usage_bytes?: number;
  disk_cache_hits?: number;
  memory_cache_hits?: number;
  disk_cache_max_bytes?: number;
  disk_cache_threshold_bytes?: number;
}
export interface MemoryStats {
  alloc?: number;
  total_alloc?: number;
  sys?: number;
  num_gc?: number;
  num_goroutine?: number;
}
export interface DiskCacheInfo {
  path?: string;
  exists?: boolean;
  file_count?: number;
  total_size?: number;
}
export interface DiskSpaceInfo {
  total?: number;
  free?: number;
  used?: number;
  used_percent?: number;
}
export interface PerformanceConfig {
  disk_cache_enabled?: boolean;
  disk_cache_threshold_mb?: number;
  disk_cache_max_size_mb?: number;
  disk_cache_path?: string;
  is_running_in_container?: boolean;
  monitor_enabled?: boolean;
  monitor_cpu_threshold?: number;
  monitor_memory_threshold?: number;
  monitor_disk_threshold?: number;
}
export interface PerformanceStats {
  cache_stats?: DiskCacheStats;
  memory_stats?: MemoryStats;
  disk_cache_info?: DiskCacheInfo;
  disk_space_info?: DiskSpaceInfo;
  config?: PerformanceConfig;
}
export interface AvailabilityInput {
  ts?: unknown;
  success_rate?: unknown;
}
export interface LatencyInput {
  ts?: unknown;
  avg_ttft_ms?: unknown;
}
export interface AvailabilityPoint {
  ts: number;
  rate: number;
}
export interface LatencyPoint {
  label: string;
  ttft: number;
}
export type SuccessRateLevel =
  'excellent' | 'good' | 'warning' | 'critical' | 'unknown';

function isAggregate(value: unknown): value is PerfAggregate {
  return (
    isObject(value) &&
    optional(value.avg_latency_ms, isNumber) &&
    optional(value.success_rate, isNumber) &&
    optional(value.avg_tps, isNumber)
  );
}
function isBucket(value: unknown): value is PerfBucket {
  return (
    isAggregate(value) &&
    isObject(value) &&
    optional(value.ts, isNumber) &&
    optional(value.avg_ttft_ms, isNumber)
  );
}
function isModelSummary(value: unknown): value is PerfModelSummary {
  return (
    isAggregate(value) &&
    isObject(value) &&
    optional(value.model_name, isString) &&
    optional(value.request_count, isNumber) &&
    (value.recent_success_series == null ||
      isList(value.recent_success_series, isBucket))
  );
}
function isPerfSummary(value: unknown): value is PerfSummary {
  return (
    isObject(value) &&
    (value.summary == null || isAggregate(value.summary)) &&
    optional(value.window_start, isNumber) &&
    optional(value.window_end, isNumber) &&
    (value.models == null || isList(value.models, isModelSummary)) &&
    (value.recent_success_series === undefined ||
      (isObject(value.recent_success_series) &&
        Object.values(value.recent_success_series).every((points) =>
          isList(points, isBucket),
        )))
  );
}
function isPerfGroup(value: unknown): value is PerfGroup {
  return (
    isAggregate(value) &&
    isObject(value) &&
    optional(value.group, isString) &&
    optional(value.avg_ttft_ms, isNumber) &&
    (value.series == null || isList(value.series, isBucket))
  );
}
function isPerfMetrics(value: unknown): value is PerfMetrics {
  return (
    isObject(value) &&
    optional(value.model_name, isString) &&
    optional(value.series_schema, isString) &&
    (value.summary == null || isAggregate(value.summary)) &&
    optional(value.window_start, isNumber) &&
    optional(value.window_end, isNumber) &&
    (value.series == null || isList(value.series, isBucket)) &&
    (value.groups == null || isList(value.groups, isPerfGroup))
  );
}
function isPerformanceStats(value: unknown): value is PerformanceStats {
  if (!isObject(value)) return false;
  const numeric = {
    cache_stats: [
      'active_disk_files',
      'current_disk_usage_bytes',
      'active_memory_buffers',
      'current_memory_usage_bytes',
      'disk_cache_hits',
      'memory_cache_hits',
      'disk_cache_max_bytes',
      'disk_cache_threshold_bytes',
    ],
    memory_stats: ['alloc', 'total_alloc', 'sys', 'num_gc', 'num_goroutine'],
    disk_cache_info: ['file_count', 'total_size'],
    disk_space_info: ['total', 'free', 'used', 'used_percent'],
    config: [
      'disk_cache_threshold_mb',
      'disk_cache_max_size_mb',
      'monitor_cpu_threshold',
      'monitor_memory_threshold',
      'monitor_disk_threshold',
    ],
  };
  for (const [key, fields] of Object.entries(numeric)) {
    const part = value[key];
    if (
      part !== undefined &&
      (!isObject(part) ||
        !fields.every((field) => optional(part[field], isNumber)))
    )
      return false;
  }
  const disk = value.disk_cache_info;
  const config = value.config;
  return (
    (disk === undefined ||
      (isObject(disk) &&
        optional(disk.path, isString) &&
        optional(disk.exists, isBoolean))) &&
    (config === undefined ||
      (isObject(config) &&
        optional(config.disk_cache_path, isString) &&
        [
          'disk_cache_enabled',
          'is_running_in_container',
          'monitor_enabled',
        ].every((key) => optional(config[key], isBoolean))))
  );
}

/**
 * 性能页服务。契约来源：
 * - 新版前端 web/src/features/performance-metrics/api.ts / types.ts
 * - 后端 router/api-router.go:246-254 /api/performance 组（RootAuth）
 * - 后端 controller/perf_metrics.go:14-77 /api/perf-metrics 与 /api/perf-metrics/summary
 *   （HeaderNavModulePublicOrUserAuth("pricing")，query: hours，非法忽略取默认 24）
 * - 后端 controller/performance.go:22-61 PerformanceStats 结构。
 *
 * GET /api/perf-metrics/summary?hours=N
 *   data: { summary?: { avg_latency_ms, success_rate, avg_tps } | null,
 *           window_start?, window_end?,
 *           models: [{ model_name, avg_latency_ms, success_rate, avg_tps,
 *                      recent_success_series?, request_count? }] }
 *
 * GET /api/perf-metrics?model=X&hours=N[&group=G]（controller/perf_metrics.go:44-79）
 *   data: { model_name, series_schema,
 *           summary?: { avg_latency_ms, success_rate, avg_tps } | null,
 *           series: [{ ts, avg_ttft_ms, avg_latency_ms, success_rate, avg_tps }],
 *           window_start, window_end,
 *           groups: [{ group, avg_ttft_ms, avg_latency_ms, success_rate, avg_tps,
 *                      series: [...] }] }
 *   注意：所有 success_rate 均为 0..100 百分数。
 *
 * GET /api/performance/stats（Root）
 *   data: { cache_stats, memory_stats: { alloc, total_alloc, sys, num_gc, num_goroutine },
 *           disk_cache_info: { path, exists, file_count, total_size },
 *           disk_space_info: { used_percent },
 *           config: { disk_cache_enabled, disk_cache_threshold_mb, disk_cache_max_size_mb,
 *                     disk_cache_path, is_running_in_container, monitor_enabled,
 *                     monitor_cpu_threshold, monitor_memory_threshold, monitor_disk_threshold } }
 */

export const PERF_HOURS_OPTIONS = [
  { value: 1, label: '近 1 小时' },
  { value: 6, label: '近 6 小时' },
  { value: 24, label: '近 24 小时' },
  { value: 72, label: '近 3 天' },
  { value: 168, label: '近 7 天' },
];

export const DEFAULT_PERF_HOURS = 24;

export function normalizePerfHours(hours: unknown): number {
  const n = Number(hours);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_PERF_HOURS;
}

/**
 * 模型性能汇总。返回解包后的 data。
 */
export async function getPerfSummary(
  hours?: unknown,
): Promise<PerfSummary | null> {
  const res = await API.get('/api/perf-metrics/summary', {
    params: { hours: normalizePerfHours(hours) },
  });
  const data = serviceData(res, '获取模型性能数据失败');
  if (!data) return null;
  if (!isPerfSummary(data)) throw new Error('获取模型性能数据失败');
  return data;
}

/**
 * 单个模型的性能明细（分分组 + 时间序列）。返回解包后的 data。
 * group 为空表示全部允许分组的汇总。
 */
export async function getPerfMetrics(
  modelName: string,
  hours?: unknown,
  group?: string,
): Promise<PerfMetrics | null> {
  const params: { hours: number; group?: string } = {
    hours: normalizePerfHours(hours),
  };
  const g = typeof group === 'string' ? group.trim() : '';
  if (g) {
    params.group = g;
  }
  const res = await API.get('/api/perf-metrics', {
    params: { ...params, model: modelName },
  });
  const data = serviceData(res, '获取模型性能数据失败');
  if (!data) return null;
  if (!isPerfMetrics(data)) throw new Error('获取模型性能数据失败');
  return data;
}

/**
 * 系统性能统计（Root）。返回解包后的 data。
 */
export async function getPerformanceStats(): Promise<PerformanceStats | null> {
  const res = await API.get('/api/performance/stats');
  const data = serviceData(res, '获取系统性能数据失败');
  if (!data) return null;
  if (!isPerformanceStats(data)) throw new Error('获取系统性能数据失败');
  return data;
}

/**
 * 清理不活跃磁盘缓存（Root）。
 */
export async function clearDiskCache(): Promise<string | undefined> {
  const res = await API.delete('/api/performance/disk_cache');
  const body = res.data;
  if (!isObject(body) || !body.success)
    throw new Error(
      serverMessage(
        isObject(body) ? body.message : undefined,
        '清理磁盘缓存失败',
      ),
    );
  return isString(body.message) ? body.message : undefined;
}

/**
 * 重置性能统计（Root）。
 */
export async function resetPerformanceStats(): Promise<string | undefined> {
  const res = await API.post('/api/performance/reset_stats');
  const body = res.data;
  if (!isObject(body) || !body.success)
    throw new Error(
      serverMessage(isObject(body) ? body.message : undefined, '重置统计失败'),
    );
  return isString(body.message) ? body.message : undefined;
}

/**
 * 强制执行 GC（Root）。
 */
export async function forceGC(): Promise<string | undefined> {
  const res = await API.post('/api/performance/gc');
  const body = res.data;
  if (!isObject(body) || !body.success)
    throw new Error(
      serverMessage(isObject(body) ? body.message : undefined, '执行 GC 失败'),
    );
  return isString(body.message) ? body.message : undefined;
}

export function formatBytes(bytes: unknown): string {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = n;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 2)} ${units[unit]}`;
}

/**
 * success_rate 后端已是 0..100 的百分数（pkg/perf_metrics successRate() 乘 100，
 * summary 再 round 到两位），这里只做展示格式化，不要再乘 100。
 */
export function formatSuccessRate(rate: unknown): string {
  const n = Number(rate);
  if (!Number.isFinite(n)) return '-';
  return `${n.toFixed(2)}%`;
}

export function formatLatency(ms: unknown): string {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '-';
  return `${Math.round(n)} ms`;
}

export function formatTps(tps: unknown): string {
  const n = Number(tps);
  if (!Number.isFinite(n)) return '-';
  return n.toFixed(2);
}

/**
 * 模型性能表数据源。
 */
export function buildPerfModelRows(
  models: PerfModelSummary[] | null | undefined,
) {
  return (Array.isArray(models) ? models : []).map((m, index) => ({
    key: m?.model_name || `model-${index}`,
    model_name: m?.model_name || '-',
    avg_latency_ms: Number(m?.avg_latency_ms || 0),
    latency_label: formatLatency(m?.avg_latency_ms),
    success_rate: Number(m?.success_rate || 0),
    success_rate_label: formatSuccessRate(m?.success_rate),
    avg_tps: Number(m?.avg_tps || 0),
    tps_label: formatTps(m?.avg_tps),
    request_count: Number(m?.request_count || 0),
  }));
}

/**
 * 可用性迷你柱图（sparkline）数据与样式。阈值/配色对齐新版
 * web/src/features/performance-metrics/lib/format.ts 与
 * web/src/features/pricing/components/model-perf-badge.tsx。
 */
export const AVAILABILITY_SAMPLE_LIMIT = 24;

export function successRateLevel(rate: unknown): SuccessRateLevel {
  const n = Number(rate);
  if (!Number.isFinite(n)) return 'unknown';
  if (n >= 100) return 'excellent';
  if (n >= 90) return 'good';
  if (n >= 70) return 'warning';
  return 'critical';
}

const SUCCESS_RATE_COLOR = {
  excellent: '#10b981',
  good: '#34d399',
  warning: '#f59e0b',
  critical: '#ef4444',
  unknown: '#9ca3af',
};

export function successRateColor(rate: unknown): string {
  return SUCCESS_RATE_COLOR[successRateLevel(rate)];
}

// 越差的小时柱子越矮，便于扫视异常时段。
export function availabilityBarHeight(rate: unknown): number {
  const n = Number(rate);
  if (!Number.isFinite(n)) return 40;
  if (n >= 99.9) return 100;
  if (n >= 99) return 88;
  if (n >= 95) return 72;
  if (n >= 90) return 55;
  return 40;
}

/**
 * 把 { ts, success_rate } 序列整理成 sparkline 采样点：丢弃缺字段的点，
 * 按时间升序，只保留最近 limit 个小时（与新版 model-perf-badge.tsx 一致）。
 */
export function buildAvailabilityPoints(
  series: (AvailabilityInput | null)[] | null | undefined,
  limit = AVAILABILITY_SAMPLE_LIMIT,
): AvailabilityPoint[] {
  return (Array.isArray(series) ? series : [])
    .filter((point) => {
      const ts = Number(point?.ts);
      const rate = Number(point?.success_rate);
      return (
        Number.isFinite(ts) && Number.isFinite(rate) && rate >= 0 && rate <= 100
      );
    })
    .map((point) => ({
      ts: Number(point?.ts),
      rate: Number(point?.success_rate),
    }))
    .sort((a, b) => a.ts - b.ts)
    .slice(-limit);
}

/**
 * bucket_time 可为 minute/5min/hour（setting/perf_metrics_setting/config.go:27-38），
 * 最细到分钟，因此 HH:mm 在同一窗口内不会重复，可直接作为类目轴的刻度。
 */
export function formatPerfTimeLabel(ts: unknown): string {
  const date = new Date(Number(ts) * 1000);
  if (!Number.isFinite(date.getTime())) return '-';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

// 接口已按 hours 开窗，这里只是 bucket_time=minute 时的点数安全阀。
export const LATENCY_POINT_LIMIT = 240;

/**
 * 延迟趋势折线数据点。丢弃 avg_ttft_ms <= 0 的桶（非流式请求不记录 TTFT），
 * 规则对齐新版 web/src/features/pricing/components/model-details-performance.tsx
 * 的 toLatencySeries()。
 */
export function buildLatencyPoints(
  series: (LatencyInput | null)[] | null | undefined,
  limit = LATENCY_POINT_LIMIT,
): LatencyPoint[] {
  return (Array.isArray(series) ? series : [])
    .filter((point) => {
      const ts = Number(point?.ts);
      const ttft = Number(point?.avg_ttft_ms);
      return Number.isFinite(ts) && Number.isFinite(ttft) && ttft > 0;
    })
    .sort((a, b) => Number(a?.ts) - Number(b?.ts))
    .slice(-limit)
    .map((point) => ({
      label: formatPerfTimeLabel(point?.ts),
      ttft: Number(point?.avg_ttft_ms),
    }));
}
