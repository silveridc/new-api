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

import type {
  ComponentProps,
  CSSProperties,
  MouseEventHandler,
  ReactNode,
} from 'react';
import type { TFunction } from 'i18next';
import type { Avatar, Card } from '@douyinfe/semi-ui';
import type { VChartProps } from '@visactor/react-vchart';

type AvatarProps = ComponentProps<typeof Avatar>;
type CardProps = ComponentProps<typeof Card>;

/** Query snapshot applied to all dashboard panels, separate from the draft form. */
export interface DashboardQuery {
  startTimestamp: number;
  endTimestamp: number;
  defaultTime: string;
  username: string;
}

export interface DashboardInputs {
  username: string;
  token_name: string;
  model_name: string;
  start_timestamp: string;
  end_timestamp: string;
  channel: string;
  data_export_default_time: string;
}

export interface DashboardQuotaRow {
  count: number;
  model_name: string;
  quota: number;
  created_at: number;
  token_used?: number;
}

export interface DashboardUserQuotaRow {
  username: string;
  quota: number;
  created_at: number;
}

export interface DashboardTrendData {
  balance: number[];
  usedQuota: number[];
  requestCount: number[];
  times: number[];
  consumeQuota: number[];
  tokens: number[];
  rpm: number[];
  tpm: number[];
}

export interface DashboardPieDatum {
  type: string;
  value: number | string;
}

export interface DashboardLineDatum {
  Time: string;
  Model: string;
  rawQuota: number;
  Usage: number | string;
  TimeSum?: number;
}

export interface DashboardCountDatum {
  Time: string;
  Model: string;
  Count: number;
}

export interface DashboardPerformanceMetrics {
  avgRPM: string;
  avgTPM: string;
  timeDiff: number;
}

export interface DashboardStatItem {
  title: string;
  value: ReactNode;
  icon: ReactNode;
  avatarColor: AvatarProps['color'];
  trendData: number[];
  trendColor: string;
  onClick?: MouseEventHandler<HTMLDivElement>;
}

export interface DashboardStatGroup {
  title: ReactNode;
  color: string;
  items: DashboardStatItem[];
}

export interface DashboardPanelProps {
  CARD_PROPS: CardProps;
  ILLUSTRATION_SIZE: CSSProperties;
  t: TFunction;
}

export interface DashboardChartPanelProps {
  t: TFunction;
  isAdminUser?: boolean;
  appliedQuery?: DashboardQuery;
}

export type DashboardChartConfig = VChartProps['options'];

export interface DashboardUptimeMonitor {
  name: string;
  status: number;
  group?: string;
  uptime?: number;
}

export interface DashboardUptimeGroup {
  categoryName: string;
  monitors?: DashboardUptimeMonitor[];
}

export interface HeaderNavModule {
  enabled?: unknown;
  requireAuth?: unknown;
}

export type HeaderNavModules = Record<string, unknown>;

export interface MainNavLink {
  text: string;
  itemKey: string;
  to?: string;
  isExternal?: boolean;
  externalLink?: string;
}

/** Configuration extensions are retained as unknown until read by a consumer. */
export type SidebarSection = Record<string, unknown>;
export type SidebarConfig = Record<string, SidebarSection>;

export interface UserPermissions {
  sidebar_settings?: unknown;
  sidebar_modules?: Record<string, unknown>;
}

export function isDashboardRecord(
  value: unknown,
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isDashboardQuotaRow(
  value: unknown,
): value is DashboardQuotaRow {
  return (
    isDashboardRecord(value) &&
    typeof value.count === 'number' &&
    typeof value.model_name === 'string' &&
    typeof value.quota === 'number' &&
    typeof value.created_at === 'number' &&
    (value.token_used === undefined || typeof value.token_used === 'number')
  );
}

export function isDashboardUserQuotaRow(
  value: unknown,
): value is DashboardUserQuotaRow {
  return (
    isDashboardRecord(value) &&
    typeof value.username === 'string' &&
    typeof value.quota === 'number' &&
    typeof value.created_at === 'number'
  );
}

export function isDashboardUptimeMonitor(
  value: unknown,
): value is DashboardUptimeMonitor {
  return (
    isDashboardRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.status === 'number' &&
    (value.group === undefined || typeof value.group === 'string') &&
    (value.uptime === undefined || typeof value.uptime === 'number')
  );
}

export function isDashboardUptimeGroup(
  value: unknown,
): value is DashboardUptimeGroup {
  return (
    isDashboardRecord(value) &&
    typeof value.categoryName === 'string' &&
    (value.monitors === undefined ||
      (Array.isArray(value.monitors) &&
        value.monitors.every(isDashboardUptimeMonitor)))
  );
}
