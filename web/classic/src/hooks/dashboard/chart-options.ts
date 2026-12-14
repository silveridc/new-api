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
  EChartsOption,
  BarSeriesOption,
  LineSeriesOption,
  TooltipComponentOption,
} from 'echarts';
import type { TFunction } from 'i18next';
import { modelToColor, renderNumber, renderQuota } from '../../helpers';
import type {
  AggregatedModelDatum,
  processUserData,
} from '../../helpers/dashboard';

export interface ModelChartData {
  names: string[];
  times: string[];
  values: Map<string, AggregatedModelDatum>;
  quota: number;
  count: number;
}

export interface DashboardOption {
  label: string;
  option: EChartsOption;
}

const USER_COLORS = [
  '#3b82f6',
  '#ef4444',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#6366f1',
  '#14b8a6',
];
const MAX_RANK_MODELS = 20;
const quota = (value: number) => String(renderQuota(value, 4));
const count = (value: number) => String(renderNumber(value));
const amount = (value: number) => String(renderQuota(value, 2));

function axisTooltip(
  total: string,
  format: (value: number) => string,
): TooltipComponentOption {
  return {
    trigger: 'axis',
    confine: true,
    renderMode: 'richText',
    formatter(params) {
      const points = Array.isArray(params) ? params : [params];
      const sum = points.reduce((n, point) => n + Number(point.value), 0);
      return [
        points[0]?.name,
        total + '：' + format(sum),
        ...points
          .slice()
          .sort((a, b) => Number(b.value) - Number(a.value))
          .map(
            (point) => point.seriesName + '：' + format(Number(point.value)),
          ),
      ].join('\n');
    },
  };
}

export function buildDashboardOption(
  tab: string,
  models: ModelChartData | undefined,
  users: ReturnType<typeof processUserData> | undefined,
  mobile: boolean,
  t: TFunction,
): DashboardOption | undefined {
  const legend = {
    type: 'scroll' as const,
    bottom: 0,
    left: 8,
    right: 8,
    textStyle: { width: mobile ? 94 : 168, overflow: 'truncate' as const },
    tooltip: { show: true, confine: true },
  };
  const grid = { top: 66, left: 8, right: 14, bottom: 42, containLabel: true };
  const total = t('总计');
  const chart = (
    label: string,
    value: string,
    option: EChartsOption,
  ): DashboardOption => ({
    label,
    option: {
      title: {
        text: label,
        subtext: total + '：' + value,
        textStyle: { fontSize: 15 },
      },
      animationDuration: 300,
      ...option,
    },
  });
  const tooltip: TooltipComponentOption = {
    trigger: 'item',
    renderMode: 'richText',
    confine: true,
  };
  const axisLabel = {
    hideOverlap: true,
    overflow: 'truncate' as const,
    width: mobile ? 66 : 110,
  };

  if (tab === '5' || tab === '6') {
    if (!users) return;
    const sum = amount(users.rankingData.reduce((n, row) => n + row.Quota, 0));
    if (tab === '5') {
      return chart(t('用户消耗排行'), sum, {
        grid: { ...grid, right: 90, bottom: 8 },
        xAxis: { type: 'value', show: false },
        yAxis: {
          type: 'category',
          inverse: true,
          data: users.topUsers,
          axisLabel,
        },
        tooltip: {
          ...tooltip,
          valueFormatter: (value) => quota(Number(value)),
        },
        series: [
          {
            type: 'bar',
            label: {
              show: true,
              position: 'right',
              formatter: (p) => amount(Number(p.value)),
            },
            data: users.rankingData.map((row, index) => ({
              name: row.User,
              value: row.Quota,
              itemStyle: { color: USER_COLORS[index] },
            })),
          },
        ],
      });
    }
    const trends = new Map(
      users.topUsers.map((name) => [name, [] as number[]]),
    );
    for (const row of users.trendData) trends.get(row.User)?.push(row.Quota);
    return chart(t('用户消耗趋势'), sum, {
      grid,
      legend,
      xAxis: {
        type: 'category',
        data: [...new Set(users.trendData.map((row) => row.Time))],
        axisLabel,
      },
      yAxis: { type: 'value', axisLabel: { formatter: amount } },
      tooltip: axisTooltip(total, quota),
      series: users.topUsers.map((name, index): LineSeriesOption => ({
        type: 'line',
        name,
        data: trends.get(name),
        showSymbol: false,
        color: USER_COLORS[index],
        areaStyle: { opacity: 0.15 },
      })),
    });
  }
  if (!models || tab === '7' || tab === '8') return;
  if (tab === '1' || tab === '2') {
    const usage = tab === '1';
    const series = models.names.map(
      (name): BarSeriesOption | LineSeriesOption => {
        const data = models.times.map((time) => {
          const item = models.values.get(time + '-' + name);
          return (usage ? item?.quota : item?.count) ?? 0;
        });
        const common = {
          name,
          data,
          color: modelToColor(name),
          emphasis: { focus: 'series' as const },
        };
        if (usage) return { ...common, type: 'bar', stack: 'quota' };
        return { ...common, type: 'line', showSymbol: !mobile };
      },
    );
    return chart(
      usage ? t('模型消耗分布') : t('调用趋势'),
      usage ? amount(models.quota) : count(models.count),
      {
        grid,
        legend,
        series,
        xAxis: { type: 'category', data: models.times, axisLabel },
        yAxis: {
          type: 'value',
          axisLabel: { formatter: usage ? amount : count },
        },
        tooltip: axisTooltip(total, usage ? quota : count),
      },
    );
  }
  const sums = new Map<string, number>();
  for (const row of models.values.values())
    sums.set(row.model, (sums.get(row.model) ?? 0) + row.count);
  const ranked = Array.from(sums, ([name, value]) => ({ name, value })).sort(
    (a, b) => b.value - a.value,
  );
  const countTooltip: TooltipComponentOption = {
    ...tooltip,
    valueFormatter: (value) => count(Number(value)),
  };
  if (tab === '3') {
    return chart(t('模型调用次数占比'), count(models.count), {
      legend,
      tooltip: countTooltip,
      series: [
        {
          type: 'pie',
          center: ['50%', '52%'],
          radius: ['40%', '64%'],
          stillShowZeroSum: false,
          label: { show: !mobile, overflow: 'truncate', width: 118 },
          itemStyle: { borderRadius: 6 },
          data: ranked.map((row) => ({
            ...row,
            itemStyle: { color: modelToColor(row.name) },
          })),
        },
      ],
    });
  }
  if (tab !== '4') return;
  if (ranked.length > MAX_RANK_MODELS) {
    const other = ranked.splice(MAX_RANK_MODELS);
    ranked.push({
      name: t('其他'),
      value: other.reduce((n, row) => n + row.value, 0),
    });
  }
  return chart(t('模型调用次数排行'), count(models.count), {
    grid,
    legend,
    xAxis: {
      type: 'category',
      data: ranked.map((row) => row.name),
      axisLabel: { ...axisLabel, rotate: 30 },
    },
    yAxis: { type: 'value', axisLabel: { formatter: count } },
    tooltip: countTooltip,
    series: ranked.map((row, i): BarSeriesOption => ({
      type: 'bar',
      name: row.name,
      stack: 'rank',
      color: modelToColor(row.name),
      data: ranked.map((_, index) => (index === i ? row.value : '-')),
    })),
  });
}
