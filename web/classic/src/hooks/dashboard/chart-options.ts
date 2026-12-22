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

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const HTML_TOOLTIP_STYLE = {
  renderMode: 'html' as const,
  confine: true,
  transitionDuration: 0.25,
  backgroundColor: 'var(--semi-color-bg-3, rgba(255, 255, 255, 0.96))',
  borderColor: 'var(--semi-color-border, rgba(148, 163, 184, 0.25))',
  borderWidth: 1,
  padding: [10, 12] as [number, number],
  textStyle: { color: 'var(--semi-color-text-0, #1c1f23)', fontSize: 12 },
  extraCssText:
    'border-radius: 10px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12); backdrop-filter: blur(8px);',
};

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
  pointerType: 'line' | 'shadow' = 'line',
): TooltipComponentOption {
  return {
    ...HTML_TOOLTIP_STYLE,
    trigger: 'axis',
    axisPointer: {
      type: pointerType,
      animation: true,
      animationDurationUpdate: 200,
      lineStyle: { type: 'dashed', color: 'rgba(148, 163, 184, 0.55)' },
      shadowStyle: { color: 'rgba(59, 130, 246, 0.08)' },
    },
    formatter(params) {
      const points = Array.isArray(params) ? params : [params];
      const sum = points.reduce((n, point) => n + Number(point.value), 0);
      const header = escapeHtml(String(points[0]?.name ?? ''));
      const summary = `${escapeHtml(total)}：${escapeHtml(format(sum))}`;
      const rows = points
        .slice()
        .sort((a, b) => Number(b.value) - Number(a.value))
        .map((point) => {
          const color =
            typeof point.color === 'string'
              ? escapeHtml(point.color)
              : '#3b82f6';
          const name = escapeHtml(String(point.seriesName ?? ''));
          const val = escapeHtml(format(Number(point.value)));
          return `<div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:3px"><span style="display:inline-flex;align-items:center;gap:6px"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};flex-shrink:0"></span><span>${name}</span></span><span style="font-weight:600;font-variant-numeric:tabular-nums">${val}</span></div>`;
        })
        .join('');
      return `<div style="min-width:140px"><div style="font-weight:600;margin-bottom:4px">${header}</div><div style="font-weight:600;padding-bottom:4px;margin-bottom:4px;border-bottom:1px solid rgba(148,163,184,0.22)">${summary}</div>${rows}</div>`;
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
      animation: true,
      animationThreshold: 5000,
      animationDuration: 850,
      animationEasing: 'cubicOut',
      animationDurationUpdate: 500,
      animationEasingUpdate: 'cubicInOut',
      ...option,
    },
  });
  const tooltip: TooltipComponentOption = {
    ...HTML_TOOLTIP_STYLE,
    trigger: 'item',
  };
  const axisLabel = {
    hideOverlap: true,
    overflow: 'truncate' as const,
    width: mobile ? 66 : 110,
  };
  const xAxisChrome = {
    axisTick: { show: false },
    axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.3)' } },
  };
  const yAxisChrome = {
    splitLine: {
      lineStyle: {
        type: 'dashed' as const,
        color: 'rgba(148, 163, 184, 0.22)',
      },
    },
    axisLine: { show: false },
    axisTick: { show: false },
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
          axisTick: { show: false },
          axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.3)' } },
        },
        tooltip: {
          ...tooltip,
          valueFormatter: (value) => quota(Number(value)),
        },
        series: [
          {
            type: 'bar',
            barMaxWidth: 26,
            itemStyle: { borderRadius: [0, 6, 6, 0] },
            animationDuration: 800,
            animationDelay: (idx: number) => Math.min(idx * 35, 350),
            emphasis: {
              itemStyle: {
                borderColor: 'rgba(15, 23, 42, 0.35)',
                borderWidth: 1,
                shadowBlur: 8,
                shadowColor: 'rgba(0, 0, 0, 0.16)',
              },
            },
            blur: { itemStyle: { opacity: 0.35 } },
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
        ...xAxisChrome,
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: amount },
        ...yAxisChrome,
      },
      tooltip: axisTooltip(total, quota, 'line'),
      series: users.topUsers.map((name, index): LineSeriesOption => ({
        type: 'line',
        name,
        data: trends.get(name),
        smooth: 0.3,
        showSymbol: false,
        color: USER_COLORS[index],
        lineStyle: { width: 2.2 },
        areaStyle: { opacity: 0.18 },
        emphasis: { focus: 'series', scale: true },
        blur: { lineStyle: { opacity: 0.2 }, areaStyle: { opacity: 0.04 } },
        animationDuration: 900,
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
        };
        if (usage) {
          return {
            ...common,
            type: 'bar',
            stack: 'quota',
            barMaxWidth: 40,
            itemStyle: { borderRadius: [3, 3, 0, 0] },
            animationDuration: 800,
            animationDelay: (idx: number) => Math.min(idx * 20, 260),
            emphasis: {
              focus: 'series',
              itemStyle: {
                borderColor: 'rgba(15, 23, 42, 0.35)',
                borderWidth: 1,
                shadowBlur: 8,
                shadowColor: 'rgba(0, 0, 0, 0.16)',
              },
            },
            blur: { itemStyle: { opacity: 0.32 } },
          };
        }
        return {
          ...common,
          type: 'line',
          smooth: 0.3,
          symbol: 'circle',
          symbolSize: 6,
          showSymbol: !mobile,
          lineStyle: { width: 2.2 },
          areaStyle: { opacity: 0.06 },
          emphasis: {
            focus: 'series',
            scale: true,
            itemStyle: {
              borderWidth: 2,
              borderColor: '#fff',
              shadowBlur: 6,
            },
          },
          blur: { lineStyle: { opacity: 0.2 }, areaStyle: { opacity: 0.02 } },
          animationDuration: 900,
        };
      },
    );
    return chart(
      usage ? t('模型消耗分布') : t('调用趋势'),
      usage ? amount(models.quota) : count(models.count),
      {
        grid,
        legend,
        series,
        xAxis: {
          type: 'category',
          data: models.times,
          axisLabel,
          ...xAxisChrome,
        },
        yAxis: {
          type: 'value',
          axisLabel: { formatter: usage ? amount : count },
          ...yAxisChrome,
        },
        tooltip: axisTooltip(
          total,
          usage ? quota : count,
          usage ? 'shadow' : 'line',
        ),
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
    const pieLegend = mobile
      ? legend
      : {
          ...legend,
          orient: 'vertical' as const,
          left: 8,
          top: 'middle' as const,
          bottom: undefined,
          right: undefined,
        };
    return chart(t('模型调用次数占比'), count(models.count), {
      legend: pieLegend,
      tooltip: countTooltip,
      series: [
        {
          type: 'pie',
          center: mobile ? ['50%', '52%'] : ['60%', '54%'],
          radius: ['48%', '76%'],
          padAngle: 1.5,
          stillShowZeroSum: false,
          animationType: 'expansion',
          animationDuration: 850,
          animationEasing: 'cubicOut',
          label: { show: !mobile, overflow: 'truncate', width: 118 },
          labelLine: { smooth: 0.25, length: 14, length2: 10 },
          itemStyle: { borderRadius: 10 },
          emphasis: {
            scale: true,
            scaleSize: 10,
            itemStyle: {
              borderColor: 'rgba(15, 23, 42, 0.45)',
              borderWidth: 1,
              shadowBlur: 12,
              shadowColor: 'rgba(0, 0, 0, 0.2)',
            },
          },
          blur: { itemStyle: { opacity: 0.35 } },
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
      ...xAxisChrome,
    },
    yAxis: { type: 'value', axisLabel: { formatter: count }, ...yAxisChrome },
    tooltip: countTooltip,
    series: ranked.map((row, i): BarSeriesOption => ({
      type: 'bar',
      name: row.name,
      stack: 'rank',
      barMaxWidth: 36,
      color: modelToColor(row.name),
      itemStyle: { borderRadius: [6, 6, 0, 0] },
      animationDuration: 800,
      animationDelay: (idx: number) => Math.min(idx * 25, 320),
      emphasis: {
        focus: 'series',
        itemStyle: {
          borderColor: 'rgba(15, 23, 42, 0.35)',
          borderWidth: 1,
          shadowBlur: 8,
          shadowColor: 'rgba(0, 0, 0, 0.16)',
        },
      },
      blur: { itemStyle: { opacity: 0.32 } },
      data: ranked.map((_, index) => (index === i ? row.value : '-')),
    })),
  });
}
