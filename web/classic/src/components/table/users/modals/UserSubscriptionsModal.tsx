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
import {
  Button,
  Empty,
  Modal,
  Select,
  SideSheet,
  Space,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import { IconPlusCircle } from '@douyinfe/semi-icons';
import {
  IllustrationNoResult,
  IllustrationNoResultDark,
} from '@douyinfe/semi-illustrations';
import { API, showError, showSuccess } from '../../../../helpers';
import { convertUSDToCurrency } from '../../../../helpers/render';
import { useIsMobile } from '../../../../hooks/common/useIsMobile';
import CardTable from '../../../common/ui/CardTable';
import ResetQuotaModal from '../../../table/subscriptions/modals/ResetQuotaModal';

import type { TFunction } from 'i18next';
import type { ColumnProps as SemiColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import type {
  SubscriptionPlanRow,
  UserSubscriptionRow,
  UserSubscriptionDTO,
  UserDTO,
} from '../../../../types/users-payments';
import {
  isSubscriptionPlanRow,
  isUserSubscriptionRow,
  readDomainList,
} from '../../../../types/users-payments';
import {
  readDomainResponse,
  isDomainRecord,
} from '../../../../types/models-tokens';
interface UserSubscriptionsModalProps {
  visible: boolean;
  onCancel: () => void;
  user: Pick<UserDTO, 'id' | 'username'> | null;
  t: TFunction;
  onSuccess?: () => void | Promise<void>;
}

const { Text } = Typography;

function formatTs(ts: number | undefined) {
  if (!ts) return '-';
  return new Date(ts * 1000).toLocaleString();
}

function renderStatusTag(sub: UserSubscriptionDTO | undefined, t: TFunction) {
  const now = Date.now() / 1000;
  const end = sub?.end_time || 0;
  const status = sub?.status || '';

  const isExpiredByTime = end > 0 && end < now;
  const isActive = status === 'active' && !isExpiredByTime;
  if (isActive) {
    return (
      <Tag color='green' shape='circle' size='small'>
        {t('生效')}
      </Tag>
    );
  }
  if (status === 'cancelled') {
    return (
      <Tag color='grey' shape='circle' size='small'>
        {t('已作废')}
      </Tag>
    );
  }
  return (
    <Tag color='grey' shape='circle' size='small'>
      {t('已过期')}
    </Tag>
  );
}

const UserSubscriptionsModal = ({
  visible,
  onCancel,
  user,
  t,
  onSuccess,
}: UserSubscriptionsModalProps) => {
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [plansLoading, setPlansLoading] = useState(false);

  const [plans, setPlans] = useState<SubscriptionPlanRow[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);

  const [subs, setSubs] = useState<UserSubscriptionRow[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [resetTarget, setResetTarget] = useState<UserSubscriptionDTO | null>(
    null,
  );
  const pageSize = 10;

  const planTitleMap = useMemo(() => {
    const map = new Map<number, string>();
    (plans || []).forEach((p) => {
      const id = p?.plan?.id;
      const title = p?.plan?.title;
      if (id) map.set(id, title || `#${id}`);
    });
    return map;
  }, [plans]);

  const pagedSubs = useMemo(() => {
    const start = Math.max(0, (Number(currentPage || 1) - 1) * pageSize);
    const end = start + pageSize;
    return (subs || []).slice(start, end);
  }, [subs, currentPage]);

  const planOptions = useMemo(() => {
    return (plans || []).map((p) => ({
      label: `${p?.plan?.title || ''} (${convertUSDToCurrency(
        Number(p?.plan?.price_amount || 0),
        2,
      )})`,
      value: p?.plan?.id,
    }));
  }, [plans]);

  const loadPlans = async () => {
    setPlansLoading(true);
    try {
      const res = await API.get('/api/subscription/admin/plans');
      const body = readDomainResponse(res.data);
      if (body.success) {
        setPlans(readDomainList(body.data, isSubscriptionPlanRow));
      } else {
        showError(body.message || t('加载失败'));
      }
    } catch (_e) {
      showError(t('请求失败'));
    } finally {
      setPlansLoading(false);
    }
  };

  const loadUserSubscriptions = async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const res = await API.get(
        `/api/subscription/admin/users/${user.id}/subscriptions`,
      );
      const body = readDomainResponse(res.data);
      if (body.success) {
        const next = readDomainList(body.data, isUserSubscriptionRow);
        setSubs(next);
        setCurrentPage(1);
      } else {
        showError(body.message || t('加载失败'));
      }
    } catch (_e) {
      showError(t('请求失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!visible) {
      // 确认框挂在抽屉里，但 Semi 关闭有动画残留，状态不收掉会短暂浮在用户表上
      setResetTarget(null);
      return;
    }
    setSelectedPlanId(null);
    setCurrentPage(1);
    void loadPlans();
    void loadUserSubscriptions();
  }, [visible]);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const createSubscription = async () => {
    if (!user?.id) {
      showError(t('用户信息缺失'));
      return;
    }
    if (!selectedPlanId) {
      showError(t('请选择订阅套餐'));
      return;
    }
    setCreating(true);
    try {
      const res = await API.post(
        `/api/subscription/admin/users/${user.id}/subscriptions`,
        {
          plan_id: selectedPlanId,
        },
      );
      const body = readDomainResponse(res.data);
      if (body.success) {
        const msg =
          isDomainRecord(body.data) && typeof body.data.message === 'string'
            ? body.data.message
            : '';
        showSuccess(msg ? msg : t('新增成功'));
        setSelectedPlanId(null);
        await loadUserSubscriptions();
        void onSuccess?.();
      } else {
        showError(body.message || t('新增失败'));
      }
    } catch (_e) {
      showError(t('请求失败'));
    } finally {
      setCreating(false);
    }
  };

  // 契约：POST /api/subscription/admin/users/:id/subscriptions/reset（controller/subscription.go:454-485），
  // 这里 plan_id 必填（与套餐维度的批量重置不同，那个只认 URL 上的 :id）。
  const resetSubscriptionQuota = async (
    sub: UserSubscriptionDTO | null,
    advanceResetTime: boolean,
  ) => {
    if (!user?.id || !sub?.plan_id) return false;
    try {
      const res = await API.post(
        `/api/subscription/admin/users/${user.id}/subscriptions/reset`,
        { plan_id: sub.plan_id, advance_reset_time: !!advanceResetTime },
      );
      const body = readDomainResponse(res.data);
      if (body.success) {
        showSuccess(
          t('已重置 {{num}} 个生效中的订阅', {
            num: Number(
              (isDomainRecord(body.data) &&
              typeof body.data.reset_count === 'number'
                ? body.data.reset_count
                : 0) || 0,
            ),
          }),
        );
        await loadUserSubscriptions();
        void onSuccess?.();
        return true;
      }
      showError(body.message || t('操作失败'));
      return false;
    } catch (_e) {
      showError(t('请求失败'));
      return false;
    }
  };

  const invalidateSubscription = (subId: number) => {
    Modal.confirm({
      title: t('确认作废'),
      content: t('作废后该订阅将立即失效，历史记录不受影响。是否继续？'),
      centered: true,
      onOk: async () => {
        try {
          const res = await API.post(
            `/api/subscription/admin/user_subscriptions/${subId}/invalidate`,
          );
          const body = readDomainResponse(res.data);
          if (body.success) {
            const msg =
              isDomainRecord(body.data) && typeof body.data.message === 'string'
                ? body.data.message
                : '';
            showSuccess(msg ? msg : t('已作废'));
            await loadUserSubscriptions();
            void onSuccess?.();
          } else {
            showError(body.message || t('操作失败'));
          }
        } catch (_e) {
          showError(t('请求失败'));
        }
      },
    });
  };

  const deleteSubscription = (subId: number) => {
    Modal.confirm({
      title: t('确认删除'),
      content: t('删除会彻底移除该订阅记录（含权益明细）。是否继续？'),
      centered: true,
      okType: 'danger',
      onOk: async () => {
        try {
          const res = await API.delete(
            `/api/subscription/admin/user_subscriptions/${subId}`,
          );
          const body = readDomainResponse(res.data);
          if (body.success) {
            const msg =
              isDomainRecord(body.data) && typeof body.data.message === 'string'
                ? body.data.message
                : '';
            showSuccess(msg ? msg : t('已删除'));
            await loadUserSubscriptions();
            void onSuccess?.();
          } else {
            showError(body.message || t('删除失败'));
          }
        } catch (_e) {
          showError(t('请求失败'));
        }
      },
    });
  };

  const columns = useMemo<SemiColumnProps<UserSubscriptionRow>[]>(() => {
    return [
      {
        title: 'ID',
        dataIndex: 'subscription.id',
        key: 'id',
        width: 70,
      },
      {
        title: t('套餐'),
        key: 'plan',
        width: 180,
        render: (_, record) => {
          const sub = record?.subscription;
          const planId = sub?.plan_id;
          const title =
            planTitleMap.get(planId ?? 0) || (planId ? `#${planId}` : '-');
          return (
            <div className='min-w-0'>
              <div className='font-medium truncate'>{title}</div>
              <div className='text-xs text-gray-500'>
                {t('来源')}: {sub?.source || '-'}
              </div>
            </div>
          );
        },
      },
      {
        title: t('状态'),
        key: 'status',
        width: 90,
        render: (_, record) => renderStatusTag(record?.subscription, t),
      },
      {
        title: t('有效期'),
        key: 'validity',
        width: 200,
        render: (_, record) => {
          const sub = record?.subscription;
          return (
            <div className='text-xs text-gray-600'>
              <div>
                {t('开始')}: {formatTs(sub?.start_time)}
              </div>
              <div>
                {t('结束')}: {formatTs(sub?.end_time)}
              </div>
            </div>
          );
        },
      },
      {
        title: t('总额度'),
        key: 'total',
        width: 120,
        render: (_, record) => {
          const sub = record?.subscription;
          const total = Number(sub?.amount_total || 0);
          const used = Number(sub?.amount_used || 0);
          return (
            <Text type={total > 0 ? 'secondary' : 'tertiary'}>
              {total > 0 ? `${used}/${total}` : t('不限')}
            </Text>
          );
        },
      },
      {
        title: '',
        key: 'operate',
        width: 220,
        fixed: 'right',
        render: (_, record) => {
          const sub = record?.subscription;
          const now = Date.now() / 1000;
          const isExpired =
            (sub?.end_time || 0) > 0 && (sub?.end_time || 0) < now;
          const isActive = sub?.status === 'active' && !isExpired;
          const isCancelled = sub?.status === 'cancelled';
          return (
            <Space>
              <Button
                size='small'
                type='warning'
                theme='light'
                disabled={!isActive || !sub?.plan_id}
                onClick={() => setResetTarget(sub)}
              >
                {t('重置额度')}
              </Button>
              <Button
                size='small'
                type='warning'
                theme='light'
                disabled={!isActive || isCancelled}
                onClick={() => invalidateSubscription(sub?.id)}
              >
                {t('作废')}
              </Button>
              <Button
                size='small'
                type='danger'
                theme='light'
                onClick={() => deleteSubscription(sub?.id)}
              >
                {t('删除')}
              </Button>
            </Space>
          );
        },
      },
    ];
  }, [t, planTitleMap]);

  return (
    <SideSheet
      visible={visible}
      placement='right'
      width={isMobile ? '100%' : 920}
      bodyStyle={{ padding: 0 }}
      onCancel={onCancel}
      title={
        <Space>
          <Tag color='blue' shape='circle'>
            {t('管理')}
          </Tag>
          <Typography.Title heading={4} className='m-0'>
            {t('用户订阅管理')}
          </Typography.Title>
          <Text type='tertiary' className='ml-2'>
            {user?.username || '-'} (ID: {user?.id || '-'})
          </Text>
        </Space>
      }
    >
      <div className='p-4'>
        {/* 顶部操作栏：新增订阅 */}
        <div className='flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4'>
          <div className='flex gap-2 flex-1'>
            <Select
              placeholder={t('选择订阅套餐')}
              optionList={planOptions}
              value={selectedPlanId}
              onChange={(value) =>
                setSelectedPlanId(typeof value === 'number' ? value : null)
              }
              loading={plansLoading}
              filter
              style={{ minWidth: isMobile ? undefined : 300, flex: 1 }}
            />
            <Button
              type='primary'
              theme='solid'
              icon={<IconPlusCircle />}
              loading={creating}
              onClick={() => {
                void createSubscription();
              }}
            >
              {t('新增订阅')}
            </Button>
          </div>
        </div>

        {/* 订阅列表 */}
        <CardTable
          columns={columns}
          dataSource={pagedSubs}
          rowKey={(row) => String(row?.subscription.id ?? '')}
          loading={loading}
          scroll={{ x: 'max-content' }}
          hidePagination={false}
          pagination={{
            currentPage,
            pageSize,
            total: subs.length,
            pageSizeOpts: [10, 20, 50],
            showSizeChanger: false,
            onPageChange: handlePageChange,
          }}
          empty={
            <Empty
              image={
                <IllustrationNoResult style={{ width: 150, height: 150 }} />
              }
              darkModeImage={
                <IllustrationNoResultDark style={{ width: 150, height: 150 }} />
              }
              description={t('暂无订阅记录')}
              style={{ padding: 30 }}
            />
          }
          size='middle'
        />
      </div>

      <ResetQuotaModal
        visible={!!resetTarget}
        description={t('确定重置该用户在套餐 {{plan}} 下的生效订阅吗？', {
          plan:
            planTitleMap.get(resetTarget?.plan_id ?? 0) ||
            (resetTarget?.plan_id ? `#${resetTarget.plan_id}` : '-'),
        })}
        onCancel={() => setResetTarget(null)}
        onConfirm={async (advanceResetTime) => {
          const ok = await resetSubscriptionQuota(
            resetTarget,
            advanceResetTime,
          );
          if (ok) setResetTarget(null);
        }}
        t={t}
      />
    </SideSheet>
  );
};

export default UserSubscriptionsModal;
