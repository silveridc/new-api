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

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Form, Space } from '@douyinfe/semi-ui';
import Modal from '../../../common/ui/AccessibleModal';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import PermissionMatrix from '../../../common/ui/PermissionMatrix';
import type { PermissionResourceDef } from '../../../../lib/admin-permissions';
import { showError, showSuccess } from '../../../../helpers';
import { useAdminCapabilities } from '../../../../hooks/common/useAdminCapabilities';
import {
  saveAdminRole,
  type ManagedRole,
  type RoleValues,
} from '../../../../services/adminRoles';

interface Props {
  role: ManagedRole | null;
  resources: PermissionResourceDef[];
  onClose: () => void;
  onSaved: () => void;
}

export default function RoleEditorModal(props: Props) {
  const { t } = useTranslation();
  const { isRoot } = useAdminCapabilities();
  const form = useRef<FormApi<RoleValues> | null>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [grants, setGrants] = useState(props.role?.grants ?? {});
  const readOnly =
    props.role?.built_in === true || props.role?.superuser === true;
  const resources = props.resources
    .map((resource) => ({
      ...resource,
      actions: resource.actions.filter(
        (action) =>
          readOnly ||
          !(resource.resource === 'channel' && action.action === 'secret_view'),
      ),
    }))
    .filter((resource) => resource.actions.length > 0);
  if (!isRoot) return null;

  const submit = async (values: RoleValues) => {
    if (readOnly || pending.current || resources.length === 0) return;
    const key = (values.key ?? '').trim();
    const name = (values.name ?? '').trim();
    const description = (values.description ?? '').trim();
    let invalid = '';
    if (
      !/^[a-z][a-z0-9_-]{0,63}$/.test(key) ||
      key === 'admin' ||
      key === 'root'
    )
      invalid = t('Invalid role key');
    else if ([...name].length < 1 || [...name].length > 100)
      invalid = t('Role name must contain 1 to 100 characters.');
    else if ([...description].length > 1000)
      invalid = t('Role description cannot exceed 1000 characters.');
    setError(invalid);
    if (invalid) return;
    pending.current = true;
    setBusy(true);
    try {
      const saved = await saveAdminRole(
        {
          ...values,
          key,
          name,
          description,
          enabled: props.role ? values.enabled === true : true,
          grants,
        },
        !props.role,
      );
      if (!saved) return;
      showSuccess(t('Role saved successfully'));
      props.onSaved();
      props.onClose();
    } catch (error) {
      showError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  let title = t('Create role');
  if (props.role) title = readOnly ? t('View role') : t('Edit role');

  return (
    <Modal
      visible
      title={title}
      style={{ width: 'min(880px, calc(100vw - 32px))' }}
      bodyStyle={{ maxHeight: '65vh', overflowY: 'auto' }}
      maskClosable={false}
      closeOnEsc={!busy}
      onCancel={() => {
        if (!busy) props.onClose();
      }}
      footer={
        <Space>
          <Button disabled={busy} onClick={props.onClose}>
            {t('关闭')}
          </Button>
          {!readOnly && (
            <Button
              theme='solid'
              loading={busy}
              disabled={resources.length === 0}
              onClick={() => form.current?.submitForm()}
            >
              {t('保存')}
            </Button>
          )}
        </Space>
      }
    >
      <Banner
        type='info'
        description={t(
          'Only the super administrator can view full channel keys.',
        )}
      />
      {error && (
        <div role='alert'>
          <Banner type='danger' description={error} />
        </div>
      )}
      <Form<RoleValues>
        initValues={
          props.role ?? {
            key: '',
            name: '',
            description: '',
            enabled: true,
            grants: {},
          }
        }
        getFormApi={(api) => {
          form.current = api;
        }}
        disabled={readOnly || busy}
        onSubmit={(values) => {
          void submit(values);
        }}
      >
        <Form.Input
          field='key'
          label={t('Role key')}
          disabled={!!props.role || busy}
          autoComplete='off'
          maxLength={64}
        />
        <Form.Input field='name' label={t('名称')} />
        <Form.TextArea field='description' label={t('描述')} />
        {props.role && <Form.Switch field='enabled' label={t('已启用')} />}
        <Form.Slot label={t('Admin Permissions')}>
          <PermissionMatrix
            resources={resources}
            value={grants}
            onChange={setGrants}
            disabled={readOnly || busy}
          />
        </Form.Slot>
      </Form>
    </Modal>
  );
}
