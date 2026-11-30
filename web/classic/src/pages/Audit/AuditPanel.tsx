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

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Avatar,
  Banner,
  Button,
  Descriptions,
  Tabs,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';

import CardPro from '../../components/common/ui/CardPro';
import CardTable from '../../components/common/ui/CardTable';
import CompactModeToggle from '../../components/common/ui/CompactModeToggle';
import EmptyState from '../../components/common/EmptyState';
import { useIsMobile } from '../../hooks/common/useIsMobile';
import { useAdminCapabilities } from '../../hooks/common/useAdminCapabilities';
import { useTableCompactMode } from '../../hooks/common/useTableCompactMode';
import {
  auditFormValuesToQuery,
  auditRoleName,
  buildAuditDetails,
  buildAuditQueryParams,
  getAuditLogs,
  getAuditListFields,
  AUDIT_CATEGORIES,
  DEFAULT_AUDIT_PAGE_SIZE,
} from '../../services/auditLogs';
import {
  getTodayStartTimestamp,
  stringToColor,
  timestamp2string,
} from '../../helpers';
import { createCardProPagination } from '../../helpers/utils';
import AuditColumnSelectorModal from './AuditColumnSelectorModal';
import AuditDetailsModal from './AuditDetailsModal';
import AuditFilters from './AuditFilters';
import AuditUserInfoModal from './AuditUserInfoModal';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form/interface';
import type { TagColor } from '@douyinfe/semi-ui/lib/es/tag';
import type {
  AuditLogEntry,
  AuditFormValues,
  AuditQuery,
  AuditScope,
} from '../../services/auditLogs';
import { AuditLogError } from '../../services/auditLogs';
import type { LogColumn } from '../../types/logs';
import { readColumnVisibility } from '../../types/logs';
import { serviceText } from '../../services/dto';

const AUDIT_COLUMNS = {
  TIME: 'created_at',
  USER: 'username',
  ACTION: 'action',
  EVENT: 'content',
  VERIFICATION: 'verification',
  CATEGORY: 'category',
  IP: 'ip',
  REQUEST: 'request',
  USER_AGENT: 'user_agent',
  SUCCESS: 'success',
  DETAILS: 'details',
};

const getDefaultAuditColumns = (
  canReadAll: boolean,
): Record<string, boolean> => ({
  [AUDIT_COLUMNS.TIME]: true,
  [AUDIT_COLUMNS.USER]: canReadAll,
  [AUDIT_COLUMNS.ACTION]: false,
  [AUDIT_COLUMNS.EVENT]: false,
  [AUDIT_COLUMNS.VERIFICATION]: true,
  [AUDIT_COLUMNS.CATEGORY]: true,
  [AUDIT_COLUMNS.IP]: true,
  [AUDIT_COLUMNS.REQUEST]: true,
  [AUDIT_COLUMNS.USER_AGENT]: false,
  [AUDIT_COLUMNS.SUCCESS]: true,
  [AUDIT_COLUMNS.DETAILS]: true,
});

/**
 * 审计页。移植自新版 web/src/features/usage-logs/audit/。
 * 端点：GET /api/audit（管理员）、GET /api/audit/self（个人），
 * 筛选参数以 controller/access_token.go GetAuditLogs 为准。
 */
