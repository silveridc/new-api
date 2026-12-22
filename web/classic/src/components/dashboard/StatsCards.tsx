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

import { memo, useMemo } from 'react';
import { Card, Avatar, Skeleton, Tag } from '@douyinfe/semi-ui';
import LazyDashboardChart from './LazyDashboardChart';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { ComponentProps } from 'react';
import type { DashboardStatGroup } from '../../types/dashboard-hooks';
import type { EChartsOption } from 'echarts';

const Trend = memo(function Trend(props: { data: number[]; color: string }) {
  const option: EChartsOption = useMemo(
    () => ({
      animation: true,
      animationDuration: 800,
      animationEasing: 'cubicOut',
      animationDurationUpdate: 500,
      animationEasingUpdate: 'cubicInOut',
      grid: { top: 2, bottom: 2, left: 1, right: 1 },
      xAxis: { type: 'category', show: false, boundaryGap: false },
      yAxis: { type: 'value', show: false },
      series: [
        {
          type: 'line',
          silent: true,
          smooth: 0.3,
          showSymbol: false,
          data: props.data,
          lineStyle: {
            width: 2,
            color: props.color,
            cap: 'round',
            join: 'round',
          },
          areaStyle: { color: props.color, opacity: 0.1 },
        },
      ],
    }),
    [props.data, props.color],
  );
  return <LazyDashboardChart option={option} />;
});

interface StatsCardsProps {
  groupedStatsData: DashboardStatGroup[];
  loading: boolean;
  CARD_PROPS: ComponentProps<typeof Card>;
}

const StatsCards = ({
  groupedStatsData,
  loading,
  CARD_PROPS,
}: StatsCardsProps) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <div className='mb-4'>
      <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4'>
        {groupedStatsData.map((group, idx) => (
          <Card
            key={idx}
            {...CARD_PROPS}
            className={`${group.color} border-0 !rounded-2xl w-full`}
            title={group.title}
          >
            <div className='space-y-4'>
              {group.items.map((item, itemIdx) => (
                <div
                  key={itemIdx}
                  className='flex items-center justify-between cursor-pointer'
                  onClick={item.onClick}
                >
                  <div className='flex items-center'>
                    <Avatar
                      className='mr-3'
                      size='small'
                      color={item.avatarColor}
                    >
                      {item.icon}
                    </Avatar>
                    <div>
                      <div className='text-xs text-gray-500'>{item.title}</div>
                      <div className='text-lg font-semibold'>
                        <Skeleton
                          loading={loading}
                          active
                          placeholder={
                            <Skeleton.Paragraph
                              rows={1}
                              style={{
                                width: '65px',
                                height: '24px',
                                marginTop: '4px',
                              }}
                            />
                          }
                        >
                          {item.value}
                        </Skeleton>
                      </div>
                    </div>
                  </div>
                  {item.title === t('当前余额') ? (
                    <Tag
                      color='white'
                      shape='circle'
                      size='large'
                      onClick={(e) => {
                        e.stopPropagation();
                        void navigate('/console/topup');
                      }}
                    >
                      {t('充值')}
                    </Tag>
                  ) : (
                    (loading ||
                      (item.trendData && item.trendData.length > 0)) && (
                      <div className='w-24 h-10'>
                        <Trend data={item.trendData} color={item.trendColor} />
                      </div>
                    )
                  )}
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};

export default StatsCards;
