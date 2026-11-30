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
import { useTranslation } from 'react-i18next';
import {
  API,
  showError,
  showSuccess,
  getOAuthProviderIcon,
  requestVerification,
} from '../../../../helpers';
import {
  adminBindingClearVerification,
  resolveProofToken,
  securityProofConfig,
} from '../userSecurity';
import {
  Modal,
  Spin,
  Typography,
  Card,
  Checkbox,
  Tag,
  Button,
} from '@douyinfe/semi-ui';
import {
  IconLink,
  IconMail,
  IconDelete,
  IconGithubLogo,
} from '@douyinfe/semi-icons';
import { SiDiscord, SiTelegram, SiWechat, SiLinux } from 'react-icons/si';

import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type { ApiClient } from '../../../../types/api';
import type { VerificationOperation } from '../../../../services/secureVerification';
import type { RequestVerificationHandler } from '../../../../helpers/secureApiCall';
import type {
  EditUserFormValues,
  BindingField,
  OAuthBindingDTO,
  BuiltInBindingItem,
  CustomBindingItem,
} from '../../../../types/users-payments';
import {
  isUserDTO,
  isOAuthBinding,
  readDomainList,
} from '../../../../types/users-payments';
import {
  readDomainResponse,
  isDomainRecord,
  domainErrorMessage,
} from '../../../../types/models-tokens';
interface BindingProvider {
  id: number;
  name: string;
  icon?: string;
}
interface BindingStatus {
  github_oauth?: boolean;
  discord_oauth?: boolean;
  oidc_enabled?: boolean;
  wechat_login?: boolean;
  telegram_oauth?: boolean;
  linuxdo_oauth?: boolean;
  custom_oauth_providers?: BindingProvider[];
}
interface UserBindingManagementModalProps {
  visible: boolean;
  onCancel: () => void;
  userId?: number;
  isMobile: boolean;
  formApiRef: React.RefObject<FormApi<EditUserFormValues> | null>;
}
interface PerformUnbindOptions {
  url: string;
  verification: VerificationOperation;
  verify?: RequestVerificationHandler;
  api?: Pick<ApiClient, 'delete'>;
  onSuccess?: () => void;
  onError?: (message?: string) => void;
}

const { Text } = Typography;

/**
 * 解绑契约层（纯异步，便于测试）：先请求 admin.user.binding.clear proof
 * （内置绑定带 binding_type，自定义 OAuth 带 provider_id），用户取消则
 * 不发请求；proof 一次性使用，请求声明 singleUseAuthorization。
 */
export const performUnbind = async ({
  url,
  verification,
  verify = requestVerification,
  api = API,
  onSuccess,
  onError,
}: PerformUnbindOptions) => {
  const proof = await verify(verification);
  if (!resolveProofToken(proof)) {
    return false; // 用户取消：安静返回，不发请求也不报错
  }
  try {
    const res = await api.delete(url, securityProofConfig(proof));
    const body = readDomainResponse(res.data);
    if (!body.success) {
      onError?.(body.message);
      return false;
    }
    onSuccess?.();
    return true;
  } catch (error) {
    onError?.(
      domainErrorMessage(error) ||
        (error instanceof Error ? error.message : undefined),
    );
    return false;
  }
};

