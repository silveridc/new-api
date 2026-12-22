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
  Checkbox,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import Modal from '../../../common/ui/AccessibleModal';
import { useAdminCapabilities } from '../../../../hooks/common/useAdminCapabilities';
import { showError, showSuccess } from '../../../../helpers';
import { ROLE } from '../../../../lib/roles';
import type { UserRow } from '../../../../types/users-payments';
import {
  getAdminRoles,
  getRoleAssignment,
  saveRoleAssignment,
  type ManagedRole,
  type RoleAssignment,
} from '../../../../services/adminRoles';

interface Props {
  user: UserRow | null;
  onClose: () => void;
  onChanged: () => void;
}

export default function UserRolesModal(props: Props) {
  const { isRoot } = useAdminCapabilities();
  if (!isRoot || props.user?.role !== ROLE.ADMIN) return null;
  return (
    <UserRolesContent
      key={props.user.id}
      userId={props.user.id}
      username={props.user.username}
      onClose={props.onClose}
      onChanged={props.onChanged}
    />
  );
}

function UserRolesContent(props: {
  userId: number;
  username: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [data, setData] = useState<{
    roles: ManagedRole[];
    assignment: RoleAssignment;
  } | null>(null);
  const [draft, setDraft] = useState<RoleAssignment>({
    managed: false,
    role_keys: [],
  });
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    setData(null);
    setFailed(false);
    void Promise.all([getAdminRoles(), getRoleAssignment(props.userId)])
      .then(([roles, assignment]) => {
        if (active) {
          setData({ roles, assignment });
          setDraft(assignment);
        }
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
  }, [props.userId, revision]);
  const choices =
    data?.roles.filter((role) => !role.built_in && !role.superuser) ?? [];
  const invalid =
    draft.managed &&
    draft.role_keys.some(
      (key) => !choices.some((role) => role.key === key && role.enabled),
    );
  const save = async () => {
    if (!data || invalid || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      if (!(await saveRoleAssignment(props.userId, draft))) return;
      showSuccess(t('Administrator roles updated'));
      props.onChanged();
      props.onClose();
    } catch (error) {
      showError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      visible
      title={t('Assign administrator roles')}
      style={{ width: 'min(680px, calc(100vw - 32px))' }}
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
          <Button
            theme='solid'
            loading={busy}
            disabled={!data || invalid}
            onClick={() => {
              void save();
            }}
          >
            {t('保存')}
          </Button>
        </Space>
      }
    >
      <Typography.Paragraph className='break-all'>
        {props.username}
      </Typography.Paragraph>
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
        <div className='space-y-4'>
          <div className='flex items-center justify-between gap-3'>
            <label htmlFor='managed-admin-roles'>{t('Use custom roles')}</label>
            <Switch
              id='managed-admin-roles'
              size='small'
              aria-label={t('Use custom roles')}
              checked={draft.managed}
              disabled={busy}
              onChange={(managed) =>
                setDraft((current) => ({ ...current, managed }))
              }
            />
          </div>
          <Typography.Paragraph>
            {draft.managed
              ? t(
                  'Without assigned roles, only individual permission overrides apply.',
                )
              : t(
                  'Legacy administrator permissions apply. Individual overrides are preserved.',
                )}
          </Typography.Paragraph>
          {draft.managed && choices.length === 0 && (
            <Typography.Paragraph>
              {t('Create a role in Administrator roles first.')}
            </Typography.Paragraph>
          )}
          {draft.managed &&
            choices.map((role) => (
              <div key={role.key} className='flex items-start gap-3'>
                <Checkbox
                  checked={draft.role_keys.includes(role.key)}
                  disabled={
                    busy ||
                    (!role.enabled && !draft.role_keys.includes(role.key))
                  }
                  onChange={(event) => {
                    const checked = event.target.checked === true;
                    setDraft((current) => ({
                      ...current,
                      role_keys: checked
                        ? [...new Set([...current.role_keys, role.key])]
                        : current.role_keys.filter((key) => key !== role.key),
                    }));
                  }}
                >
                  {role.name}
                </Checkbox>
                <div className='min-w-0 break-words'>
                  {!role.enabled && <Tag>{t('已禁用')}</Tag>}
                  {role.description && (
                    <Typography.Paragraph>
                      {role.description}
                    </Typography.Paragraph>
                  )}
                </div>
              </div>
            ))}
          {invalid && (
            <div role='alert'>
              <Banner
                type='danger'
                description={t(
                  'Disabled or unavailable roles must be removed before saving.',
                )}
              />
            </div>
          )}
          {draft.managed &&
            draft.role_keys
              .filter((key) => !choices.some((role) => role.key === key))
              .map((key) => (
                <Button
                  key={key}
                  disabled={busy}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      role_keys: current.role_keys.filter(
                        (value) => value !== key,
                      ),
                    }))
                  }
                >
                  {t('Remove')} {key}
                </Button>
              ))}
        </div>
      )}
    </Modal>
  );
}
