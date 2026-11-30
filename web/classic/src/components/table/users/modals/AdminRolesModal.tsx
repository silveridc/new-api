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

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Banner,
  Button,
  Space,
  Spin,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import Modal from '../../../common/ui/AccessibleModal';
import CardTable from '../../../common/ui/CardTable';
import RoleEditorModal from './RoleEditorModal';
import { showError, showSuccess } from '../../../../helpers';
import { useAdminCapabilities } from '../../../../hooks/common/useAdminCapabilities';
import {
  deleteAdminRole,
  getAdminRoles,
  getPermissionCatalog,
  type ManagedRole,
} from '../../../../services/adminRoles';
import type { PermissionCatalog } from '../../../../lib/admin-permissions';

interface Props {
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
}

export default function AdminRolesModal(props: Props) {
  const { isRoot } = useAdminCapabilities();
  if (!props.visible || !isRoot) return null;
  return (
    <AdminRolesContent onClose={props.onClose} onChanged={props.onChanged} />
  );
}

function AdminRolesContent(props: Omit<Props, 'visible'>) {
  const { t } = useTranslation();
  const [data, setData] = useState<{
    roles: ManagedRole[];
    catalog: PermissionCatalog;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<ManagedRole | null | undefined>(
    undefined,
  );
  const [deleting, setDeleting] = useState<ManagedRole | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    setData(null);
    setFailed(false);
    void Promise.all([getAdminRoles(), getPermissionCatalog()])
      .then(([roles, catalog]) => {
        if (active) setData({ roles, catalog });
      })
      .catch((error: unknown) => {
        if (active) {
          setFailed(true);
          showError(error);
        }
      });
    return () => {
      active = false;
    };
  }, [revision]);

  const changed = () => {
    setRevision((value) => value + 1);
    props.onChanged();
  };
  const remove = async () => {
    if (!deleting || deleting.built_in || deleting.superuser || pending.current)
      return;
    pending.current = true;
    setBusy(true);
    try {
      if (!(await deleteAdminRole(deleting.key))) return;
      setDeleting(null);
      changed();
      showSuccess(t('Role deleted successfully'));
    } catch (error) {
      showError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        visible={editing === undefined && !deleting}
        title={t('Administrator roles')}
        style={{ width: 'min(960px, calc(100vw - 32px))' }}
        bodyStyle={{ maxHeight: '65vh', overflowY: 'auto' }}
        onCancel={props.onClose}
        footer={<Button onClick={props.onClose}>{t('关闭')}</Button>}
      >
        <Typography.Paragraph>
          {t(
            'Create reusable permission sets and assign multiple roles to administrators.',
          )}
        </Typography.Paragraph>
        <Button
          theme='solid'
          disabled={!data || data.catalog.resources.length === 0}
          onClick={() => setEditing(null)}
        >
          {t('Create role')}
        </Button>
        {failed && (
          <div role='alert'>
            <Banner type='danger' description={t('加载失败')} closeIcon={null}>
              <Button onClick={() => setRevision((value) => value + 1)}>
                {t('重试')}
              </Button>
            </Banner>
          </div>
        )}
        {!data && !failed && <Spin aria-label={t('加载中...')} />}
        {data && (
          <CardTable<ManagedRole>
            rowKey='key'
            dataSource={data.roles}
            pagination={false}
            columns={[
              {
                title: t('名称'),
                dataIndex: 'name',
                render: (_value, role) => (
                  <div className='max-w-sm break-words'>
                    <Typography.Text strong>{role.name}</Typography.Text>
                    <div className='break-all'>{role.key}</div>
                    <div>{role.description}</div>
                  </div>
                ),
              },
              {
                title: t('状态'),
                dataIndex: 'enabled',
                render: (_value, role) => (
                  <Space wrap>
                    {role.built_in && <Tag>{t('Built-in role')}</Tag>}
                    <Tag color={role.enabled ? 'green' : 'grey'}>
                      {role.enabled ? t('已启用') : t('已禁用')}
                    </Tag>
                  </Space>
                ),
              },
              {
                title: t('操作'),
                key: 'actions',
                render: (_value, role) => (
                  <Space wrap>
                    <Button size='small' onClick={() => setEditing(role)}>
                      {role.built_in || role.superuser
                        ? t('View role')
                        : t('编辑')}
                    </Button>
                    {!role.built_in && !role.superuser && (
                      <Button
                        size='small'
                        type='danger'
                        onClick={() => setDeleting(role)}
                      >
                        {t('删除')}
                      </Button>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        )}
      </Modal>
      {editing !== undefined && data && (
        <RoleEditorModal
          role={editing}
          resources={data.catalog.resources}
          onClose={() => setEditing(undefined)}
          onSaved={changed}
        />
      )}
      <Modal
        visible={!!deleting}
        title={t('Delete role {{name}}?', { name: deleting?.name })}
        maskClosable={false}
        closeOnEsc={!busy}
        onCancel={() => {
          if (!busy) setDeleting(null);
        }}
        okType='danger'
        okText={t('删除')}
        okButtonProps={{ 'aria-label': t('删除') }}
        cancelText={t('取消')}
        confirmLoading={busy}
        cancelButtonProps={{ disabled: busy, 'aria-label': t('取消') }}
        onOk={() => {
          void remove();
        }}
      >
        {t(
          'Deleting a role removes its assignments. Managed administrators without roles keep only individual overrides.',
        )}
      </Modal>
    </>
  );
}
