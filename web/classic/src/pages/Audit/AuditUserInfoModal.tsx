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
import UserInfoModal from '../../components/table/usage-logs/modals/UserInfoModal';
import { API, timestamp2string } from '../../helpers';
import { auditRoleName } from '../../services/auditLogs';
import type { AuditLogEntry } from '../../services/auditLogs';
import type { UserInfoField } from '../../components/table/usage-logs/modals/UserInfoModal';
import type { LogUserProfile } from '../../types/logs';
import { readLogUserProfile } from '../../types/logs';
import { isObject } from '../../services/dto';

const AuditUserInfoModal = ({
  entry,
  onClose,
}: {
  entry: AuditLogEntry | null;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<LogUserProfile | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!entry) return;
    let active = true;
    setProfile(null);
    setLoading(true);
    const load = async () => {
      try {
        const response = await API.get(`/api/user/${entry.user_id}`, {
          skipErrorHandler: true,
        });
        if (active && isObject(response.data) && response.data.success) {
          setProfile(readLogUserProfile(response.data.data));
        }
      } catch {
        // Deleted or inaccessible accounts still have their recorded audit identity.
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [entry]);

  const fields = useMemo(() => {
    if (!entry) return [];
    const user: LogUserProfile = profile || {
      id: entry.user_id,
      username: entry.username,
      role: entry.actor_role,
    };
    const statusLabels: Record<number, string> = { 1: '已启用', 2: '已禁用' };
    const result: UserInfoField[] = [
      { key: 'id', label: t('用户 ID'), value: user.id, type: 'primary' },
      {
        key: 'username',
        label: t('用户名'),
        value: user.username,
        type: 'primary',
      },
      {
        key: 'display_name',
        label: t('显示名称'),
        value: user.display_name,
        type: 'primary',
      },
      { key: 'email', label: t('邮箱'), value: user.email, type: 'primary' },
      { key: 'role', label: t('角色'), value: t(auditRoleName(user.role)) },
      {
        key: 'status',
        label: t('状态'),
        value:
          user.status !== undefined && statusLabels[user.status]
            ? t(statusLabels[user.status])
            : undefined,
      },
      { key: 'group', label: t('用户组'), value: user.group },
      {
        key: 'created_at',
        label: t('创建时间'),
        value: user.created_at ? timestamp2string(user.created_at) : undefined,
      },
      {
        key: 'last_login_at',
        label: t('最近登录时间'),
        value: user.last_login_at
          ? timestamp2string(user.last_login_at)
          : undefined,
      },
    ];
    if (user.github_id) {
      result.push({
        key: 'github',
        label: 'GitHub',
        value: user.github_login
          ? `@${user.github_login} (${user.github_id})`
          : user.github_id,
      });
    }
    if (user.oidc_id) {
      result.push({ key: 'oidc', label: 'OIDC', value: user.oidc_id });
    }
    for (const [key, label] of [
      ['discord_id', 'Discord'],
      ['linux_do_id', 'LinuxDO'],
      ['wechat_id', t('微信')],
      ['telegram_id', 'Telegram'],
    ] as const) {
      if (user[key]) result.push({ key, label, value: user[key] });
    }
    if (!profile && !loading) {
      result.push({
        key: 'source',
        label: t('Information source'),
        value: t('Identity recorded in this audit event'),
        type: 'warning',
      });
    }
    return result;
  }, [entry, loading, profile, t]);

  if (!entry) return null;

  return (
    <UserInfoModal
      showUserInfo
      setShowUserInfoModal={onClose}
      fields={fields}
      loading={loading}
      t={t}
    />
  );
};

export default AuditUserInfoModal;
