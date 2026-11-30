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
import { VChart } from '@visactor/react-vchart';
import { initVChartSemiTheme } from '@visactor/vchart-semi-theme';
import { isRoot, renderQuota, showError } from '../../helpers';
import {
  buildFlowGraph,
  FLOW_STAGES,
  FLOW_STAGE_COLORS,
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
import type { ISankeyChartSpec } from '@visactor/vchart';
import type { TFunction } from 'i18next';
import type { DashboardChartPanelProps } from '../../types/dashboard-hooks';

const { Text } = Typography;

const CHART_HEIGHT = 420;

/**
 * VChart sankey 的 datum 会把原始数据嵌套在 datum.datum（数组，按层级），
 * 样式回调需经此包装读取自定义字段。
 */
function datumSource(value: unknown): Record<string, unknown> {
  const datum = value !== null && typeof value === 'object' ? { ...value } : {};
  const nested: unknown = Reflect.get(datum, 'datum');
  if (Array.isArray(nested)) {
    const depth = Number(Reflect.get(datum, 'depth')) || 0;
    const source: unknown = nested[depth] || nested[0] || datum;
    return source !== null && typeof source === 'object' ? { ...source } : {};
  }
  const source = nested || datum;
  return source !== null && typeof source === 'object' ? { ...source } : {};
}

/** 桑基图 spec；values 由 buildFlowGraph 产出。 */
function buildSankeySpec(
  flow: FlowGraph,
  t: TFunction,
): ISankeyChartSpec | null {
  if (!flow.nodes.length || !flow.links.length) return null;
  const isQuota = flow.metric === 'quota';
  return {
    type: 'sankey',
    data: [
      {
        id: 'flow',
        values: [
          {
            nodes: flow.nodes.map((node) => ({
              key: node.key,
              name: node.name,
              kind: node.kind,
              value: node.value,
              color: FLOW_STAGE_COLORS[node.kind],
            })),
            links: flow.links.map((link) => ({
              source: link.source,
              target: link.target,
              value: link.value,
            })),
          },
        ],
      },
    ],
    categoryField: 'name',
    nameKey: 'name',
    sourceField: 'source',
    targetField: 'target',
    valueField: 'value',
    nodeKey: 'key',
    direction: 'horizontal',
    nodeAlign: 'justify',
    nodeGap: 14,
    nodeWidth: 16,
    minLinkHeight: 2,
    minNodeHeight: 8,
    emphasis: {
      enable: true,
      trigger: 'hover',
      effect: 'related',
    },
    legends: { visible: false },
    label: {
      visible: true,
      position: 'outside',
      limit: 220,
      interactive: false,
      style: { fontSize: 11, fontWeight: 600 },
    },
    title: { visible: false },
    tooltip: {
      mark: {
        title: {
          value: (datum: { name?: string } | undefined) => datum?.name ?? '',
        },
        content: [
          {
            key: isQuota ? t('消费') : t('调用次数'),
            value: (datum: { value?: number } | undefined) =>
              isQuota
                ? String(renderQuota(Number(datum?.value) || 0, 6))
                : String(Number(datum?.value) || 0),
          },
        ],
      },
    },
    node: {
      interactive: true,
      state: {
        selected: { fillOpacity: 1, stroke: '#1e293b', lineWidth: 1 },
        blur: { fillOpacity: 0.14 },
      },
      style: {
        // VChart sankey 的 datum 把原始数据嵌套在 datum.datum[depth]，需包装读取
        fill: (datum: unknown) => {
          const color = datumSource(datum).color;
          return typeof color === 'string' && color ? color : '#475569';
        },
        fillOpacity: 0.92,
      },
    },
    link: {
      state: {
        selected: { fillOpacity: 0.82 },
        blur: { fillOpacity: 0.035 },
      },
      style: {
        fill: (datum: unknown) => {
          const color = datumSource(datum).linkColor;
          return typeof color === 'string' && color ? color : '#94a3b8';
        },
        fillOpacity: 0.28,
      },
    },
    animationAppear: { duration: 600 },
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

  // 初始化 Semi 主题（本组件不经 dashboard 的 useDashboardCharts）
  useEffect(() => {
    initVChartSemiTheme({ isWatchingThemeSwitch: true });
  }, []);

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

  const spec = useMemo(() => buildSankeySpec(flow, t), [flow, t]);

  return (
    <Card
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
      <div style={{ height: CHART_HEIGHT }}>
        {spec ? (
          <VChart spec={spec} options={{ mode: 'desktop-browser' }} />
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
