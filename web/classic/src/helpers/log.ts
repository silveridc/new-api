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

export interface LogCostMetadata {
  violation_fee?: unknown;
  violation_fee_code?: unknown;
  violation_fee_marker?: unknown;
  actual_quota?: unknown;
  pre_consumed_quota?: unknown;
  user_group_ratio?: unknown;
  group_ratio?: unknown;
  admin_info?: { quota_saturation?: unknown; channel_ratio?: unknown };
}

/** Use historical log values only; the pre-group amount is a reverse estimate. */
export function getLogCostBreakdown(
  logType: number,
  quota: number,
  other: LogCostMetadata | null | undefined,
): { groupRatio: number | null; originalQuota: number | null } | null {
  if (
    logType !== 2 ||
    other?.violation_fee === true ||
    Boolean(other?.violation_fee_code) ||
    Boolean(other?.violation_fee_marker) ||
    other?.actual_quota != null ||
    other?.pre_consumed_quota != null ||
    !Number.isFinite(quota) ||
    quota < 0
  ) {
    return null;
  }
  const exclusive = other?.user_group_ratio;
  const group = other?.group_ratio;
  let groupRatio = null;
  if (
    typeof exclusive === 'number' &&
    Number.isFinite(exclusive) &&
    exclusive >= 0
  ) {
    groupRatio = exclusive;
  } else if (
    typeof group === 'number' &&
    Number.isFinite(group) &&
    group >= 0
  ) {
    groupRatio = group;
  }
  let originalQuota = null;
  if (
    groupRatio != null &&
    groupRatio > 0 &&
    !other?.admin_info?.quota_saturation
  ) {
    const derived = quota / groupRatio;
    if (Number.isFinite(derived)) originalQuota = derived;
  }
  return { groupRatio, originalQuota };
}

export function getLogChannelRatio(
  other: LogCostMetadata | null | undefined,
): number | null {
  const ratio = other?.admin_info?.channel_ratio;
  return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0
    ? ratio
    : null;
}

export function getLogOther(
  otherStr: string | object | number | boolean | null | undefined,
): unknown {
  if (otherStr === undefined || otherStr === null || otherStr === '') {
    return {};
  }
  if (typeof otherStr === 'object') {
    return otherStr;
  }
  try {
    const parsed: unknown = JSON.parse(String(otherStr));
    return parsed;
  } catch (e) {
    console.error(`Failed to parse record.other: "${otherStr}".`, e);
    return null;
  }
}
