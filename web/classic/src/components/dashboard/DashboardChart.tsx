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

import { useEffect, useRef } from 'react';
import { init, use as registerCharts } from 'echarts/core';
import type { ECharts } from 'echarts/core';
import type { EChartsOption } from 'echarts';
import { BarChart, LineChart, PieChart, SankeyChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { LegacyGridContainLabel } from 'echarts/features';
import { useActualTheme } from '../../context/Theme';

registerCharts([
  BarChart,
  LineChart,
  PieChart,
  SankeyChart,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  LegacyGridContainLabel,
  SVGRenderer,
]);

export default function DashboardChart(props: {
  option: EChartsOption;
  label?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ECharts | null>(null);
  const theme = useActualTheme();

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const chart = init(element, theme === 'dark' ? 'dark' : undefined, {
      renderer: 'svg',
    });
    instance.current = chart;
    const resize = () => {
      if (element.clientWidth && element.clientHeight) chart.resize();
    };
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    if (observer) observer.observe(element);
    else window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      instance.current = null;
      chart.dispose();
    };
  }, [theme]);

  useEffect(() => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    instance.current?.setOption(
      {
        backgroundColor: 'transparent',
        animation: true,
        animationThreshold: 5000,
        animationDuration: 850,
        animationEasing: 'cubicOut',
        animationDurationUpdate: 500,
        animationEasingUpdate: 'cubicInOut',
        ...props.option,
        ...(reducedMotion ? { animation: false } : {}),
      },
      { notMerge: true },
    );
  }, [props.option, theme]);

  return (
    <div
      ref={host}
      role={props.label ? 'img' : undefined}
      aria-label={props.label}
      aria-hidden={!props.label}
      className='h-full w-full min-w-0'
    />
  );
}
