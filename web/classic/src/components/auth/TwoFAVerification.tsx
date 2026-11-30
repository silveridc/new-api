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
import { API, showError, showSuccess } from '../../helpers';
import { applyAuthBundle, storeUserProfile } from '../../helpers/authSession';
import { Button, Card, Divider, Form, Typography } from '@douyinfe/semi-ui';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { InputProps } from '@douyinfe/semi-ui/lib/es/input';
import type { AuthUser } from '../../types/auth';
import { isRecord, readApiBody } from '../../types/auth-layout';

interface TwoFAVerificationProps {
  onSuccess?: (user: AuthUser) => void;
  onBack?: () => void;
  isModal?: boolean;
  flowToken?: string;
}

const { Title, Text, Paragraph } = Typography;

const TwoFAVerification = ({
  onSuccess,
  onBack,
  isModal = false,
  flowToken,
}: TwoFAVerificationProps): React.JSX.Element => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');

  const handleSubmit = async () => {
    if (!verificationCode) {
      showError(t('请输入验证码'));
      return;
    }
    // 备用码线上格式为 XXXX-XXXX，去掉分隔符后是 8 位；后端两种写法都接受
    const backupCode = verificationCode.replace(/[\s-]/g, '');
    if (useBackupCode && !/^[A-Z0-9]{8}$/i.test(backupCode)) {
      showError(t('备用码必须是8位'));
      return;
    } else if (!useBackupCode && !/^\d{6}$/.test(verificationCode)) {
      showError(t('验证码必须是6位数字'));
      return;
    }

    setLoading(true);
    try {
      const res = await API.post('/api/user/login/verify', {
        flow_token: flowToken,
        method: '2fa',
        code: useBackupCode ? backupCode : verificationCode,
      });

      const body = readApiBody(res.data);
      if (body.success) {
        const user = applyAuthBundle(body.data);
        if (!user) throw new Error(t('登录响应无效'));
        showSuccess(t('登录成功'));
        storeUserProfile(user);
        if (onSuccess) onSuccess(user);
      } else {
        showError(body.message);
      }
    } catch (error) {
      const response = isRecord(error) ? readApiBody(error.response) : {};
      const body = readApiBody(response.data);
      showError(body.message || t('验证失败，请重试'));
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress: InputProps['onKeyPress'] = (e) => {
    if (e.key === 'Enter') {
      void handleSubmit();
    }
  };

  if (isModal) {
    return (
      <div className='space-y-4'>
        <Paragraph className='text-gray-600 dark:text-gray-300'>
          {t('请输入认证器应用显示的验证码完成登录')}
        </Paragraph>

        <Form
          onSubmit={() => {
            void handleSubmit();
          }}
        >
          <Form.Input
            field='code'
            label={useBackupCode ? t('备用码') : t('验证码')}
            placeholder={
              useBackupCode ? t('请输入8位备用码') : t('请输入6位验证码')
            }
            onChange={setVerificationCode}
            onKeyPress={handleKeyPress}
            size='large'
            style={{ marginBottom: 16 }}
            autoFocus
          />

          <Button
            htmlType='submit'
            type='primary'
            loading={loading}
            block
            size='large'
            style={{ marginBottom: 16 }}
          >
            {t('验证并登录')}
          </Button>
        </Form>

        <Divider />

        <div style={{ textAlign: 'center' }}>
          <Button
            theme='borderless'
            type='tertiary'
            onClick={() => {
              setUseBackupCode(!useBackupCode);
              setVerificationCode('');
            }}
            style={{ marginRight: 16, color: '#1890ff', padding: 0 }}
          >
            {useBackupCode ? t('使用认证器验证码') : t('使用备用码')}
          </Button>

          {onBack && (
            <Button
              theme='borderless'
              type='tertiary'
              onClick={onBack}
              style={{ color: '#1890ff', padding: 0 }}
            >
              {t('返回登录')}
            </Button>
          )}
        </div>

        <div className='bg-gray-50 dark:bg-gray-800 rounded-lg p-3'>
          <Text size='small' type='secondary'>
            <strong>{t('提示：')}</strong>
            <br />
            {t('• 验证码每30秒更新一次')}
            <br />
            {t('• 如果无法获取验证码，请使用备用码')}
            <br />
            {t('• 每个备用码只能使用一次')}
          </Text>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: '60vh',
      }}
    >
      <Card style={{ width: 400, padding: 24 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <Title heading={3}>{t('两步验证')}</Title>
          <Paragraph type='secondary'>
            {t('请输入认证器应用显示的验证码完成登录')}
          </Paragraph>
        </div>

        <Form
          onSubmit={() => {
            void handleSubmit();
          }}
        >
          <Form.Input
            field='code'
            label={useBackupCode ? t('备用码') : t('验证码')}
            placeholder={
              useBackupCode ? t('请输入8位备用码') : t('请输入6位验证码')
            }
            onChange={setVerificationCode}
            onKeyPress={handleKeyPress}
            size='large'
            style={{ marginBottom: 16 }}
            autoFocus
          />

          <Button
            htmlType='submit'
            type='primary'
            loading={loading}
            block
            size='large'
            style={{ marginBottom: 16 }}
          >
            {t('验证并登录')}
          </Button>
        </Form>

        <Divider />

        <div style={{ textAlign: 'center' }}>
          <Button
            theme='borderless'
            type='tertiary'
            onClick={() => {
              setUseBackupCode(!useBackupCode);
              setVerificationCode('');
            }}
            style={{ marginRight: 16, color: '#1890ff', padding: 0 }}
          >
            {useBackupCode ? t('使用认证器验证码') : t('使用备用码')}
          </Button>

          {onBack && (
            <Button
              theme='borderless'
              type='tertiary'
              onClick={onBack}
              style={{ color: '#1890ff', padding: 0 }}
            >
              {t('返回登录')}
            </Button>
          )}
        </div>

        <div
          style={{
            marginTop: 24,
            padding: 16,
            background: '#f6f8fa',
            borderRadius: 6,
          }}
        >
          <Text size='small' type='secondary'>
            <strong>{t('提示：')}</strong>
            <br />
            {t('• 验证码每30秒更新一次')}
            <br />
            {t('• 如果无法获取验证码，请使用备用码')}
            <br />
            {t('• 每个备用码只能使用一次')}
          </Text>
        </div>
      </Card>
    </div>
  );
};

export default TwoFAVerification;
