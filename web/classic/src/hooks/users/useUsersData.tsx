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

import { useState, useEffect } from 'react';
import { useAdminCapabilities } from '../common/useAdminCapabilities';
import { useTranslation } from 'react-i18next';
import {
  API,
  showError,
  showSuccess,
  requestVerification,
} from '../../helpers';
import { ITEMS_PER_PAGE } from '../../constants';
import { useTableCompactMode } from '../common/useTableCompactMode';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type { OnRow } from '@douyinfe/semi-ui/lib/es/table/interface';
import type {
  EditingUser,
  UserDTO,
  UserRow,
  UsersFilterValues,
  GroupOption,
  UserManageAction,
} from '../../types/users-payments';
import {
  isUserDTO,
  readDomainPage,
  readStringList,
} from '../../types/users-payments';
import { readDomainResponse, isDomainRecord } from '../../types/models-tokens';
import {
  adminDeleteVerification,
  adminManageVerification,
  adminPasskeyResetVerification,
  adminTwoFADisableVerification,
  resolveProofToken,
  securityProofConfig,
} from '../../components/table/users/userSecurity';

export const useUsersData = () => {
  const { t } = useTranslation();
  const { can } = useAdminCapabilities();
  const [compactMode, setCompactMode] = useTableCompactMode('users');

  // State management
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePage, setActivePage] = useState(1);
  const [pageSize, setPageSize] = useState(ITEMS_PER_PAGE);
  const [searching, setSearching] = useState(false);
  const [groupOptions, setGroupOptions] = useState<GroupOption[]>([]);
  const [userCount, setUserCount] = useState(0);

  // Modal states
  const [showAddUser, setShowAddUser] = useState(false);
  const [showEditUser, setShowEditUser] = useState(false);
  const [editingUser, setEditingUser] = useState<EditingUser>({
    id: undefined,
  });

  // Form initial values
  const formInitValues: UsersFilterValues = {
    searchKeyword: '',
    searchGroup: '',
  };

  // Form API reference
  const [formApi, setFormApi] = useState<FormApi<UsersFilterValues> | null>(
    null,
  );

  // Get form values helper function
  const getFormValues = () => {
    const formValues = formApi ? formApi.getValues() : formInitValues;
    return {
      searchKeyword: formValues.searchKeyword || '',
      searchGroup: formValues.searchGroup || '',
    };
  };

  // Set user format with key field
  const setUserFormat = (items: UserDTO[]) => {
    setUsers(items.map((user) => ({ ...user, key: user.id })));
  };

  // Load users data
  const loadUsers = async (startIdx: number, pageSize: number) => {
    setLoading(true);
    const res = await API.get(`/api/user/?p=${startIdx}&page_size=${pageSize}`);
    const { success, message, data: payload } = readDomainResponse(res.data);
    const data = success
      ? readDomainPage(payload, isUserDTO)
      : { items: [], page: 1, total: 0 };
    if (success) {
      const newPageData = data.items;
      setActivePage(data.page);
      setUserCount(data.total);
      setUserFormat(newPageData);
    } else {
      showError(message);
    }
    setLoading(false);
  };

  // Search users with keyword and group
  const searchUsers = async (
    startIdx = 1,
    pageSize = ITEMS_PER_PAGE,
    searchKeyword: string | null = null,
    searchGroup: string | null = null,
  ) => {
    // If no parameters passed, get values from form
    if (searchKeyword === null || searchGroup === null) {
      const formValues = getFormValues();
      searchKeyword = formValues.searchKeyword;
      searchGroup = formValues.searchGroup;
    }

    if (searchKeyword === '' && searchGroup === '') {
      // If keyword is blank, load files instead
      await loadUsers(startIdx, pageSize);
      return;
    }
    setSearching(true);
    const res = await API.get(
      `/api/user/search?keyword=${searchKeyword}&group=${searchGroup}&p=${startIdx}&page_size=${pageSize}`,
    );
    const { success, message, data: payload } = readDomainResponse(res.data);
    const data = success
      ? readDomainPage(payload, isUserDTO)
      : { items: [], page: 1, total: 0 };
    if (success) {
      const newPageData = data.items;
      setActivePage(data.page);
      setUserCount(data.total);
      setUserFormat(newPageData);
    } else {
      showError(message);
    }
    setSearching(false);
  };

  // Manage user operations (promote, demote, enable, disable, delete).
  // 敏感操作先走二次验证拿一次性 proof；用户取消则安静返回，不发请求也不报错。
  const manageUser = async (
    userId: number,
    action: UserManageAction,
    record?: { id?: number; username?: string },
  ) => {
    setLoading(true);
    try {
      const verification =
        action === 'delete'
          ? adminDeleteVerification(userId)
          : adminManageVerification(userId, action);
      const proof = await requestVerification({
        ...verification,
        title: action === 'delete' ? t('注销用户') : t('用户管理操作'),
        description: record?.username
          ? t('目标用户：{{username}}', { username: record.username })
          : undefined,
      });
      if (!resolveProofToken(proof)) {
        return false;
      }

      const res = await API.post(
        '/api/user/manage',
        { id: userId, action },
        securityProofConfig(proof),
      );

      const { success, message, data } = readDomainResponse(res.data);
      if (success) {
        showSuccess(t('操作成功完成！'));
        const user =
          isDomainRecord(data) &&
          typeof data.status === 'number' &&
          typeof data.role === 'number'
            ? { status: data.status, role: data.role }
            : undefined;
        if (action !== 'delete' && !user)
          throw new Error('Invalid user management response');

        // Create a new array and new object to ensure React detects changes
        const newUsers = users.map((u) => {
          if (u.id === userId) {
            if (action === 'delete') {
              return { ...u, DeletedAt: new Date() };
            }
            return {
              ...u,
              status: user?.status ?? u.status,
              role: user?.role ?? u.role,
            };
          }
          return u;
        });

        setUsers(newUsers);
        return true;
      }
      showError(message);
      return false;
    } catch (error) {
      showError(error instanceof Error ? error.message : error);
      return false;
    } finally {
      setLoading(false);
    }
  };

  const resetUserPasskey = async (
    user: { id: number; username?: string } | null,
  ) => {
    if (!user) {
      return false;
    }
    try {
      const proof = await requestVerification({
        ...adminPasskeyResetVerification(user.id),
        title: t('重置 Passkey'),
        description: user.username
          ? t('目标用户：{{username}}', { username: user.username })
          : undefined,
      });
      if (!resolveProofToken(proof)) {
        return false;
      }
      const res = await API.delete(
        `/api/user/${user.id}/reset_passkey`,
        securityProofConfig(proof),
      );
      const { success, message, data: _data } = readDomainResponse(res.data);
      if (success) {
        showSuccess(t('Passkey 已重置'));
        return true;
      }
      showError(message || t('操作失败，请重试'));
      return false;
    } catch (_error) {
      showError(t('操作失败，请重试'));
      return false;
    }
  };

  const resetUserTwoFA = async (
    user: { id: number; username?: string } | null,
  ) => {
    if (!user) {
      return false;
    }
    try {
      const proof = await requestVerification({
        ...adminTwoFADisableVerification(user.id),
        title: t('重置两步验证'),
        description: user.username
          ? t('目标用户：{{username}}', { username: user.username })
          : undefined,
      });
      if (!resolveProofToken(proof)) {
        return false;
      }
      const res = await API.delete(
        `/api/user/${user.id}/2fa`,
        securityProofConfig(proof),
      );
      const { success, message, data: _data } = readDomainResponse(res.data);
      if (success) {
        showSuccess(t('二步验证已重置'));
        return true;
      }
      showError(message || t('操作失败，请重试'));
      return false;
    } catch (_error) {
      showError(t('操作失败，请重试'));
      return false;
    }
  };

  // Handle page change
  const handlePageChange = (page: number) => {
    setActivePage(page);
    const { searchKeyword, searchGroup } = getFormValues();
    if (searchKeyword === '' && searchGroup === '') {
      void loadUsers(page, pageSize).then();
    } else {
      void searchUsers(page, pageSize, searchKeyword, searchGroup).then();
    }
  };

  // Handle page size change
  const handlePageSizeChange = (size: number) => {
    localStorage.setItem('page-size', size + '');
    setPageSize(size);
    setActivePage(1);
    loadUsers(activePage, size)
      .then()
      .catch((reason) => {
        showError(reason);
      });
  };

  // Handle table row styling for disabled/deleted users
  const handleRow: OnRow<UserRow> = (record) => {
    if (!record) return {};
    if (record.DeletedAt !== null || record.status !== 1) {
      return {
        style: {
          background: 'var(--semi-color-disabled-border)',
        },
      };
    } else {
      return {};
    }
  };

  // Refresh data
  const refresh = async (page = activePage) => {
    const { searchKeyword, searchGroup } = getFormValues();
    if (searchKeyword === '' && searchGroup === '') {
      await loadUsers(page, pageSize);
    } else {
      await searchUsers(page, pageSize, searchKeyword, searchGroup);
    }
  };

  // Fetch groups data
  const fetchGroups = async () => {
    if (!can('group', 'read')) return;
    try {
      const res = await API.get(`/api/group/`);
      if (res === undefined) {
        return;
      }
      setGroupOptions(
        readStringList(readDomainResponse(res.data).data).map((group) => ({
          label: group,
          value: group,
        })),
      );
    } catch (error) {
      showError(error instanceof Error ? error.message : error);
    }
  };

  // Modal control functions
  const closeAddUser = () => {
    setShowAddUser(false);
  };

  const closeEditUser = () => {
    setShowEditUser(false);
    setEditingUser({
      id: undefined,
    });
  };

  // Initialize data on component mount
  useEffect(() => {
    loadUsers(0, pageSize)
      .then()
      .catch((reason) => {
        showError(reason);
      });
    void fetchGroups().then();
  }, []);

  return {
    // Data state
    users,
    loading,
    activePage,
    pageSize,
    userCount,
    searching,
    groupOptions,

    // Modal state
    showAddUser,
    showEditUser,
    editingUser,
    setShowAddUser,
    setShowEditUser,
    setEditingUser,

    // Form state
    formInitValues,
    formApi,
    setFormApi,

    // UI state
    compactMode,
    setCompactMode,

    // Actions
    loadUsers,
    searchUsers,
    manageUser,
    resetUserPasskey,
    resetUserTwoFA,
    handlePageChange,
    handlePageSizeChange,
    handleRow,
    refresh,
    closeAddUser,
    closeEditUser,
    getFormValues,

    // Translation
    t,
  };
};

export type UsersData = ReturnType<typeof useUsersData>;