const AuditPanel = () => {
  const { t } = useTranslation();
  const { can } = useAdminCapabilities();
  const canReadAll = can('audit', 'read');
  const storageKey = canReadAll
    ? 'audit-table-columns-admin'
    : 'audit-table-columns-user';
  const [scope, setScope] = useState<AuditScope>(canReadAll ? 'all' : 'self');
  const [formApi, setFormApi] = useState<FormApi<AuditFormValues> | null>(null);
  const [formInitValues] = useState(() => ({
    dateRange: [
      timestamp2string(getTodayStartTimestamp()),
      timestamp2string(Math.floor(Date.now() / 1000)),
    ],
    success: 'all',
    category: 'all',
    username: '',
    token_ref: '',
    request_id: '',
  }));
  const [applied, setApplied] = useState<AuditQuery>(() => {
    const {
      p: _p,
      page_size: _pageSize,
      ...params
    } = auditFormValuesToQuery(formInitValues);
    return params;
  });
  const [items, setItems] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_AUDIT_PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [invalidRange, setInvalidRange] = useState(false);
  const [detail, setDetail] = useState<AuditLogEntry | null>(null);
  const [userInfoEntry, setUserInfoEntry] = useState<AuditLogEntry | null>(
    null,
  );
  const [columnSelectorVisible, setColumnSelectorVisible] = useState(false);
  const [accessRevoked, setAccessRevoked] = useState(false);
  const [compactMode, setCompactMode] = useTableCompactMode('audit');
  const isMobile = useIsMobile();
  const effectiveScope = canReadAll && !accessRevoked ? scope : 'self';
  const defaultColumns = getDefaultAuditColumns(canReadAll);
  const [visibleColumns, setVisibleColumns] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved
        ? {
            ...getDefaultAuditColumns(canReadAll),
            ...readColumnVisibility(JSON.parse(saved)),
          }
        : getDefaultAuditColumns(canReadAll);
    } catch {
      return getDefaultAuditColumns(canReadAll);
    }
  });

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(visibleColumns));
  }, [storageKey, visibleColumns]);

  const load = useCallback(
    async (nextPage: number, nextPageSize: number, params: AuditQuery) => {
      setLoading(true);
      setError('');
      try {
        const query = buildAuditQueryParams({
          ...params,
          p: nextPage,
          page_size: nextPageSize,
        });
        const result = await getAuditLogs(effectiveScope, query);
        setItems(result.items);
        setTotal(result.total);
        setPage(nextPage);
        setPageSize(nextPageSize);
      } catch (loadError) {
        if (
          effectiveScope === 'all' &&
          loadError instanceof AuditLogError &&
          loadError.status === 403
        ) {
          setAccessRevoked(true);
          setScope('self');
        }
        setError(
          loadError instanceof Error ? loadError.message : String(loadError),
        );
        setItems([]);
        setTotal(0);
      } finally {
        setLoading(false);
      }
    },
    [effectiveScope],
  );

  useEffect(() => {
    void load(1, pageSize, applied);
    // Loading is intentionally triggered only when the active audit scope changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveScope]);

  const handleSearch = () => {
    const values = formApi?.getValues() || formInitValues;
    const range = Array.isArray(values.dateRange) ? values.dateRange : [];
    const start = range[0] ? new Date(range[0]).getTime() : NaN;
    const end = range[1] ? new Date(range[1]).getTime() : NaN;
    if (Number.isFinite(start) && Number.isFinite(end) && start > end) {
      setInvalidRange(true);
      return;
    }
    setInvalidRange(false);
    const params = auditFormValuesToQuery(values);
    setApplied(params);
    void load(1, pageSize, params);
  };

  const handleReset = () => {
    formApi?.reset();
    setInvalidRange(false);
    const params = auditFormValuesToQuery(formInitValues);
    setApplied(params);
    void load(1, pageSize, params);
  };

  const columns = useMemo(() => {
    const list: LogColumn<AuditLogEntry>[] = [
      {
        key: AUDIT_COLUMNS.TIME,
        title: t('时间'),
        dataIndex: 'created_at',
        width: 195,
        fixed: 'left',
        render: (_value, record) => (
          <span className='whitespace-nowrap'>
            {record.created_at ? timestamp2string(record.created_at) : '—'}
          </span>
        ),
      },
    ];
    if (effectiveScope === 'all') {
      list.push({
        key: AUDIT_COLUMNS.USER,
        title: t('用户'),
        dataIndex: 'username',
        width: 130,
        render: (_value, record) => {
          const value = record.username;
          return (
            <Button
              theme='borderless'
              type='tertiary'
              size='small'
              className='!h-auto !p-0'
              aria-label={`${t('用户信息')} ${value || record.user_id}`}
              onClick={(event) => {
                event.stopPropagation();
                setUserInfoEntry(record);
              }}
            >
              <Avatar
                size='extra-small'
                color={stringToColor(value || '')}
                style={{ marginRight: 4 }}
              >
                {value?.slice(0, 1) || '?'}
              </Avatar>
              {value || `#${record.user_id}`}
            </Button>
          );
        },
      });
    }
    list.push(
      {
        key: AUDIT_COLUMNS.ACTION,
        title: t('操作码'),
        dataIndex: 'action',
        width: 130,
        ellipsis: true,
        render: (_value, record) => {
          const action = record.action || getAuditListFields(record).action;
          return action ? (
            <Tag size='small' color='grey' shape='circle'>
              {action}
            </Tag>
          ) : (
            '-'
          );
        },
      },
      {
        key: AUDIT_COLUMNS.EVENT,
        title: t('事件'),
        dataIndex: 'content',
        ellipsis: true,
        minWidth: 180,
        render: (_value, record) => (
          <Typography.Text ellipsis={{ showTooltip: true }}>
            {record.content || getAuditListFields(record).action || '-'}
          </Typography.Text>
        ),
      },
      {
        key: AUDIT_COLUMNS.VERIFICATION,
        title: t('方法'),
        dataIndex: 'verification_method',
        width: 90,
        ellipsis: true,
        render: (_, record) => {
          const fields = getAuditListFields(record);
          const method = fields.verificationMethod || fields.loginMethod;
          if (!method) return '—';
          const label =
            fields.provider && !fields.loginMethod
              ? `${method} · ${fields.provider}`
              : method;
          return (
            <Tag size='small' color='blue' shape='circle'>
              {label}
            </Tag>
          );
        },
      },
      {
        key: AUDIT_COLUMNS.CATEGORY,
        title: t('分类'),
        dataIndex: 'category',
        width: 110,
        render: (_value, record) => {
          const value = record.category || '';
          const category = AUDIT_CATEGORIES.find(
            (item) => item.value === value,
          );
          const colors: Record<string, TagColor> = {
            login: 'green',
            security: 'violet',
            operation: 'blue',
            access_token: 'cyan',
          };
          return (
            <Tag size='small' shape='circle' color={colors[value] || 'grey'}>
              {category ? t(category.label) : value || '—'}
            </Tag>
          );
        },
      },
      {
        key: AUDIT_COLUMNS.IP,
        title: 'IP',
        dataIndex: 'ip',
        width: 180,
        render: (_value, record) =>
          record.ip ? (
            <Tag size='small' color='orange' shape='circle'>
              <Typography.Text
                ellipsis={{ showTooltip: true }}
                style={{ maxWidth: 160 }}
              >
                {record.ip}
              </Typography.Text>
            </Tag>
          ) : (
            '—'
          ),
      },
      {
        key: AUDIT_COLUMNS.REQUEST,
        title: t('请求'),
        dataIndex: 'route',
        ellipsis: true,
        minWidth: 200,
        render: (_, record) => {
          const fields = getAuditListFields(record);
          const method = fields.requestMethod || record.method || '';
          const route = fields.requestRoute || record.route || '';
          const status = fields.status || record.status || '';
          return (
            <Typography.Text
              ellipsis={{ showTooltip: true }}
              className='text-xs'
            >
              <span className='font-mono'>{method}</span> {route}
              {status ? ` (${status})` : ''}
            </Typography.Text>
          );
        },
      },
      {
        key: AUDIT_COLUMNS.USER_AGENT,
        title: 'User-Agent',
        dataIndex: 'user_agent',
        width: 210,
        ellipsis: true,
        render: (_, record) => {
          const userAgent =
            getAuditListFields(record).userAgent || record.user_agent;
          return userAgent ? (
            <Typography.Text
              ellipsis={{ showTooltip: true }}
              className='text-xs'
            >
              {userAgent}
            </Typography.Text>
          ) : (
            '—'
          );
        },
      },
      {
        key: AUDIT_COLUMNS.SUCCESS,
        title: t('结果'),
        dataIndex: 'success',
        width: 90,
        render: (_value, record) => {
          const value = record.success;
          if (typeof value !== 'boolean') return '—';
          return value ? (
            <Tag color='green' size='small' shape='circle'>
              {t('成功')}
            </Tag>
          ) : (
            <Tag color='red' size='small' shape='circle'>
              {t('失败')}
            </Tag>
          );
        },
      },
      {
        key: AUDIT_COLUMNS.DETAILS,
        title: t('详情'),
        dataIndex: 'details',
        width: 210,
        fixed: 'right',
        render: (_, record) => {
          const fields = getAuditListFields(record);
          return (
            <div className='text-xs'>
              <Typography.Paragraph
                ellipsis={{
                  rows: 2,
                  showTooltip: {
                    type: 'popover',
                    opts: { style: { width: 240 } },
                  },
                }}
                style={{ maxWidth: 200, marginBottom: 0 }}
              >
                {record.content || fields.action || '—'}
              </Typography.Paragraph>
              {fields.provider && (
                <Typography.Text type='tertiary' className='text-xs'>
                  {fields.provider}{' '}
                  {fields.providerUsername || fields.providerUserId}
                </Typography.Text>
              )}
              <Button
                size='small'
                theme='borderless'
                type='tertiary'
                className='!h-auto !px-0'
                onClick={(event) => {
                  event.stopPropagation();
                  setDetail(record);
                }}
              >
                {t('审计详情')}
              </Button>
            </div>
          );
        },
      },
    );
    return list;
  }, [effectiveScope, t]);

  const tableColumns = useMemo(
    () =>
      columns
        .filter((column) => visibleColumns[column.key])
        .map((column) => {
          if (!compactMode || !column.fixed) return column;
          const { fixed: _fixed, ...rest } = column;
          return rest;
        }),
    [columns, compactMode, visibleColumns],
  );

  const handleColumnVisibilityChange = (key: string, checked: boolean) => {
    setVisibleColumns((previous) => ({ ...previous, [key]: checked }));
  };

  const handleSelectAllColumns = (checked: boolean) => {
    setVisibleColumns((previous) => ({
      ...previous,
      ...Object.fromEntries(columns.map((column) => [column.key, checked])),
    }));
  };

  return (
    <>
      <AuditColumnSelectorModal
        visible={columnSelectorVisible}
        onClose={() => setColumnSelectorVisible(false)}
        columns={columns}
        visibleColumns={visibleColumns}
        canReadAll={canReadAll}
        onColumnVisibilityChange={handleColumnVisibilityChange}
        onSelectAll={handleSelectAllColumns}
        onReset={() => setVisibleColumns(defaultColumns)}
        t={t}
      />
      <CardPro
        type='type2'
        statsArea={
          <div className='flex flex-col md:flex-row justify-between items-start md:items-center gap-2 w-full'>
            <div className='flex flex-wrap items-center gap-2'>
              {canReadAll && !accessRevoked ? (
                <Tabs
                  type='button'
                  activeKey={scope}
                  onChange={(key) => {
                    if (key === 'all' || key === 'self') setScope(key);
                  }}
                >
                  <Tabs.TabPane tab={t('全部')} itemKey='all' />
                  <Tabs.TabPane tab={t('仅我的')} itemKey='self' />
                </Tabs>
              ) : null}
            </div>
            <CompactModeToggle
              compactMode={compactMode}
              setCompactMode={setCompactMode}
              t={t}
            />
          </div>
        }
        searchArea={
          <AuditFilters
            formInitValues={formInitValues}
            setFormApi={setFormApi}
            onSubmit={handleSearch}
            onReset={handleReset}
            onOpenColumnSelector={() => setColumnSelectorVisible(true)}
            loading={loading}
            canReadAll={effectiveScope === 'all'}
            t={t}
          />
        }
        paginationArea={createCardProPagination({
          currentPage: page,
          pageSize,
          total,
          onPageChange: (nextPage) => {
            void load(nextPage, pageSize, applied);
          },
          onPageSizeChange: (nextSize) => {
            void load(1, nextSize, applied);
          },
          isMobile,
          pageSizeOpts: [10, 20, 50, 100],
          t,
        })}
        t={t}
      >
        {accessRevoked && (
          <Banner
            type='info'
            closeIcon={null}
            description={t('审计权限已变更，当前仅展示你自己的记录。')}
            className='mx-3 mt-3'
          />
        )}
        {invalidRange && (
          <Banner
            type='danger'
            closeIcon={null}
            description={t('结束时间必须晚于开始时间')}
            className='mx-3 mt-3'
          />
        )}
        {error && (
          <Banner
            type='danger'
            closeIcon={null}
            description={error}
            className='mx-3 mt-3'
          />
        )}
        <CardTable
          columns={tableColumns}
          dataSource={items}
          rowKey='event_id'
          expandedRowRender={(record) => {
            if (!record) return null;
            const detail = buildAuditDetails(record);
            const fields = getAuditListFields(record);
            const rows = [
              { key: t('动作'), value: detail.action || '—' },
              {
                key: t('角色'),
                value: t(auditRoleName(record.actor_role)) || '—',
              },
              { key: t('认证方式'), value: detail.authentication || '—' },
              { key: t('请求 ID'), value: record.request_id || '—' },
              { key: t('事件 ID'), value: record.event_id || '—' },
              {
                key: t('客户端'),
                value: fields.userAgent || record.user_agent || '—',
              },
              ...detail.paramsFields.map((field) => ({
                key: field.label,
                value:
                  typeof field.value === 'object'
                    ? JSON.stringify(field.value)
                    : serviceText(field.value ?? '—'),
              })),
            ];
            return (
              <Descriptions
                data={rows.map((row) => ({
                  ...row,
                  value: (
                    <span className='block min-w-0 whitespace-pre-wrap break-all'>
                      {row.value}
                    </span>
                  ),
                }))}
                column={isMobile ? 1 : 2}
                className='min-w-0 [&_td]:align-top'
              />
            );
          }}
          expandRowByClick
          rowExpandable={(record) => Boolean(record?.event_id)}
          loading={loading}
          size='small'
          scroll={compactMode ? undefined : { x: 'max-content' }}
          empty={<EmptyState />}
          hidePagination
          className='rounded-xl overflow-hidden'
        />
      </CardPro>
      {userInfoEntry && (
        <AuditUserInfoModal
          key={userInfoEntry.event_id}
          entry={userInfoEntry}
          onClose={() => setUserInfoEntry(null)}
        />
      )}
      <AuditDetailsModal
        entry={detail}
        visible={!!detail}
        onClose={() => setDetail(null)}
      />
    </>
  );
};

export default AuditPanel;
