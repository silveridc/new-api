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

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Empty,
  Select,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import { IconRefresh } from '@douyinfe/semi-icons';
import LazyDashboardChart from './LazyDashboardChart';
import { isRoot, renderQuota, showError } from '../../helpers';
import {
  buildFlowGraph,
  FLOW_STAGES,
  FLOW_STAGE_LABELS,
  getFlowData,
  MIN_FLOW_STAGES,
} from '../../services/flow';
import type {
  FlowGraph,
  FlowMetric,
  FlowQuotaData,
  FlowStage,
} from '../../services/flow';
import type { EChartsOption } from 'echarts';
import type { TFunction } from 'i18next';
import type { DashboardChartPanelProps } from '../../types/dashboard-hooks';

const { Text } = Typography;

const CHART_HEIGHT = 420;

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildSankeyOption(
  flow: FlowGraph,
  t: TFunction,
): EChartsOption | null {
  if (!flow.nodes.length || !flow.links.length) return null;
  const isQuota = flow.metric === 'quota';
  const names = new Map(flow.nodes.map((node) => [node.key, node.name]));
  const metric = isQuota ? t('消费') : t('调用次数');
  return {
    animation: true,
    animationDuration: 800,
    animationEasing: 'cubicOut',
    animationDurationUpdate: 500,
    animationEasingUpdate: 'cubicInOut',
    tooltip: {
      trigger: 'item',
      confine: true,
      renderMode: 'html',
      transitionDuration: 0.25,
      backgroundColor: 'var(--semi-color-bg-3, rgba(255, 255, 255, 0.96))',
      borderColor: 'var(--semi-color-border, rgba(148, 163, 184, 0.25))',
      borderWidth: 1,
      padding: [10, 12],
      textStyle: { color: 'var(--semi-color-text-0, #1c1f23)', fontSize: 12 },
      extraCssText:
        'border-radius: 10px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12); backdrop-filter: blur(8px);',
      formatter(params) {
        const point = Array.isArray(params) ? params[0] : params;
        const link = flow.links[point.dataIndex];
        const title =
          point.dataType === 'edge' && link
            ? (names.get(link.source) ?? '') +
              ' → ' +
              (names.get(link.target) ?? '')
            : (names.get(point.name) ?? point.name ?? '');
        const value = Number(point.value);
        const formattedValue = isQuota ? renderQuota(value, 6) : String(value);
        return `<div><div style="font-weight:600;margin-bottom:4px">${escapeHtml(String(title))}</div><div style="display:flex;justify-content:space-between;gap:12px"><span>${escapeHtml(metric)}</span><span style="font-weight:600">${escapeHtml(String(formattedValue))}</span></div></div>`;
      },
    },
    series: [
      {
        type: 'sankey',
        left: 6,
        right: 6,
        top: 12,
        bottom: 12,
        draggable: false,
        nodeGap: 14,
        nodeWidth: 16,
        emphasis: {
          focus: 'adjacency',
          lineStyle: { opacity: 0.85 },
          itemStyle: {
            borderColor: 'rgba(15, 23, 42, 0.5)',
            borderWidth: 1,
          },
        },
        blur: {
          itemStyle: { opacity: 0.18 },
          lineStyle: { opacity: 0.08 },
        },
        lineStyle: { color: 'gradient', opacity: 0.32, curveness: 0.5 },
        label: {
          fontSize: 11,
          fontWeight: 600,
          overflow: 'truncate',
          width: 112,
          formatter: (point) => names.get(point.name) ?? point.name,
        },
        data: flow.nodes.map((node) => ({
          name: node.key,
          value: node.value,
          label: {
            position: node.kind === flow.stages.at(-1) ? 'left' : 'right',
          },
          itemStyle: { color: node.color, opacity: 0.92, borderRadius: 3 },
        })),
        links: flow.links.map((link) => ({
          ...link,
          lineStyle: { color: link.linkColor },
        })),
      },
    ],
  };
}

/**
 * 流量分析（桑基图）。数据来自 /api/data/flow（管理员，含用户/节点维度）
 * 或 /api/data/flow/self（普通用户，令牌→分组→模型）。
 */
