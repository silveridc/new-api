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

import { render, screen, waitFor } from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { getInstanceByDom } from 'echarts/core';
import {
  aggregateDataByTimeAndModel,
  processUserData,
} from '../../../helpers/dashboard';
import { buildDashboardOption } from '../../../hooks/dashboard/chart-options';
import DashboardChart from '../DashboardChart';
import StatsCards from '../StatsCards';

const i18n = i18next.createInstance();
void i18n.init({ lng: 'zh-CN', resources: {}, initAsync: false });
const start = 1770000000;
const rows = [
  { model_name: 'a', count: 2, quota: 3, created_at: start },
  { model_name: 'a', count: 1, quota: 2, created_at: start },
  { model_name: 'b', count: 4, quota: 20, created_at: start + 3600 },
];

function modelChart(tab: string, data = rows, mobile = false) {
  const values = aggregateDataByTimeAndModel(data, 'hour');
  const chart = buildDashboardOption(
    tab,
    {
      names: [...new Set(data.map((row) => row.model_name))],
      times: [...new Set(Array.from(values.values(), (row) => row.time))],
      values,
      count: data.reduce((sum, row) => sum + row.count, 0),
      quota: data.reduce((sum, row) => sum + row.quota, 0),
    },
    undefined,
    mobile,
    i18n.t,
  );
  if (!chart) throw new Error('Missing model chart');
  return chart;
}

const originalRangeRect = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getBoundingClientRect',
);

beforeEach(() => {
  localStorage.setItem('quota_per_unit', '1000');
  localStorage.setItem('quota_display_type', 'USD');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: () => new DOMRect(0, 0, 100, 20),
  });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(368);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  localStorage.removeItem('quota_per_unit');
  localStorage.removeItem('quota_display_type');
  vi.unstubAllGlobals();
});

afterAll(() => {
  if (originalRangeRect)
    Object.defineProperty(
      Range.prototype,
      'getBoundingClientRect',
      originalRangeRect,
    );
  else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
});