const UserBindingManagementModal = ({
  visible,
  onCancel,
  userId,
  isMobile,
  formApiRef,
}: UserBindingManagementModalProps) => {
  const { t } = useTranslation();
  const [bindingLoading, setBindingLoading] = React.useState(false);
  const [showBoundOnly, setShowBoundOnly] = React.useState(true);
  const [statusInfo, setStatusInfo] = React.useState<BindingStatus>({});
  const [customOAuthBindings, setCustomOAuthBindings] = React.useState<
    OAuthBindingDTO[]
  >([]);
  const [builtInBindings, setBuiltInBindings] = React.useState<
    Partial<Record<BindingField, string>>
  >({});
  const [githubLogin, setGithubLogin] = React.useState('');
  const [bindingActionLoading, setBindingActionLoading] = React.useState<
    Record<string, boolean>
  >({});

  const loadBindingData = React.useCallback(async () => {
    if (!userId) return;

    setBindingLoading(true);
    try {
      const [statusRes, customBindingRes, userRes] = await Promise.all([
        API.get('/api/status'),
        API.get(`/api/user/${userId}/oauth/bindings`),
        API.get(`/api/user/${userId}`),
      ]);

      const statusBody = readDomainResponse(statusRes.data);
      const customBody = readDomainResponse(customBindingRes.data);
      const userBody = readDomainResponse(userRes.data);
      if (statusBody.success && isDomainRecord(statusBody.data)) {
        const data = statusBody.data;
        const next: BindingStatus = {};
        for (const key of [
          'github_oauth',
          'discord_oauth',
          'oidc_enabled',
          'wechat_login',
          'telegram_oauth',
          'linuxdo_oauth',
        ] as const) {
          if (typeof data[key] === 'boolean') next[key] = data[key];
        }
        next.custom_oauth_providers = readDomainList(
          data.custom_oauth_providers,
          (provider): provider is BindingProvider =>
            isDomainRecord(provider) &&
            typeof provider.id === 'number' &&
            typeof provider.name === 'string' &&
            (provider.icon === undefined || typeof provider.icon === 'string'),
        );
        setStatusInfo(next);
      } else showError(statusBody.message || t('操作失败'));
      if (customBody.success)
        setCustomOAuthBindings(readDomainList(customBody.data, isOAuthBinding));
      else showError(customBody.message || t('操作失败'));
      if (userBody.success && isUserDTO(userBody.data)) {
        const userData = userBody.data;
        setGithubLogin(userData.github_login || '');
        if (userData.github_id && !userData.github_login) {
          void API.post(`/api/user/${userId}/github-login/refresh`)
            .then((res) => {
              const body = readDomainResponse(res.data);
              if (
                body.success &&
                isDomainRecord(body.data) &&
                typeof body.data.github_login === 'string'
              )
                setGithubLogin(body.data.github_login);
            })
            .catch(() => {});
        }
        setBuiltInBindings({
          email: userData.email || '',
          github_id: userData.github_id || '',
          discord_id: userData.discord_id || '',
          oidc_id: userData.oidc_id || '',
          wechat_id: userData.wechat_id || '',
          telegram_id: userData.telegram_id || '',
          linux_do_id: userData.linux_do_id || '',
        });
      } else showError(userBody.message || t('操作失败'));
    } catch (error) {
      showError(
        domainErrorMessage(error) ||
          (error instanceof Error ? error.message : t('操作失败')),
      );
    } finally {
      setBindingLoading(false);
    }
  }, [t, userId]);

  React.useEffect(() => {
    if (!visible) return;
    setShowBoundOnly(true);
    setBindingActionLoading({});
    void loadBindingData();
  }, [visible, loadBindingData]);

  const setBindingLoadingState = (key: string, value: boolean) => {
    setBindingActionLoading((prev) => ({ ...prev, [key]: value }));
  };

  const handleUnbindBuiltInAccount = (bindingItem: BuiltInBindingItem) => {
    if (!userId) return;

    Modal.confirm({
      title: t('确认解绑'),
      content: t('确定要解绑 {{name}} 吗？', { name: bindingItem.name }),
      okText: t('确认'),
      cancelText: t('取消'),
      onOk: async () => {
        const loadingKey = `builtin-${bindingItem.key}`;
        setBindingLoadingState(loadingKey, true);
        try {
          await performUnbind({
            url: `/api/user/${userId}/bindings/${bindingItem.key}`,
            verification: adminBindingClearVerification(userId, {
              bindingType: bindingItem.key,
            }),
            onSuccess: () => {
              setBuiltInBindings((prev) => ({
                ...prev,
                [bindingItem.field]: '',
              }));
              formApiRef.current?.setValue(bindingItem.field, '');
              showSuccess(t('解绑成功'));
            },
            onError: (message) => showError(message || t('操作失败')),
          });
        } finally {
          setBindingLoadingState(loadingKey, false);
        }
      },
    });
  };

  const handleUnbindCustomOAuthAccount = (provider: BindingProvider) => {
    if (!userId) return;

    Modal.confirm({
      title: t('确认解绑'),
      content: t('确定要解绑 {{name}} 吗？', { name: provider.name }),
      okText: t('确认'),
      cancelText: t('取消'),
      onOk: async () => {
        const loadingKey = `custom-${provider.id}`;
        setBindingLoadingState(loadingKey, true);
        try {
          await performUnbind({
            url: `/api/user/${userId}/oauth/bindings/${provider.id}`,
            verification: adminBindingClearVerification(userId, {
              providerId: provider.id,
            }),
            onSuccess: () => {
              setCustomOAuthBindings((prev) =>
                prev.filter(
                  (item) => Number(item.provider_id) !== Number(provider.id),
                ),
              );
              showSuccess(t('解绑成功'));
            },
            onError: (message) => showError(message || t('操作失败')),
          });
        } finally {
          setBindingLoadingState(loadingKey, false);
        }
      },
    });
  };

  const currentValues = formApiRef.current?.getValues?.() || {};
  const getBuiltInBindingValue = (field: BindingField) =>
    builtInBindings[field] || currentValues[field] || '';

  const builtInBindingItems: Omit<BuiltInBindingItem, 'type'>[] = [
    {
      key: 'email',
      field: 'email',
      name: t('邮箱'),
      enabled: true,
      value: getBuiltInBindingValue('email'),
      icon: (
        <IconMail
          size='default'
          className='text-slate-600 dark:text-slate-300'
        />
      ),
    },
    {
      key: 'github',
      field: 'github_id',
      name: 'GitHub',
      enabled: Boolean(statusInfo.github_oauth),
      value: getBuiltInBindingValue('github_id'),
      displayValue: getBuiltInBindingValue('github_id')
        ? githubLogin
          ? `@${githubLogin} · ${getBuiltInBindingValue('github_id')}`
          : getBuiltInBindingValue('github_id')
        : '',
      icon: (
        <IconGithubLogo
          size='default'
          className='text-slate-600 dark:text-slate-300'
        />
      ),
    },
    {
      key: 'discord',
      field: 'discord_id',
      name: 'Discord',
      enabled: Boolean(statusInfo.discord_oauth),
      value: getBuiltInBindingValue('discord_id'),
      icon: (
        <SiDiscord size={20} className='text-slate-600 dark:text-slate-300' />
      ),
    },
    {
      key: 'oidc',
      field: 'oidc_id',
      name: 'OIDC',
      enabled: Boolean(statusInfo.oidc_enabled),
      value: getBuiltInBindingValue('oidc_id'),
      icon: (
        <IconLink
          size='default'
          className='text-slate-600 dark:text-slate-300'
        />
      ),
    },
    {
      key: 'wechat',
      field: 'wechat_id',
      name: t('微信'),
      enabled: Boolean(statusInfo.wechat_login),
      value: getBuiltInBindingValue('wechat_id'),
      icon: (
        <SiWechat size={20} className='text-slate-600 dark:text-slate-300' />
      ),
    },
    {
      key: 'telegram',
      field: 'telegram_id',
      name: 'Telegram',
      enabled: Boolean(statusInfo.telegram_oauth),
      value: getBuiltInBindingValue('telegram_id'),
      icon: (
        <SiTelegram size={20} className='text-slate-600 dark:text-slate-300' />
      ),
    },
    {
      key: 'linuxdo',
      field: 'linux_do_id',
      name: 'LinuxDO',
      enabled: Boolean(statusInfo.linuxdo_oauth),
      value: getBuiltInBindingValue('linux_do_id'),
      icon: (
        <SiLinux size={20} className='text-slate-600 dark:text-slate-300' />
      ),
    },
  ];

  const customBindingMap = new Map(
    customOAuthBindings.map((item) => [Number(item.provider_id), item]),
  );

  const customProviderMap = new Map(
    (statusInfo.custom_oauth_providers || []).map((provider) => [
      Number(provider.id),
      provider,
    ]),
  );

  customOAuthBindings.forEach((binding) => {
    if (!customProviderMap.has(Number(binding.provider_id))) {
      customProviderMap.set(Number(binding.provider_id), {
        id: binding.provider_id,
        name: binding.provider_name,
        icon: binding.provider_icon,
      });
    }
  });

  const customBindingItems: Omit<CustomBindingItem, 'type'>[] = Array.from(
    customProviderMap.values(),
  ).map((provider) => {
    const binding = customBindingMap.get(Number(provider.id));
    return {
      key: `custom-${provider.id}`,
      providerId: provider.id,
      name: provider.name,
      enabled: true,
      value: binding?.provider_user_id || '',
      icon: getOAuthProviderIcon(
        provider.icon || binding?.provider_icon || '',
        20,
      ),
    };
  });

  const allBindingItems: (BuiltInBindingItem | CustomBindingItem)[] = [
    ...builtInBindingItems.map((item) => ({
      ...item,
      type: 'builtin' as const,
    })),
    ...customBindingItems.map((item) => ({ ...item, type: 'custom' as const })),
  ];

  const boundCount = allBindingItems.filter((item) =>
    Boolean(item.value),
  ).length;

  const visibleBindingItems = showBoundOnly
    ? allBindingItems.filter((item) => Boolean(item.value))
    : allBindingItems;

  return (
    <Modal
      centered
      visible={visible}
      onCancel={onCancel}
      footer={null}
      width={isMobile ? '100%' : 760}
      title={
        <div className='flex items-center'>
          <IconLink className='mr-2' />
          {t('账户绑定管理')}
        </div>
      }
    >
      <Spin spinning={bindingLoading}>
        <div className='max-h-[68vh] overflow-y-auto pr-1 pb-2'>
          <div className='flex items-center justify-between mb-4 gap-3 flex-wrap'>
            <Checkbox
              checked={showBoundOnly}
              onChange={(e) => setShowBoundOnly(Boolean(e.target.checked))}
            >
              {t('仅显示已绑定')}
            </Checkbox>
            <Text type='tertiary'>
              {t('已绑定')} {boundCount} / {allBindingItems.length}
            </Text>
          </div>

          {visibleBindingItems.length === 0 ? (
            <Card className='!rounded-2xl border-solid'>
              <Text type='tertiary'>{t('暂无已绑定项')}</Text>
            </Card>
          ) : (
            <div className='grid grid-cols-1 lg:grid-cols-2 gap-4'>
              {visibleBindingItems.map((item, index) => {
                const isBound = Boolean(item.value);
                const loadingKey =
                  item.type === 'builtin'
                    ? `builtin-${item.key}`
                    : `custom-${item.providerId}`;
                const statusText = isBound
                  ? item.value
                  : item.enabled
                    ? t('未绑定')
                    : t('未启用');
                const shouldSpanTwoColsOnDesktop =
                  visibleBindingItems.length % 2 === 1 &&
                  index === visibleBindingItems.length - 1;

                return (
                  <Card
                    key={item.key}
                    className={`!rounded-xl ${shouldSpanTwoColsOnDesktop ? 'lg:col-span-2' : ''}`}
                  >
                    <div className='flex items-center justify-between gap-3 min-h-[92px]'>
                      <div className='flex items-center flex-1 min-w-0'>
                        <div className='w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center mr-3 flex-shrink-0'>
                          {item.icon}
                        </div>
                        <div className='min-w-0 flex-1'>
                          <div className='font-medium text-gray-900 flex items-center gap-2'>
                            <span>{item.name}</span>
                            <Tag size='small' color='white'>
                              {item.type === 'builtin'
                                ? t('内置')
                                : t('自定义')}
                            </Tag>
                          </div>
                          <div className='text-sm text-gray-500 truncate'>
                            {item.displayValue || statusText}
                          </div>
                        </div>
                      </div>
                      <Button
                        type='danger'
                        theme='borderless'
                        icon={<IconDelete />}
                        size='small'
                        disabled={!isBound}
                        loading={Boolean(bindingActionLoading[loadingKey])}
                        onClick={() => {
                          if (item.type === 'builtin') {
                            handleUnbindBuiltInAccount(item);
                            return;
                          }
                          handleUnbindCustomOAuthAccount({
                            id: item.providerId,
                            name: item.name,
                          });
                        }}
                      >
                        {t('解绑')}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </Spin>
    </Modal>
  );
};

export default UserBindingManagementModal;