const FlowPanel = ({
  t: tProp,
  isAdminUser = false,
  appliedQuery,
}: Omit<DashboardChartPanelProps, 't'> & { t?: TFunction }) => {
  const { t: tI18n } = useTranslation();
  const t = tProp || tI18n;
  // 角色决定桑基图阶段链：root 含节点维度，admin 不含用户/节点
  const flowRole = isAdminUser ? (isRoot() ? 'root' : 'admin') : 'user';

  const [refreshKey, setRefreshKey] = useState(0);
  const [metric, setMetric] = useState<FlowMetric>('quota');
  const [hiddenStages, setHiddenStages] = useState<FlowStage[]>([]);
  const [rows, setRows] = useState<FlowQuotaData[]>([]);
  const [loading, setLoading] = useState(false);

  const allStages = FLOW_STAGES[flowRole];
  const stages = useMemo(
    () => allStages.filter((stage) => !hiddenStages.includes(stage)),
    [allStages, hiddenStages],
  );

  useEffect(() => {
    if (!appliedQuery) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const data = await getFlowData({
          isAdminUser,
          startTimestamp: appliedQuery.startTimestamp,
          endTimestamp: appliedQuery.endTimestamp,
          defaultTime: appliedQuery.defaultTime,
          username: isAdminUser ? appliedQuery.username : '',
        });
        if (!cancelled) setRows(data);
      } catch (error) {
        if (!cancelled) {
          showError(
            error instanceof Error && error.message
              ? error.message
              : t('获取流量数据失败'),
          );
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
  }, [appliedQuery, refreshKey, isAdminUser, t]);

  const flow = useMemo(
    () => buildFlowGraph(rows, { stages, metric }),
    [rows, stages, metric],
  );

  const toggleStage = (stage: FlowStage): void => {
    setHiddenStages((prev) => {
      const next = prev.includes(stage)
        ? prev.filter((item) => item !== stage)
        : [...prev, stage];
      // 桑基至少保留两列才能画出链路
      if (allStages.length - next.length < MIN_FLOW_STAGES) return prev;
      return next;
    });
  };

  const option = useMemo(() => buildSankeyOption(flow, t), [flow, t]);

  return (
    <Card
      bordered={false}
      className='!rounded-xl'
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {t('流量分析')}
        </div>
      }
      headerExtraContent={
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <Select
            value={metric}
            onChange={(value) => {
              if (value === 'quota' || value === 'count') setMetric(value);
            }}
            optionList={[
              { value: 'quota', label: t('按消费') },
              { value: 'count', label: t('按调用次数') },
            ]}
            style={{ width: 120 }}
            size='small'
          />
          <Button
            size='small'
            icon={<IconRefresh />}
            loading={loading}
            onClick={() => setRefreshKey((key) => key + 1)}
          />
        </div>
      }
    >
      <div
        style={{
          marginBottom: 12,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          alignItems: 'center',
        }}
      >
        {allStages.map((stage) => {
          const visible = !hiddenStages.includes(stage);
          return (
            <Tag
              key={stage}
              color={visible ? 'blue' : 'grey'}
              style={{ cursor: 'pointer', userSelect: 'none' }}
              onClick={() => toggleStage(stage)}
            >
              {t(FLOW_STAGE_LABELS[stage])}
            </Tag>
          );
        })}
        <Text type='tertiary' size='small' style={{ marginLeft: 4 }}>
          {t('点击阶段名可隐藏/显示；合计消费 {{quota}} · {{times}} 次调用', {
            quota: renderQuota(flow.summary.quota, 4),
            times: flow.summary.count,
          })}
        </Text>
      </div>
      <div className='overflow-x-auto' style={{ height: CHART_HEIGHT }}>
        {option ? (
          <div className='h-full' style={{ minWidth: stages.length * 160 }}>
            <LazyDashboardChart option={option} label={t('流量分析')} />
          </div>
        ) : (
          <div
            style={{
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Empty description={t('当前时间范围内暂无调用数据')} />
          </div>
        )}
      </div>
    </Card>
  );
};

export default FlowPanel;
