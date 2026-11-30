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

import React, { useEffect, useMemo, useState } from 'react';
import { Spin, Table, Tag, Typography } from '@douyinfe/semi-ui';
import { API, showError } from '../../helpers';
import axios from 'axios';
import type { ColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import type { DashboardChartPanelProps } from '../../types/dashboard-hooks';
import type { PerfModelSummary } from '../../services/performance';

type ModelLatencyRow = PerfModelSummary & { avg_latency_ms: number };

function formatLatency(ms: number | undefined): string {
  if (!ms || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/**
 * 每个模型在统计窗口内的平均请求耗时，数据来自 /api/perf-metrics/summary。
 */
const ModelLatencyPanel = ({
  t,
  isAdminUser = false,
  appliedQuery,
}: DashboardChartPanelProps) => {
  const [rows, setRows] = useState<ModelLatencyRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!appliedQuery) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const endpoint = isAdminUser
          ? '/api/data/perf-metrics/summary'
          : '/api/perf-metrics/summary';
        const res = await API.get<{
          success: boolean;
          message?: string;
          data?: { models?: PerfModelSummary[] };
        }>(endpoint, {
          disableDuplicate: true,
          params: {
            start_timestamp: appliedQuery.startTimestamp,
            end_timestamp: appliedQuery.endTimestamp,
          },
        });
        if (cancelled) return;
        if (!res.data?.success) {
          showError(res.data?.message || t('获取模型耗时失败'));
          setRows([]);
          return;
        }
        const models = res.data.data?.models || [];
        setRows(
          models
            .filter(
              (item): item is ModelLatencyRow =>
                typeof item.avg_latency_ms === 'number' &&
                item.avg_latency_ms > 0,
            )
            .sort((a, b) => b.avg_latency_ms - a.avg_latency_ms),
        );
      } catch (error) {
        if (!cancelled) {
          const body: unknown = axios.isAxiosError(error)
            ? error.response?.data
            : undefined;
          const message =
            body !== null &&
            typeof body === 'object' &&
            'message' in body &&
            typeof body.message === 'string'
              ? body.message
              : t('获取模型耗时失败');
          showError(message);
          setRows([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [appliedQuery, isAdminUser, t]);

  const maxLatency = useMemo(
    () => rows.reduce((max, row) => Math.max(max, row.avg_latency_ms), 0),
    [rows],
  );

  const columns = useMemo<ColumnProps<ModelLatencyRow>[]>(
    () => [
      {
        title: t('模型'),
        dataIndex: 'model_name',
        ellipsis: true,
        render: (_value: unknown, record) => (
          <Typography.Text ellipsis={{ showTooltip: true }}>
            {record.model_name}
          </Typography.Text>
        ),
      },
      {
        title: t('平均耗时'),
        dataIndex: 'avg_latency_ms',
        width: 220,
        render: (_value: unknown, record) => (
          <div className='flex items-center gap-2'>
            <div className='h-2 flex-1 rounded bg-slate-100 dark:bg-slate-700 overflow-hidden'>
              <div
                className='h-full rounded bg-slate-500 dark:bg-slate-400'
                style={{
                  width: `${maxLatency ? Math.max(4, (record.avg_latency_ms / maxLatency) * 100) : 0}%`,
                }}
              />
            </div>
            <span className='font-mono text-xs w-16 text-right'>
              {formatLatency(record.avg_latency_ms)}
            </span>
          </div>
        ),
      },
      {
        title: t('成功率'),
        dataIndex: 'success_rate',
        width: 90,
        render: (_value: unknown, record) => (
          <Tag
            size='small'
            color={
              Number(record.success_rate) >= 99
                ? 'green'
                : Number(record.success_rate) >= 90
                  ? 'orange'
                  : 'red'
            }
          >
            {(record.success_rate ?? 0).toFixed(1)}%
          </Tag>
        ),
      },
      {
        title: 'TPS',
        dataIndex: 'avg_tps',
        width: 90,
        render: (_value: unknown, record) => (
          <span className='font-mono text-xs'>
            {Number(record.avg_tps) > 0 ? record.avg_tps?.toFixed(1) : '—'}
          </span>
        ),
      },
    ],
    [maxLatency, t],
  );

  return (
    <div className='p-2'>
      <div className='flex items-center justify-between mb-2'>
        <Typography.Text type='tertiary' className='text-xs'>
          {t('统计窗口内每个模型的平均请求耗时')}
        </Typography.Text>
      </div>
      <Spin spinning={loading}>
        <Table<ModelLatencyRow>
          columns={columns}
          dataSource={rows}
          rowKey='model_name'
          size='small'
          pagination={false}
          empty={t('暂无模型耗时数据')}
          scroll={{ y: 300 }}
        />
      </Spin>
    </div>
  );
};

export default ModelLatencyPanel;
