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

import React, { useState, useRef } from 'react';
import {
  API,
  showError,
  showSuccess,
  requestVerification,
} from '../../../../helpers';
import { useIsMobile } from '../../../../hooks/common/useIsMobile';
import {
  adminCreateVerification,
  normalizeUserRole,
  resolveProofToken,
  securityProofConfig,
} from '../userSecurity';
import {
  Button,
  SideSheet,
  Space,
  Spin,
  Typography,
  Card,
  Tag,
  Avatar,
  Form,
  Row,
  Col,
} from '@douyinfe/semi-ui';
import { IconSave, IconClose, IconUserAdd } from '@douyinfe/semi-icons';
import { useTranslation } from 'react-i18next';

import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type { ApiClient } from '../../../../types/api';
import type { CreateUserFormValues } from '../../../../types/users-payments';
import type { RequestVerificationHandler } from '../../../../helpers/secureApiCall';
import { readDomainResponse } from '../../../../types/models-tokens';
interface SubmitCreateUserOptions {
  values: CreateUserFormValues;
  verify?: RequestVerificationHandler;
  api?: Pick<ApiClient, 'post'>;
  onSuccess?: () => void;
  onError?: (message: string) => void;
}

const { Text, Title } = Typography;

/**
 * 创建用户的契约层（纯异步，便于测试）：
 * 角色 ≥ 管理员（role=10）时先请求 admin.user.create proof，
 * 用户取消则不发请求；普通用户直接创建，无需验证。
 */
export const submitCreateUser = async ({
  values,
  verify = requestVerification,
  api = API,
  onSuccess,
  onError,
}: SubmitCreateUserOptions) => {
  const role = normalizeUserRole(values.role) ?? 1;
  const payload = { ...values, role };
  let config;
  if (role >= 10) {
    const proof = await verify(adminCreateVerification(role));
    if (!resolveProofToken(proof)) {
      return false; // 用户取消：安静返回，不发请求
    }
    config = securityProofConfig(proof);
  }
  try {
    const res = await api.post('/api/user/', payload, config);
    const { success, message } = readDomainResponse(res.data);
    if (success) {
      onSuccess?.();
      return true;
    }
    onError?.(message);
    return false;
  } catch (error) {
    onError?.(error instanceof Error ? error.message : '请求失败');
    return false;
  }
};

const AddUserModal = (props: {
  visible: boolean;
  handleClose: () => void;
  refresh: () => void | Promise<void>;
}) => {
  const { t } = useTranslation();
  const formApiRef = useRef<FormApi<CreateUserFormValues> | null>(null);
  const [loading, setLoading] = useState(false);
  const isMobile = useIsMobile();

  const getInitValues = (): CreateUserFormValues => ({
    username: '',
    display_name: '',
    password: '',
    remark: '',
    role: 1,
  });

  const submit = async (values: CreateUserFormValues) => {
    setLoading(true);
    try {
      await submitCreateUser({
        values,
        onSuccess: () => {
          showSuccess(t('用户账户创建成功！'));
          formApiRef.current?.setValues(getInitValues());
          void props.refresh();
          props.handleClose();
        },
        onError: (message) => showError(message),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    props.handleClose();
  };

  return (
    <>
      <SideSheet
        placement={'left'}
        title={
          <Space>
            <Tag color='green' shape='circle'>
              {t('新建')}
            </Tag>
            <Title heading={4} className='m-0'>
              {t('添加用户')}
            </Title>
          </Space>
        }
        bodyStyle={{ padding: '0' }}
        visible={props.visible}
        width={isMobile ? '100%' : 600}
        footer={
          <div className='flex justify-end bg-white'>
            <Space>
              <Button
                theme='solid'
                onClick={() => formApiRef.current?.submitForm()}
                icon={<IconSave />}
                loading={loading}
              >
                {t('提交')}
              </Button>
              <Button
                theme='light'
                type='primary'
                onClick={handleCancel}
                icon={<IconClose />}
              >
                {t('取消')}
              </Button>
            </Space>
          </div>
        }
        closeIcon={null}
        onCancel={() => handleCancel()}
      >
        <Spin spinning={loading}>
          <Form<CreateUserFormValues>
            initValues={getInitValues()}
            getFormApi={(api) => (formApiRef.current = api)}
            onSubmit={(values) => {
              void submit(values);
            }}
            onSubmitFail={(errs) => {
              const first = Object.values(errs)[0];
              if (first) showError(Array.isArray(first) ? first[0] : first);
              formApiRef.current?.scrollToError();
            }}
          >
            <div className='p-2'>
              <Card className='!rounded-2xl shadow-sm border-0'>
                <div className='flex items-center mb-2'>
                  <Avatar size='small' color='blue' className='mr-2 shadow-md'>
                    <IconUserAdd size='default' />
                  </Avatar>
                  <div>
                    <Text className='text-lg font-medium'>{t('用户信息')}</Text>
                    <div className='text-xs text-gray-600'>
                      {t('创建新用户账户')}
                    </div>
                  </div>
                </div>

                <Row gutter={12}>
                  <Col span={24}>
                    <Form.Input
                      field='username'
                      label={t('用户名')}
                      placeholder={t('请输入用户名')}
                      rules={[{ required: true, message: t('请输入用户名') }]}
                      showClear
                    />
                  </Col>
                  <Col span={24}>
                    <Form.Input
                      field='display_name'
                      label={t('显示名称')}
                      placeholder={t('请输入显示名称')}
                      showClear
                    />
                  </Col>
                  <Col span={24}>
                    <Form.Input
                      field='password'
                      label={t('密码')}
                      type='password'
                      placeholder={t('请输入密码')}
                      rules={[{ required: true, message: t('请输入密码') }]}
                      showClear
                    />
                  </Col>
                  <Col span={24}>
                    <Form.Input
                      field='remark'
                      label={t('备注')}
                      placeholder={t('请输入备注（仅管理员可见）')}
                      showClear
                    />
                  </Col>
                  <Col span={24}>
                    <Form.RadioGroup
                      field='role'
                      label={t('角色')}
                      type='button'
                    >
                      <Form.Radio value={1}>{t('普通用户')}</Form.Radio>
                      <Form.Radio value={10}>{t('管理员')}</Form.Radio>
                    </Form.RadioGroup>
                  </Col>
                </Row>
              </Card>
            </div>
          </Form>
        </Spin>
      </SideSheet>
    </>
  );
};

export default AddUserModal;
