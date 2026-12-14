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

import { Card, Tabs, TabPane } from '@douyinfe/semi-ui';
import { PieChart } from 'lucide-react';
import LazyDashboardChart from './LazyDashboardChart';
import FlowPanel from './FlowPanel';
import ModelLatencyPanel from './ModelLatencyPanel';
import type { ComponentProps } from 'react';
import type { TFunction } from 'i18next';
import type { DashboardOption } from '../../hooks/dashboard/chart-options';
import type { DashboardQuery } from '../../types/dashboard-hooks';

interface ChartsPanelProps {
  activeChartTab: string;
  setActiveChartTab: (tab: string) => void;
  chart?: DashboardOption;
  isAdminUser: boolean;
  appliedQuery?: DashboardQuery;
  CARD_PROPS: ComponentProps<typeof Card>;
  FLEX_CENTER_GAP2?: string;
  hasApiInfoPanel?: boolean;
  t: TFunction;
}

const ChartsPanel = ({
  activeChartTab,
  setActiveChartTab,
  chart,
  isAdminUser,
  appliedQuery,
  CARD_PROPS,
  FLEX_CENTER_GAP2,
  hasApiInfoPanel,
  t,
}: ChartsPanelProps) => {
  return (
    <Card
      {...CARD_PROPS}
      className={`!rounded-2xl min-w-0 ${hasApiInfoPanel ? 'lg:col-span-3' : ''}`}
      title={
        <div className='flex flex-col lg:flex-row lg:items-center lg:justify-between w-full gap-3'>
          <div className={FLEX_CENTER_GAP2}>
            <PieChart size={16} />
            {t('模型数据分析')}
          </div>
          <Tabs
            type='slash'
            activeKey={activeChartTab}
            onChange={setActiveChartTab}
          >
            <TabPane tab={<span>{t('消耗分布')}</span>} itemKey='1' />
            <TabPane tab={<span>{t('调用趋势')}</span>} itemKey='2' />
            <TabPane tab={<span>{t('调用次数分布')}</span>} itemKey='3' />
            <TabPane tab={<span>{t('调用次数排行')}</span>} itemKey='4' />
            {isAdminUser && (
              <TabPane tab={<span>{t('用户消耗排行')}</span>} itemKey='5' />
            )}
            {isAdminUser && (
              <TabPane tab={<span>{t('用户消耗趋势')}</span>} itemKey='6' />
            )}
            {/* 流量分析所有用户可见（普通用户走 self 接口） */}
            <TabPane tab={<span>{t('流量分析')}</span>} itemKey='7' />
            <TabPane tab={<span>{t('模型耗时')}</span>} itemKey='8' />
          </Tabs>
        </div>
      }
      bodyStyle={{ padding: 0 }}
    >
      {activeChartTab === '7' ? (
        // 流量分析自带工具栏和 420px 图表，不能塞进 h-96（384px）的固定容器，
        // 否则卡片底部会把桑基图裁掉。
        <div className='p-2'>
          <FlowPanel
            isAdminUser={isAdminUser}
            appliedQuery={appliedQuery}
            t={t}
          />
        </div>
      ) : (
        <div className='h-96 p-2'>
          {chart && (
            <LazyDashboardChart
              key={activeChartTab}
              option={chart.option}
              label={chart.label}
            />
          )}
          {activeChartTab === '8' && (
            <ModelLatencyPanel
              isAdminUser={isAdminUser}
              appliedQuery={appliedQuery}
              t={t}
            />
          )}
        </div>
      )}
    </Card>
  );
};

export default ChartsPanel;