describe('Dashboard charts', () => {
  it('sorts the HTML tooltip by quota, escapes series names, and formats total before rounding', () => {
    const { tooltip } = modelChart('1').option;
    if (
      !tooltip ||
      Array.isArray(tooltip) ||
      typeof tooltip.formatter !== 'function'
    ) {
      throw new Error('Missing axis tooltip');
    }
    expect(tooltip.renderMode).toBe('html');
    const points = [
      { name: '10:00', seriesName: 'a', value: 5, color: '#111' },
      { name: '10:00', seriesName: 'b<script>', value: 20, color: '#222' },
    ] as Parameters<typeof tooltip.formatter>[0];
    const formatted = tooltip.formatter(points, '', () => {});
    if (typeof formatted !== 'string') {
      throw new Error('Expected an HTML tooltip string');
    }
    expect(formatted).toContain('10:00');
    expect(formatted).toContain('总计：$0.0250');
    expect(formatted).toContain('b&lt;script&gt;');
    expect(formatted).not.toContain('<script>');
    expect(formatted).toContain('$0.0200');
    expect(formatted).toContain('$0.0050');
    expect(formatted.indexOf('$0.0200')).toBeLessThan(
      formatted.indexOf('$0.0050'),
    );
  });

  it('aggregates duplicate rows and fills missing hours without rounding the stacked quota', () => {
    const view = render(<DashboardChart {...modelChart('1')} />);
    const host = screen.getByRole('img', { name: '模型消耗分布' });
    const chart = getInstanceByDom(host);
    expect(chart?.getOption().series).toMatchObject([
      { name: 'a', data: [5, 0] },
      { name: 'b', data: [0, 20] },
    ]);
    view.rerender(<DashboardChart {...modelChart('2', rows.slice(0, 2))} />);
    expect(chart?.getOption().series).toMatchObject([{ name: 'a', data: [3] }]);
    view.unmount();
    expect(chart?.isDisposed()).toBe(true);
  });

  it('keeps a scrollable legend on narrow pie charts and shows the summed count', () => {
    const chart = modelChart('3', rows, true);
    render(<DashboardChart {...chart} />);
    expect(screen.getByText('总计：7')).toBeVisible();
    expect(chart.option.legend).toMatchObject({ type: 'scroll' });
    expect(chart.option.series).toMatchObject([
      {
        label: { show: false },
        data: [
          { name: 'b', value: 4 },
          { name: 'a', value: 3 },
        ],
      },
    ]);
  });

  it('merges calls beyond the first twenty models into the last ranking bar', () => {
    const data = Array.from({ length: 22 }, (_, index) => ({
      ...rows[0],
      model_name: 'm' + index,
      count: index + 1,
    }));
    const chart = modelChart('4', data);
    render(<DashboardChart {...chart} />);
    expect(chart.option.series).toHaveLength(21);
    expect(chart.option.series).toContainEqual(
      expect.objectContaining({ name: '其他' }),
    );
    const series = chart.option.series;
    if (!Array.isArray(series)) throw new Error('Missing ranking');
    expect(series.at(-1)).toHaveProperty('data.20', 3);
  });

  it('keeps administrator ranking and trend in the same order and clears empty results', () => {
    const users = processUserData(
      [
        { username: 'first', quota: 200, created_at: start },
        { username: 'second', quota: 400, created_at: start + 3600 },
      ],
      'hour',
    );
    const rank = buildDashboardOption('5', undefined, users, false, i18n.t);
    const trend = buildDashboardOption('6', undefined, users, false, i18n.t);
    expect(rank?.option.yAxis).toMatchObject({ data: ['second', 'first'] });
    expect(trend?.option.series).toMatchObject([
      { name: 'second', data: [0, 400] },
      { name: 'first', data: [200, 0] },
    ]);
    const empty = buildDashboardOption(
      '6',
      undefined,
      processUserData([], 'hour'),
      false,
      i18n.t,
    );
    expect(empty?.option.series).toEqual([]);
    expect(
      buildDashboardOption('5', undefined, undefined, false, i18n.t),
    ).toBeUndefined();
  });

  it('enables smooth animations and VChart-style visual polish across dashboard charts', () => {
    const line = modelChart('2');
    expect(line.option).toMatchObject({
      animation: true,
      animationThreshold: 5000,
      animationEasing: 'cubicOut',
    });
    expect(line.option.animationDuration).toBeGreaterThanOrEqual(800);
    expect(line.option.series).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'line', smooth: 0.3 }),
      ]),
    );

    const pie = modelChart('3');
    expect(pie.option.legend).toMatchObject({
      orient: 'vertical',
      left: 8,
      top: 'middle',
    });
    expect(pie.option.series).toMatchObject([
      {
        type: 'pie',
        padAngle: 1.5,
        animationType: 'expansion',
        emphasis: { scale: true },
      },
    ]);

    const rank = modelChart('4');
    expect(rank.option.series).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'bar',
          itemStyle: { borderRadius: [6, 6, 0, 0] },
        }),
      ]),
    );
  });

  it('renders StatsCards trend sparklines with smooth curve animation enabled', async () => {
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <StatsCards
            loading={false}
            CARD_PROPS={{}}
            groupedStatsData={[
              {
                title: '使用统计',
                color: 'bg-green-50',
                items: [
                  {
                    title: '统计次数',
                    value: 42,
                    icon: <span>icon</span>,
                    avatarColor: 'cyan',
                    trendData: [1, 3, 2, 5],
                    trendColor: '#06b6d4',
                  },
                ],
              },
            ]}
          />
        </MemoryRouter>
      </I18nextProvider>,
    );

    const sparklineHost = await waitFor(() => {
      const host = Array.from(container.querySelectorAll('div')).find((node) =>
        Boolean(getInstanceByDom(node)),
      );
      if (!host) throw new Error('Sparkline chart not mounted yet');
      return host;
    });
    const option = getInstanceByDom(sparklineHost)?.getOption();
    expect(option).toMatchObject({
      animation: true,
      animationThreshold: 5000,
      animationEasing: 'cubicOut',
      series: [{ type: 'line', smooth: 0.3, data: [1, 3, 2, 5] }],
    });
  });
});
