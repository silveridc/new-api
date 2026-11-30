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
import { Modal } from '@douyinfe/semi-ui';

import type { UsersData } from '../../../../hooks/users/useUsersData';
import type { UserActionModalProps } from '../../../../types/users-payments';

const DeleteUserModal = ({
  visible,
  onCancel,
  user,
  users,
  activePage,
  refresh,
  manageUser,
  t,
}: Omit<UserActionModalProps, 'onConfirm'> &
  Pick<UsersData, 'users' | 'activePage' | 'refresh' | 'manageUser'>) => {
  const handleConfirm = async () => {
    // manageUser 内部先走 admin.user.delete 二次验证；取消或失败返回 false，
    // 此时保留弹窗、不发刷新请求
    if (!user) return;
    const success = await manageUser(user.id, 'delete', user);
    if (!success) {
      return;
    }
    await refresh();
    setTimeout(() => {
      if (users.length === 0 && activePage > 1) {
        void refresh(activePage - 1);
      }
    }, 100);
    onCancel(); // Close modal after success
  };

  return (
    <Modal
      title={t('确定是否要注销此用户？')}
      visible={visible}
      onCancel={onCancel}
      onOk={handleConfirm}
    >
      {t('相当于删除用户，此修改将不可逆')}
    </Modal>
  );
};

export default DeleteUserModal;
