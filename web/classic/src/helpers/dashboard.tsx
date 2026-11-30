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

import React from 'react';
import type { ComponentType, Dispatch, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type { IChartSpec, ILineChartSpec } from '@visactor/vchart';
import { chartColor } from './chartSpec';
import type {
  DashboardQuotaRow,
  DashboardTrendData,
  DashboardUserQuotaRow,
  DashboardUptimeMonitor,
} from '../types/dashboard-hooks';
import { Progress, Divider, Empty } from '@douyinfe/semi-ui';
import {
  IllustrationConstruction,
  IllustrationConstructionDark,
} from '@douyinfe/semi-illustrations';
import {
  timestamp2string,
  timestamp2string1,
  isDataCrossYear,
  copy,
  showSuccess,
} from './utils';
import {
  STORAGE_KEYS,
  DEFAULT_TIME_INTERVALS,
  DEFAULTS,
  ILLUSTRATION_SIZE,
} from '../constants/dashboard.constants';

// ========== 时间相关工具函数 ==========
export interface RawDataSummary {
  totalQuota: number;
  totalTimes: number;
  totalTokens: number;
  uniqueModels: Set<string>;
  timePoints: string[];
  timeQuotaMap: Map<string, number>;
  timeTokensMap: Map<string, number>;
  timeCountMap: Map<string, number>;
}

export interface AggregatedModelDatum {
  time: string;
  model: string;
  quota: number;
  count: number;
}

type UptimeStatusMap = Record<number, { color: string; text: string }>;

export const getDefaultTime = (): string => {
  return localStorage.getItem(STORAGE_KEYS.DATA_EXPORT_DEFAULT_TIME) || 'hour';
};

export const getTimeInterval = (
  timeType: string,
  isSeconds = false,
): number => {
  const intervals = Object.hasOwn(DEFAULT_TIME_INTERVALS, timeType)
    ? DEFAULT_TIME_INTERVALS[timeType as keyof typeof DEFAULT_TIME_INTERVALS]
    : DEFAULT_TIME_INTERVALS.hour;
  return isSeconds ? intervals.seconds : intervals.minutes;
};

export const getInitialTimestamp = () => {
  const defaultTime = getDefaultTime();
  const now = new Date().getTime() / 1000;

  switch (defaultTime) {
    case 'hour':
      return timestamp2string(now - 86400);
    case 'week':
      return timestamp2string(now - 86400 * 30);
    default:
      return timestamp2string(now - 86400 * 7);
  }
};

// ========== 数据处理工具函数 ==========
export const updateMapValue = <Key,>(
  map: Map<Key, number>,
  key: Key,
  value: number,
): void => {
  if (!map.has(key)) {
    map.set(key, 0);
  }
  map.set(key, (map.get(key) ?? 0) + value);
};

export const initializeMaps = <Key,>(
  key: Key,
  ...maps: Map<Key, number>[]
): void => {
  maps.forEach((map) => {
    if (!map.has(key)) {
      map.set(key, 0);
    }
  });
};

// ========== 图表相关工具函数 ==========
export const updateChartSpec = <Spec extends IChartSpec, Datum extends object>(
  setterFunc: Dispatch<SetStateAction<Spec>>,
  newData: Datum[],
  subtitle: string,
  newColors: Record<string, string>,
  dataId: string,
): void => {
  setterFunc((prev) => ({
    ...prev,
    data: [{ id: dataId, values: newData }],
    title: {
      ...prev.title,
      subtext: subtitle,
    },
    color: chartColor({ specified: newColors }),
  }));
};

export const getTrendSpec = (
  data: number[],
  color: string,
): ILineChartSpec => ({
  type: 'line',
  data: [{ id: 'trend', values: data.map((val, idx) => ({ x: idx, y: val })) }],
  xField: 'x',
  yField: 'y',
  height: 40,
  width: 100,
  axes: [
    {
      orient: 'bottom',
      visible: false,
    },
    {
      orient: 'left',
      visible: false,
    },
  ],
  padding: 0,
  autoFit: false,
  legends: { visible: false },
  tooltip: { visible: false },
  crosshair: { xField: { visible: false }, yField: { visible: false } },
  line: {
    style: {
      stroke: color,
      lineWidth: 2,
    },
  },
  point: {
    visible: false,
  },
  background: {
    fill: 'transparent',
  },
});

// ========== UI 工具函数 ==========
export const createSectionTitle = (
  Icon: ComponentType<{ size?: number }>,
  text: string,
): React.ReactElement => (
  <div className='flex items-center gap-2'>
    <Icon size={16} />
    {text}
  </div>
);

export const createFormField = <Props extends object>(
  Component: ComponentType<Props>,
  props: Props,
  FORM_FIELD_PROPS: Partial<Props>,
): React.ReactElement => <Component {...FORM_FIELD_PROPS} {...props} />;

// ========== 操作处理函数 ==========
export const handleCopyUrl = async (
  url: string,
  t: TFunction,
): Promise<void> => {
  if (await copy(url)) {
    showSuccess(t('复制成功'));
  }
};

export const handleSpeedTest = (apiUrl: string): void => {
  const encodedUrl = encodeURIComponent(apiUrl);
  const speedTestUrl = `https://www.itdog.cn/http/${encodedUrl}`;
  window.open(speedTestUrl, '_blank', 'noopener,noreferrer');
};

// ========== 状态映射函数 ==========
export const getUptimeStatusColor = (
  status: number,
  uptimeStatusMap: UptimeStatusMap,
): string => uptimeStatusMap[status]?.color || '#8b9aa7';

export const getUptimeStatusText = (
  status: number,
  uptimeStatusMap: UptimeStatusMap,
  t: TFunction,
): string => uptimeStatusMap[status]?.text || t('未知');

// ========== 监控列表渲染函数 ==========
export const renderMonitorList = (
  monitors: DashboardUptimeMonitor[] | null | undefined,
  getUptimeStatusColor: (status: number) => string,
  getUptimeStatusText: (status: number) => string,
  t: TFunction,
): React.ReactNode => {
  if (!monitors || monitors.length === 0) {
    return (
      <div className='flex justify-center items-center py-4'>
        <Empty
          image={<IllustrationConstruction style={ILLUSTRATION_SIZE} />}
          darkModeImage={
            <IllustrationConstructionDark style={ILLUSTRATION_SIZE} />
          }
          title={t('暂无监控数据')}
        />
      </div>
    );
  }

  const grouped: Record<string, DashboardUptimeMonitor[]> = {};
  monitors.forEach((m) => {
    const g = m.group || '';
    if (!grouped[g]) grouped[g] = [];
    grouped[g].push(m);
  });

  const renderItem = (
    monitor: DashboardUptimeMonitor,
    idx: number,
  ): React.ReactElement => (
    <div key={idx} className='p-2 hover:bg-white rounded-lg transition-colors'>
      <div className='flex items-center justify-between mb-1'>
        <div className='flex items-center gap-2'>
          <div
            className='w-2 h-2 rounded-full flex-shrink-0'
            style={{ backgroundColor: getUptimeStatusColor(monitor.status) }}
          />
          <span className='text-sm font-medium text-gray-900'>
            {monitor.name}
          </span>
        </div>
        <span className='text-xs text-gray-500'>
          {((monitor.uptime || 0) * 100).toFixed(2)}%
        </span>
      </div>
      <div className='flex items-center gap-2'>
        <span className='text-xs text-gray-500'>
          {getUptimeStatusText(monitor.status)}
        </span>
        <div className='flex-1'>
          <Progress
            percent={(monitor.uptime || 0) * 100}
            showInfo={false}
            aria-label={`${monitor.name} uptime`}
            stroke={getUptimeStatusColor(monitor.status)}
          />
        </div>
      </div>
    </div>
  );

  return Object.entries(grouped).map(([gname, list]) => (
    <div key={gname || 'default'} className='mb-2'>
      {gname && (
        <>
          <div className='text-md font-semibold text-gray-500 px-2 py-1'>
            {gname}
          </div>
          <Divider />
        </>
      )}
      {list.map(renderItem)}
    </div>
  ));
};

// ========== 数据处理函数 ==========
export const processRawData = (
  data: DashboardQuotaRow[],
  dataExportDefaultTime: string,
  initializeMaps: (key: string, ...maps: Map<string, number>[]) => void,
  updateMapValue: (
    map: Map<string, number>,
    key: string,
    value: number,
  ) => void,
): RawDataSummary => {
  const result: RawDataSummary = {
    totalQuota: 0,
    totalTimes: 0,
    totalTokens: 0,
    uniqueModels: new Set(),
    timePoints: [],
    timeQuotaMap: new Map(),
    timeTokensMap: new Map(),
    timeCountMap: new Map(),
  };

  // 检查数据是否跨年
  const showYear = isDataCrossYear(data.map((item) => item.created_at));

  data.forEach((item) => {
    result.uniqueModels.add(item.model_name);
    result.totalTokens += Number(item.token_used);
    result.totalQuota += item.quota;
    result.totalTimes += item.count;

    const timeKey = timestamp2string1(
      item.created_at,
      dataExportDefaultTime,
      showYear,
    );
    if (!result.timePoints.includes(timeKey)) {
      result.timePoints.push(timeKey);
    }

    initializeMaps(
      timeKey,
      result.timeQuotaMap,
      result.timeTokensMap,
      result.timeCountMap,
    );
    updateMapValue(result.timeQuotaMap, timeKey, item.quota);
    updateMapValue(result.timeTokensMap, timeKey, Number(item.token_used));
    updateMapValue(result.timeCountMap, timeKey, item.count);
  });

  result.timePoints.sort();
  return result;
};

export const calculateTrendData = (
  timePoints: string[],
  timeQuotaMap: Map<string, number>,
  timeTokensMap: Map<string, number>,
  timeCountMap: Map<string, number>,
  dataExportDefaultTime: string,
): DashboardTrendData => {
  const quotaTrend = timePoints.map((time) => timeQuotaMap.get(time) || 0);
  const tokensTrend = timePoints.map((time) => timeTokensMap.get(time) || 0);
  const countTrend = timePoints.map((time) => timeCountMap.get(time) || 0);

  const rpmTrend: number[] = [];
  const tpmTrend: number[] = [];

  if (timePoints.length >= 2) {
    const interval = getTimeInterval(dataExportDefaultTime);

    for (let i = 0; i < timePoints.length; i++) {
      rpmTrend.push(Number(timeCountMap.get(timePoints[i])) / interval);
      tpmTrend.push(Number(timeTokensMap.get(timePoints[i])) / interval);
    }
  }

  return {
    balance: [],
    usedQuota: [],
    requestCount: [],
    times: countTrend,
    consumeQuota: quotaTrend,
    tokens: tokensTrend,
    rpm: rpmTrend,
    tpm: tpmTrend,
  };
};

export const aggregateDataByTimeAndModel = (
  data: DashboardQuotaRow[],
  dataExportDefaultTime: string,
): Map<string, AggregatedModelDatum> => {
  const aggregatedData = new Map<string, AggregatedModelDatum>();

  // 检查数据是否跨年
  const showYear = isDataCrossYear(data.map((item) => item.created_at));

  data.forEach((item) => {
    const timeKey = timestamp2string1(
      item.created_at,
      dataExportDefaultTime,
      showYear,
    );
    const modelKey = item.model_name;
    const key = `${timeKey}-${modelKey}`;

    if (!aggregatedData.has(key)) {
      aggregatedData.set(key, {
        time: timeKey,
        model: modelKey,
        quota: 0,
        count: 0,
      });
    }

    const existing = aggregatedData.get(key);
    if (existing) {
      existing.quota += item.quota;
      existing.count += item.count;
    }
  });

  return aggregatedData;
};

export const generateChartTimePoints = (
  aggregatedData: Map<string, AggregatedModelDatum>,
  data: DashboardQuotaRow[],
  dataExportDefaultTime: string,
): string[] => {
  let chartTimePoints = Array.from(
    new Set([...aggregatedData.values()].map((d) => d.time)),
  );

  if (chartTimePoints.length < DEFAULTS.MAX_TREND_POINTS) {
    const lastTime = Math.max(...data.map((item) => item.created_at));
    const interval = getTimeInterval(dataExportDefaultTime, true);

    // 生成时间点数组，用于检查是否跨年
    const generatedTimestamps = Array.from(
      { length: DEFAULTS.MAX_TREND_POINTS },
      (_, i) => lastTime - (6 - i) * interval,
    );
    const showYear = isDataCrossYear(generatedTimestamps);

    chartTimePoints = generatedTimestamps.map((ts) =>
      timestamp2string1(ts, dataExportDefaultTime, showYear),
    );
  }

  return chartTimePoints;
};

// ========== 用户维度数据处理 ==========
export const processUserData = (
  data: DashboardUserQuotaRow[],
  dataExportDefaultTime: string,
  limit = 10,
) => {
  const userQuotaTotal = new Map<string, number>();
  data.forEach((item) => {
    const prev = userQuotaTotal.get(item.username) || 0;
    userQuotaTotal.set(item.username, prev + item.quota);
  });

  const sorted = Array.from(userQuotaTotal.entries()).sort(
    (a, b) => b[1] - a[1],
  );
  const topUsers = sorted.slice(0, limit).map(([u]) => u);
  const topUserSet = new Set(topUsers);

  const rankingData = sorted.slice(0, limit).map(([username, quota]) => ({
    User: username,
    Quota: quota,
  }));

  const showYear = isDataCrossYear(data.map((item) => item.created_at));

  const timeUserMap = new Map<string, { quota: number }>();
  const allTimePoints = new Set<string>();

  data.forEach((item) => {
    const timeKey = timestamp2string1(
      item.created_at,
      dataExportDefaultTime,
      showYear,
    );
    allTimePoints.add(timeKey);
    const user = topUserSet.has(item.username) ? item.username : null;
    if (!user) return;
    const key = `${timeKey}-${user}`;
    const prev = timeUserMap.get(key) || { quota: 0 };
    timeUserMap.set(key, { quota: prev.quota + item.quota });
  });

  const sortedTimePoints = Array.from(allTimePoints).sort();
  const trendData: { Time: string; User: string; Quota: number }[] = [];
  sortedTimePoints.forEach((time) => {
    topUsers.forEach((user) => {
      const key = `${time}-${user}`;
      const val = timeUserMap.get(key);
      trendData.push({
        Time: time,
        User: user,
        Quota: val?.quota || 0,
      });
    });
  });

  return { rankingData, trendData, topUsers };
};
