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

import React from 'react';
import {
  Button,
  Space,
  Tag,
  Tooltip,
  Progress,
  Popover,
  Typography,
  Dropdown,
} from '@douyinfe/semi-ui';
import { IconMore } from '@douyinfe/semi-icons';
import {
  renderGroup,
  renderNumber,
  renderQuota,
  timestamp2string,
} from '../../../helpers';

import type { UsersData } from '../../../hooks/users/useUsersData';
import type { UserRow } from '../../../types/users-payments';
import type { TFunction } from 'i18next';
import type { ColumnProps as SemiColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import type { DropDownMenuItem } from '@douyinfe/semi-ui/lib/es/dropdown';
import type { TagProps } from '@douyinfe/semi-ui/lib/es/tag';
interface UserColumnOptions extends Pick<
  UsersData,
  't' | 'setEditingUser' | 'setShowEditUser'
> {
  canWrite: boolean;
  canManageBilling: boolean;
  isRoot: boolean;
  viewerId: number;
  showRolesModal: (user: UserRow) => void;
  showPromoteModal: (user: UserRow) => void;
  showDemoteModal: (user: UserRow) => void;
  showEnableDisableModal: (user: UserRow, action: 'enable' | 'disable') => void;
  showDeleteModal: (user: UserRow) => void;
  showResetPasskeyModal: (user: UserRow) => void;
  showResetTwoFAModal: (user: UserRow) => void;
  showUserSubscriptionsModal: (user: UserRow) => void;
}

const renderTimestamp = (text: number | undefined) =>
  text ? timestamp2string(text) : '-';

/**
 * Render user role
 */
const renderRole = (role: number, t: TFunction) => {
  switch (role) {
    case 1:
      return (
        <Tag color='blue' shape='circle'>
          {t('普通用户')}
        </Tag>
      );
    case 10:
      return (
        <Tag color='yellow' shape='circle'>
          {t('管理员')}
        </Tag>
      );
    case 100:
      return (
        <Tag color='orange' shape='circle'>
          {t('超级管理员')}
        </Tag>
      );
    default:
      return (
        <Tag color='red' shape='circle'>
          {t('未知身份')}
        </Tag>
      );
  }
};

/**
 * Render username with remark
 */
const renderUsername = (text: string, record: UserRow) => {
  const remark = record.remark;
  if (!remark) {
    return <span>{text}</span>;
  }
  const maxLen = 10;
  const displayRemark =
    remark.length > maxLen ? remark.slice(0, maxLen) + '…' : remark;
  return (
    <Space spacing={2}>
      <span>{text}</span>
      <Tooltip content={remark} position='top' showArrow>
        <Tag color='white' shape='circle' className='!text-xs'>
          <div className='flex items-center gap-1'>
            <div
              className='w-2 h-2 flex-shrink-0 rounded-full'
              style={{ backgroundColor: '#10b981' }}
            />
            {displayRemark}
          </div>
        </Tag>
      </Tooltip>
    </Space>
  );
};

/**
 * Render user statistics
 */
const renderStatistics = (
  _text: unknown,
  record: UserRow,
  _showEnableDisableModal: UserColumnOptions['showEnableDisableModal'],
  t: TFunction,
) => {
  const isDeleted = record.DeletedAt !== null;

  // Determine tag text & color like original status column
  let tagColor: TagProps['color'] = 'grey';
  let tagText = t('未知状态');
  if (isDeleted) {
    tagColor = 'red';
    tagText = t('已注销');
  } else if (record.status === 1) {
    tagColor = 'green';
    tagText = t('已启用');
  } else if (record.status === 2) {
    tagColor = 'red';
    tagText = t('已禁用');
  }

  const content = (
    <Tag color={tagColor} shape='circle' size='small'>
      {tagText}
    </Tag>
  );

  const tooltipContent = (
    <div className='text-xs'>
      <div>
        {t('调用次数')}: {renderNumber(record.request_count ?? 0)}
      </div>
    </div>
  );

  return (
    <Tooltip content={tooltipContent} position='top'>
      {content}
    </Tooltip>
  );
};

// Render separate quota usage column
const renderQuotaUsage = (_text: unknown, record: UserRow, t: TFunction) => {
  const { Paragraph } = Typography;
  const used = parseInt(String(record.used_quota)) || 0;
  const remain = parseInt(String(record.quota)) || 0;
  const total = used + remain;
  const percent = total > 0 ? (remain / total) * 100 : 0;
  const popoverContent = (
    <div className='text-xs p-2'>
      <Paragraph copyable={{ content: String(renderQuota(used)) }}>
        {t('已用额度')}: {renderQuota(used)}
      </Paragraph>
      <Paragraph copyable={{ content: String(renderQuota(remain)) }}>
        {t('剩余额度')}: {renderQuota(remain)} ({percent.toFixed(0)}%)
      </Paragraph>
      <Paragraph copyable={{ content: String(renderQuota(total)) }}>
        {t('总额度')}: {renderQuota(total)}
      </Paragraph>
    </div>
  );
  return (
    <Popover content={popoverContent} position='top'>
      <Tag color='white' shape='circle'>
        <div className='flex flex-col items-end'>
          <span className='text-xs leading-none'>{`${renderQuota(remain)} / ${renderQuota(total)}`}</span>
          <Progress
            percent={percent}
            aria-label='quota usage'
            format={() => `${percent.toFixed(0)}%`}
            style={{ width: '100%', marginTop: '1px', marginBottom: 0 }}
          />
        </div>
      </Tag>
    </Popover>
  );
};

/**
 * Render invite information
 */
const renderInviteInfo = (_text: unknown, record: UserRow, t: TFunction) => {
  return (
    <div>
      <Space spacing={1}>
        <Tag color='white' shape='circle' className='!text-xs'>
          {t('邀请')}: {renderNumber(record.aff_count ?? 0)}
        </Tag>
        <Tag color='white' shape='circle' className='!text-xs'>
          {t('收益')}: {renderQuota(record.aff_history_quota ?? 0)}
        </Tag>
        <Tag color='white' shape='circle' className='!text-xs'>
          {record.inviter_id === 0
            ? t('无邀请人')
            : `${t('邀请人')}: ${record.inviter_id}`}
        </Tag>
      </Space>
    </div>
  );
};

/**
 * Render operations column
 */
const renderOperations = (
  _text: unknown,
  record: UserRow,
  {
    setEditingUser,
    setShowEditUser,
    showPromoteModal,
    showDemoteModal,
    showEnableDisableModal,
    showDeleteModal,
    showResetPasskeyModal,
    showResetTwoFAModal,
    showUserSubscriptionsModal,
    canWrite,
    canManageBilling,
    isRoot,
    viewerId,
    showRolesModal,
    t,
  }: UserColumnOptions,
) => {
  if (record.DeletedAt !== null) {
    return <></>;
  }

  const moreMenu: DropDownMenuItem[] = [
    ...(isRoot && record.role === 10
      ? [
          {
            node: 'item' as const,
            name: t('Assign administrator roles'),
            onClick: () => showRolesModal(record),
          },
        ]
      : []),
    {
      node: 'item',
      name: t('订阅管理'),
      disabled: !canManageBilling,
      onClick: () => showUserSubscriptionsModal(record),
    },
    {
      node: 'divider',
    },
    {
      node: 'item',
      name: t('重置 Passkey'),
      disabled:
        !canWrite || record.role >= 100 || (!isRoot && record.role >= 10),
      onClick: () => showResetPasskeyModal(record),
    },
    {
      node: 'item',
      name: t('重置 2FA'),
      disabled:
        !canWrite || record.role >= 100 || (!isRoot && record.role >= 10),
      onClick: () => showResetTwoFAModal(record),
    },
    {
      node: 'divider',
    },
    {
      node: 'item',
      name: t('注销'),
      disabled:
        !canWrite || record.role >= 100 || (!isRoot && record.role >= 10),
      type: 'danger',
      onClick: () => showDeleteModal(record),
    },
  ];

  return (
    <Space>
      {record.status === 1 ? (
        <Button
          type='danger'
          size='small'
          disabled={
            !canWrite ||
            record.role >= 100 ||
            record.id === viewerId ||
            (!isRoot && record.role >= 10)
          }
          onClick={() => showEnableDisableModal(record, 'disable')}
        >
          {t('禁用')}
        </Button>
      ) : (
        <Button
          size='small'
          disabled={
            !canWrite || record.role >= 100 || (!isRoot && record.role >= 10)
          }
          onClick={() => showEnableDisableModal(record, 'enable')}
        >
          {t('启用')}
        </Button>
      )}
      <Button
        type='tertiary'
        size='small'
        disabled={!canWrite || (!isRoot && record.role >= 10)}
        onClick={() => {
          setEditingUser(record);
          setShowEditUser(true);
        }}
      >
        {t('编辑')}
      </Button>
      <Button
        type='warning'
        size='small'
        disabled={!isRoot || record.role >= 10}
        onClick={() => showPromoteModal(record)}
      >
        {t('提升')}
      </Button>
      <Button
        type='secondary'
        size='small'
        disabled={!isRoot || record.role !== 10}
        onClick={() => showDemoteModal(record)}
      >
        {t('降级')}
      </Button>
      <Dropdown menu={moreMenu} trigger='click' position='bottomRight'>
        <Button
          type='tertiary'
          size='small'
          aria-label={t('操作')}
          icon={<IconMore />}
        />
      </Dropdown>
    </Space>
  );
};

/**
 * Get users table column definitions
 */
export const getUsersColumns = ({
  canWrite,
  canManageBilling,
  isRoot,
  viewerId,
  showRolesModal,
  t,
  setEditingUser,
  setShowEditUser,
  showPromoteModal,
  showDemoteModal,
  showEnableDisableModal,
  showDeleteModal,
  showResetPasskeyModal,
  showResetTwoFAModal,
  showUserSubscriptionsModal,
}: UserColumnOptions): SemiColumnProps<UserRow>[] => {
  return [
    {
      title: 'ID',
      dataIndex: 'id',
    },
    {
      title: t('用户名'),
      dataIndex: 'username',
      render: (text, record) => renderUsername(record.username, record),
    },
    {
      title: t('状态'),
      dataIndex: 'info',
      render: (text, record, _index) =>
        renderStatistics(text, record, showEnableDisableModal, t),
    },
    {
      title: t('剩余额度/总额度'),
      key: 'quota_usage',
      render: (text, record) => renderQuotaUsage(text, record, t),
    },
    {
      title: t('分组'),
      dataIndex: 'group',
      render: (_text: unknown, record) => {
        return <div>{renderGroup(record.group ?? '')}</div>;
      },
    },
    {
      title: t('角色'),
      dataIndex: 'role',
      render: (_text: unknown, record) => {
        return <div>{renderRole(record.role, t)}</div>;
      },
    },
    {
      title: t('邀请信息'),
      dataIndex: 'invite',
      render: (text, record, _index) => renderInviteInfo(text, record, t),
    },
    {
      title: t('创建时间'),
      dataIndex: 'created_at',
      render: renderTimestamp,
    },
    {
      title: t('最后登录'),
      dataIndex: 'last_login_at',
      render: renderTimestamp,
    },
    {
      title: '',
      dataIndex: 'operate',
      fixed: 'right',
      width: 200,
      render: (text, record, _index) =>
        renderOperations(text, record, {
          canWrite,
          canManageBilling,
          isRoot,
          viewerId,
          showRolesModal,
          setEditingUser,
          setShowEditUser,
          showPromoteModal,
          showDemoteModal,
          showEnableDisableModal,
          showDeleteModal,
          showResetPasskeyModal,
          showResetTwoFAModal,
          showUserSubscriptionsModal,
          t,
        }),
    },
  ];
};
