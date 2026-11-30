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

import AvatarSetting from './personal/components/AvatarSetting';
import React, { useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  API,
  copy,
  showError,
  showInfo,
  showSuccess,
  setStatusData,
  prepareCredentialCreationOptions,
  buildRegistrationResult,
  isPasskeySupported,
  setUserData,
  requestVerification,
} from '../../helpers';
import { UserContext } from '../../context/User';
import { Modal } from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';

// 导入子组件
import UserInfoHeader from './personal/components/UserInfoHeader';
import AccountManagement from './personal/cards/AccountManagement';
import NotificationSettings from './personal/cards/NotificationSettings';
import PreferencesSettings from './personal/cards/PreferencesSettings';
import CheckinCalendar from './personal/cards/CheckinCalendar';
import LoginSessionsCard from './personal/cards/LoginSessionsCard';
import AccessTokensCard from './personal/cards/AccessTokensCard';
import EmailBindModal from './personal/modals/EmailBindModal';
import WeChatBindModal from './personal/modals/WeChatBindModal';
import AccountDeleteModal from './personal/modals/AccountDeleteModal';
import ChangePasswordModal from './personal/modals/ChangePasswordModal';
import SecureVerificationModal from '../common/modals/SecureVerificationModal';
import { useSecureVerification } from '../../hooks/common/useSecureVerification';

import type { MouseEvent } from 'react';
import type {
  PersonalInputs,
  PersonalStatus,
  PasskeyStatus,
  NotificationValues,
  NotificationChange,
} from '../../types/settings-components';
import type { RequestVerificationOptions } from '../../helpers/secureApiCall';
import type {
  VerificationMethod,
  VerifiedProof,
} from '../../services/secureVerification';
import {
  isSettingsRecord,
  isPersonalStatus,
  isPasskeyStatus,
  isProfileRecord,
  readSettingsResponse,
  settingsErrorMessage,
} from './settingsData';

const PersonalSetting = () => {
  const [userState, userDispatch] = useContext(UserContext);
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [inputs, setInputs] = useState<PersonalInputs>({
    wechat_verification_code: '',
    email_verification_code: '',
    email: '',
    self_account_deletion_confirmation: '',
    original_password: '',
    set_new_password: '',
    set_new_password_confirmation: '',
  });
  const [status, setStatus] = useState<PersonalStatus>({});
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [showWeChatBindModal, setShowWeChatBindModal] = useState(false);
  const [showEmailBindModal, setShowEmailBindModal] = useState(false);
  const [showAccountDeleteModal, setShowAccountDeleteModal] = useState(false);
  const [turnstileEnabled, setTurnstileEnabled] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [recaptchaEnabled, setRecaptchaEnabled] = useState(false);
  const [recaptchaSiteKey, setRecaptchaSiteKey] = useState('');
  const [recaptchaToken, setRecaptchaToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [disableButton, setDisableButton] = useState(false);
  const [countdown, setCountdown] = useState(30);
  const [systemToken, setSystemToken] = useState('');
  const [passkeyStatus, setPasskeyStatus] = useState<PasskeyStatus>({
    enabled: false,
  });
  const [passkeyRegisterLoading, setPasskeyRegisterLoading] = useState(false);
  const [passkeyDeleteLoading, setPasskeyDeleteLoading] = useState(false);
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [
    passkeyRequiredVerificationMethod,
    setPasskeyRequiredVerificationMethod,
  ] = useState<VerificationMethod | null>(null);
  const [notificationSettings, setNotificationSettings] =
    useState<NotificationValues>({
      warningType: 'email',
      warningThreshold: 100000,
      webhookUrl: '',
      webhookSecret: '',
      notificationEmail: '',
      barkUrl: '',
      gotifyUrl: '',
      gotifyToken: '',
      gotifyPriority: 5,
      upstreamModelUpdateNotifyEnabled: false,
      // 后端是 *bool：undefined 表示「用户从没选过」，保存时要整个键省略，
      // 让服务端继续按角色给默认值（额度预警默认开、渠道通知默认只给 Root）。
      quotaWarningEnabled: undefined,
      channelNotifyEnabled: undefined,
      acceptUnsetModelRatioModel: false,
      recordIpLog: false,
    });

  const {
    isModalVisible: isPasskeyVerificationModalVisible,
    verificationMethods: passkeyVerificationMethods,
    verificationState: passkeyVerificationState,
    startVerification: startPasskeyVerification,
    executeVerification: executePasskeyVerification,
    cancelVerification: cancelPasskeyVerification,
    setVerificationCode: setPasskeyVerificationCode,
    setVerificationPassword: setPasskeyVerificationPassword,
    switchVerificationMethod: switchPasskeyVerificationMethod,
    checkVerificationMethods: checkPasskeyVerificationMethods,
  } = useSecureVerification({
    onSuccess: () => {
      setPasskeyRequiredVerificationMethod(null);
    },
  });

  // Passkey 的注册/删除要求用「另一种」方式验证，这里只保留选中的那一个页签。
  const visiblePasskeyVerificationMethods = passkeyRequiredVerificationMethod
    ? {
        ...passkeyVerificationMethods,
        methods: (passkeyVerificationMethods.methods || []).filter(
          (option) => option.method === passkeyRequiredVerificationMethod,
        ),
      }
    : passkeyVerificationMethods;

  useEffect(() => {
    const saved = localStorage.getItem('status');
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (isPersonalStatus(parsed)) {
        setStatus(parsed);
        if (parsed.turnstile_check) {
          setTurnstileEnabled(true);
          setTurnstileSiteKey(parsed.turnstile_site_key || '');
        } else {
          setTurnstileEnabled(false);
          setTurnstileSiteKey('');
        }
        setRecaptchaEnabled(!!parsed.recaptcha_check);
        setRecaptchaSiteKey(
          parsed.recaptcha_check ? parsed.recaptcha_site_key || '' : '',
        );
      }
    }
    // Always refresh status from server to avoid stale flags (e.g., admin just enabled OAuth)
    void (async () => {
      try {
        const res = await API.get('/api/status');
        const { success, data } = readSettingsResponse(
          res.data,
          isPersonalStatus,
        );
        if (success && data) {
          setStatus(data);
          setStatusData(data);
          if (data.turnstile_check) {
            setTurnstileEnabled(true);
            setTurnstileSiteKey(data.turnstile_site_key || '');
          } else {
            setTurnstileEnabled(false);
            setTurnstileSiteKey('');
          }
          setRecaptchaEnabled(!!data.recaptcha_check);
          setRecaptchaSiteKey(
            data.recaptcha_check ? data.recaptcha_site_key || '' : '',
          );
        }
      } catch {
        // ignore and keep local status
      }
    })();

    void getUserData();

    isPasskeySupported()
      .then(setPasskeySupported)
      .catch(() => setPasskeySupported(false));
  }, []);

  useEffect(() => {
    let countdownInterval: ReturnType<typeof setInterval> | undefined;
    if (disableButton && countdown > 0) {
      countdownInterval = setInterval(() => {
        setCountdown(countdown - 1);
      }, 1000);
    } else if (countdown === 0) {
      setDisableButton(false);
      setCountdown(30);
    }
    return () => clearInterval(countdownInterval); // Clean up on unmount
  }, [disableButton, countdown]);

  useEffect(() => {
    if (userState?.user?.setting) {
      const settings: unknown = JSON.parse(
        typeof userState.user.setting === 'string'
          ? userState.user.setting
          : 'null',
      );
      if (!isSettingsRecord(settings)) return;
      setNotificationSettings({
        warningType:
          (typeof settings.notify_type === 'string' && settings.notify_type) ||
          'email',
        warningThreshold:
          ((typeof settings.quota_warning_threshold === 'number' ||
            typeof settings.quota_warning_threshold === 'string') &&
            settings.quota_warning_threshold) ||
          500000,
        webhookUrl:
          typeof settings.webhook_url === 'string' ? settings.webhook_url : '',
        webhookSecret:
          typeof settings.webhook_secret === 'string'
            ? settings.webhook_secret
            : '',
        notificationEmail:
          typeof settings.notification_email === 'string'
            ? settings.notification_email
            : '',
        barkUrl: typeof settings.bark_url === 'string' ? settings.bark_url : '',
        gotifyUrl:
          typeof settings.gotify_url === 'string' ? settings.gotify_url : '',
        gotifyToken:
          typeof settings.gotify_token === 'string'
            ? settings.gotify_token
            : '',
        gotifyPriority:
          typeof settings.gotify_priority === 'number' ||
          typeof settings.gotify_priority === 'string'
            ? settings.gotify_priority
            : 5,
        upstreamModelUpdateNotifyEnabled:
          settings.upstream_model_update_notify_enabled === true,
        // 有意不做 `|| false`：键不存在时要保持 undefined
        quotaWarningEnabled:
          typeof settings.quota_warning_enabled === 'boolean'
            ? settings.quota_warning_enabled
            : undefined,
        channelNotifyEnabled:
          typeof settings.channel_notify_enabled === 'boolean'
            ? settings.channel_notify_enabled
            : undefined,
        acceptUnsetModelRatioModel:
          settings.accept_unset_model_ratio_model === true,
        recordIpLog: settings.record_ip_log === true,
      });
    }
  }, [userState?.user?.setting]);

  const handleInputChange = (name: keyof PersonalInputs, value: string) => {
    setInputs((inputs) => ({ ...inputs, [name]: value }));
  };

  const generateAccessToken = async () => {
    const res = await API.get('/api/user/token');
    const { success, message, data } = readSettingsResponse(
      res.data,
      (value): value is string => typeof value === 'string',
    );
    if (success) {
      setSystemToken(data);
      await copy(data);
      showSuccess(t('令牌已重置并已复制到剪贴板'));
    } else {
      showError(message);
    }
  };

  const loadPasskeyStatus = async () => {
    try {
      const res = await API.get('/api/user/passkey');
      const { success, data, message } = readSettingsResponse(
        res.data,
        isPasskeyStatus,
      );
      if (success) {
        setPasskeyStatus({
          enabled: data?.enabled || false,
          last_used_at: data?.last_used_at || null,
          backup_eligible: data?.backup_eligible || false,
          backup_state: data?.backup_state || false,
        });
      } else {
        showError(message);
      }
    } catch {
      // 忽略错误，保留默认状态
    }
  };

  const startPasskeyManagementVerification = async (
    apiCall: (proofToken: string, proof: VerifiedProof) => Promise<unknown>,
    options: RequestVerificationOptions = {},
  ) => {
    const methods = await checkPasskeyVerificationMethods(options.scope);
    const requiredMethod = methods.has2FA
      ? '2fa'
      : methods.hasPasskey
        ? 'passkey'
        : null;

    if (!requiredMethod) {
      showError(t('您需要先启用两步验证或 Passkey 才能执行此操作'));
      return;
    }

    if (requiredMethod === 'passkey' && !methods.passkeySupported) {
      showInfo(t('当前设备不支持 Passkey'));
      return;
    }

    setPasskeyRequiredVerificationMethod(requiredMethod);
    await startPasskeyVerification(apiCall, {
      preferredMethod: requiredMethod,
      title: t('安全验证'),
      ...options,
    });
  };

  const startPasskeyRegistration = async () => {
    await startPasskeyVerification(registerPasskey, {
      scope: 'passkey.register',
      title: t('安全验证'),
    });
  };

  const registerPasskey = async (proofToken: string) => {
    setPasskeyRegisterLoading(true);
    try {
      const beginRes = await API.post(
        '/api/user/passkey/register/begin',
        undefined,
        {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        },
      );
      const { success, message, data } = readSettingsResponse(
        beginRes.data,
        isSettingsRecord,
      );
      if (!success) {
        throw new Error(message || t('无法发起 Passkey 注册'));
      }

      const publicKey = prepareCredentialCreationOptions(
        data?.options || data?.publicKey || data,
      );
      const credential = await navigator.credentials.create({ publicKey });
      const payload = buildRegistrationResult(credential);
      if (!payload) {
        throw new Error(t('Passkey 注册失败，请重试'));
      }

      const finishRes = await API.post(
        '/api/user/passkey/register/finish',
        { flow_token: data?.flow_token, credential: payload },
        { acceptAuthRotation: true, singleUseAuthorization: true },
      );
      const finishBody = readSettingsResponse(finishRes.data);
      if (!finishBody.success) {
        throw new Error(finishBody.message || t('Passkey 注册失败，请重试'));
      }

      showSuccess(t('Passkey 注册成功'));
      await loadPasskeyStatus();
      return finishRes.data;
    } catch (error) {
      if (isSettingsRecord(error) && error.name === 'AbortError') {
        showInfo(t('已取消 Passkey 注册'));
        return { cancelled: true };
      }
      throw new Error(
        settingsErrorMessage(error, t('Passkey 注册失败，请重试')),
      );
    } finally {
      setPasskeyRegisterLoading(false);
    }
  };

  const handleRegisterPasskey = async () => {
    if (!passkeySupported || !window.PublicKeyCredential) {
      showInfo(t('当前设备不支持 Passkey'));
      return;
    }
    await startPasskeyRegistration();
  };

  const removePasskey = async (proofToken: string) => {
    setPasskeyDeleteLoading(true);
    try {
      const res = await API.delete('/api/user/passkey', {
        headers: { 'X-Security-Proof': proofToken },
        acceptAuthRotation: true,
        singleUseAuthorization: true,
      });
      const { success, message } = readSettingsResponse(res.data);
      if (!success) {
        throw new Error(message || t('操作失败，请重试'));
      }

      showSuccess(t('Passkey 已解绑'));
      await loadPasskeyStatus();
      return res.data;
    } catch (error) {
      throw new Error(settingsErrorMessage(error, t('操作失败，请重试')));
    } finally {
      setPasskeyDeleteLoading(false);
    }
  };

  const handleRemovePasskey = async () => {
    await startPasskeyManagementVerification(removePasskey, {
      scope: 'passkey.delete',
    });
  };

  const handlePasskeyVerificationCancel = () => {
    setPasskeyRequiredVerificationMethod(null);
    cancelPasskeyVerification();
  };

  const getUserData = async () => {
    const res = await API.get(`/api/user/self`);
    const { success, message, data } = readSettingsResponse(
      res.data,
      isProfileRecord,
    );
    if (success) {
      userDispatch({ type: 'login', payload: data });
      setUserData(data);
      await loadPasskeyStatus();
    } else {
      showError(message);
    }
  };

  const handleSystemTokenClick = async (e: MouseEvent) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement)) return;
    target.select();
    await copy(target.value);
    showSuccess(t('系统令牌已复制到剪切板'));
  };

  const deleteAccount = async () => {
    if (
      inputs.self_account_deletion_confirmation !== userState.user?.username
    ) {
      showError(t('请输入你的账户名以确认删除！'));
      return;
    }

    const proof = await requestVerification({ scope: 'account.delete' });
    const proofToken = proof?.proof_token;
    if (!proofToken) return;
    const res = await API.delete('/api/user/self', {
      headers: { 'X-Security-Proof': proofToken },
      singleUseAuthorization: true,
    });
    const { success, message } = readSettingsResponse(res.data);

    if (success) {
      showSuccess(t('账户已删除！'));
      await API.post('/api/user/auth/logout', undefined, {
        skipAuthRefresh: true,
      });
      userDispatch({ type: 'logout' });
      localStorage.removeItem('user');
      navigate('/login');
    } else {
      showError(message);
    }
  };

  const bindWeChat = async () => {
    if (inputs.wechat_verification_code === '') return;
    const res = await API.post('/api/oauth/wechat/bind', {
      code: inputs.wechat_verification_code,
    });
    const { success, message } = readSettingsResponse(res.data);
    if (success) {
      showSuccess(t('微信账户绑定成功！'));
      setShowWeChatBindModal(false);
    } else {
      showError(message);
    }
  };

  const changePassword = async () => {
    // if (inputs.original_password === '') {
    //   showError(t('请输入原密码！'));
    //   return;
    // }
    if (inputs.set_new_password === '') {
      showError(t('请输入新密码！'));
      return;
    }
    if (inputs.original_password === inputs.set_new_password) {
      showError(t('新密码需要和原密码不一致！'));
      return;
    }
    if (inputs.set_new_password !== inputs.set_new_password_confirmation) {
      showError(t('两次输入的密码不一致！'));
      return;
    }
    const res = await API.put(`/api/user/self`, {
      original_password: inputs.original_password,
      password: inputs.set_new_password,
    });
    const { success, message } = readSettingsResponse(res.data);
    if (success) {
      showSuccess(t('密码修改成功！'));
      setShowWeChatBindModal(false);
    } else {
      showError(message);
    }
    setShowChangePasswordModal(false);
  };

  const sendVerificationCode = async () => {
    if (inputs.email === '') {
      showError(t('请输入邮箱！'));
      return;
    }
    setDisableButton(true);
    if (turnstileEnabled && turnstileToken === '') {
      showInfo(t('请稍后几秒重试，Turnstile 正在检查用户环境！'));
      return;
    }
    if (recaptchaEnabled && recaptchaToken === '') {
      showInfo(t('请稍后几秒重试，reCAPTCHA 正在检查用户环境！'));
      return;
    }
    setLoading(true);
    try {
      const res = await API.get(
        `/api/verification?email=${inputs.email}&turnstile=${turnstileToken}&recaptcha=${recaptchaToken}`,
      );
      const { success, message } = readSettingsResponse(res.data);
      if (success) {
        showSuccess(t('验证码发送成功，请检查邮箱！'));
      } else {
        showError(message);
      }
    } catch {
      // 失败提示由请求拦截器统一展示（含限流响应里的剩余等待时间）
    } finally {
      setLoading(false);
    }
  };

  const bindEmail = async () => {
    if (inputs.email_verification_code === '') {
      showError(t('请输入邮箱验证码！'));
      return;
    }
    setLoading(true);
    const res = await API.post('/api/oauth/email/bind', {
      email: inputs.email,
      code: inputs.email_verification_code,
    });
    const { success, message } = readSettingsResponse(res.data);
    if (success) {
      showSuccess(t('邮箱账户绑定成功！'));
      setShowEmailBindModal(false);
      if (userState.user) userState.user.email = inputs.email;
    } else {
      showError(message);
    }
    setLoading(false);
  };

  const _copyText = async (text: string) => {
    if (await copy(text)) {
      showSuccess(t('已复制：') + text);
    } else {
      // setSearchKeyword(text);
      Modal.error({ title: t('无法复制到剪贴板，请手动复制'), content: text });
    }
  };

  const handleNotificationSettingChange: NotificationChange = (type, value) => {
    setNotificationSettings((prev) => ({ ...prev, [type]: value }));
  };

  const saveNotificationSettings = async () => {
    try {
      // 两个 *bool 开关：用户没动过就整个键不发（后端 `PUT /api/user/setting`
      // 对缺省键是保留原值，见 controller/user.go），发了才覆盖默认。
      const defaultedSwitches = {
        ...(notificationSettings.quotaWarningEnabled !== undefined
          ? { quota_warning_enabled: notificationSettings.quotaWarningEnabled }
          : {}),
        ...(notificationSettings.channelNotifyEnabled !== undefined
          ? {
              channel_notify_enabled: notificationSettings.channelNotifyEnabled,
            }
          : {}),
      };
      const res = await API.put('/api/user/setting', {
        notify_type: notificationSettings.warningType,
        quota_warning_threshold: parseFloat(
          String(notificationSettings.warningThreshold),
        ),
        webhook_url: notificationSettings.webhookUrl,
        webhook_secret: notificationSettings.webhookSecret,
        notification_email: notificationSettings.notificationEmail,
        bark_url: notificationSettings.barkUrl,
        gotify_url: notificationSettings.gotifyUrl,
        gotify_token: notificationSettings.gotifyToken,
        gotify_priority: (() => {
          const parsed = parseInt(String(notificationSettings.gotifyPriority));
          return isNaN(parsed) ? 5 : parsed;
        })(),
        upstream_model_update_notify_enabled:
          notificationSettings.upstreamModelUpdateNotifyEnabled === true,
        accept_unset_model_ratio_model:
          notificationSettings.acceptUnsetModelRatioModel,
        record_ip_log: notificationSettings.recordIpLog,
        ...defaultedSwitches,
      });

      const { success, message } = readSettingsResponse(res.data);
      if (success) {
        showSuccess(t('设置保存成功'));
        await getUserData();
      } else {
        showError(message);
      }
    } catch {
      showError(t('设置保存失败'));
    }
  };

  return (
    <div className='mt-[60px]'>
      <div className='flex justify-center'>
        <div className='w-full max-w-7xl mx-auto px-2'>
          {/* 顶部用户信息区域 */}
          <UserInfoHeader t={t} userState={userState} />
          <AvatarSetting />

          {/* 签到日历 - 仅在启用时显示 */}
          {status?.checkin_enabled && (
            <div className='mt-4 md:mt-6'>
              <CheckinCalendar
                t={t}
                status={status}
                turnstileEnabled={turnstileEnabled}
                turnstileSiteKey={turnstileSiteKey}
                recaptchaEnabled={recaptchaEnabled}
                recaptchaSiteKey={recaptchaSiteKey}
              />
            </div>
          )}

          {/* 账户管理和其他设置 */}
          <div className='grid grid-cols-1 xl:grid-cols-2 items-start gap-4 md:gap-6 mt-4 md:mt-6'>
            {/* 左侧：账户管理、偏好和登录会话 */}
            <div className='flex flex-col gap-4 md:gap-6'>
              <AccountManagement
                t={t}
                userState={userState}
                status={status}
                systemToken={systemToken}
                setShowEmailBindModal={setShowEmailBindModal}
                setShowWeChatBindModal={setShowWeChatBindModal}
                generateAccessToken={generateAccessToken}
                handleSystemTokenClick={(event) => {
                  void handleSystemTokenClick(event);
                }}
                setShowChangePasswordModal={setShowChangePasswordModal}
                setShowAccountDeleteModal={setShowAccountDeleteModal}
                passkeyStatus={passkeyStatus}
                passkeySupported={passkeySupported}
                passkeyRegisterLoading={passkeyRegisterLoading}
                passkeyDeleteLoading={passkeyDeleteLoading}
                onPasskeyRegister={handleRegisterPasskey}
                onPasskeyDelete={handleRemovePasskey}
              />

              {/* 偏好设置（语言等） */}
              <PreferencesSettings t={t} />

              {/* 登录会话管理 */}
              <LoginSessionsCard t={t} />
            </div>

            {/* 右侧：其他设置 */}
            <div className='flex flex-col gap-4 md:gap-6'>
              <NotificationSettings
                t={t}
                notificationSettings={notificationSettings}
                handleNotificationSettingChange={
                  handleNotificationSettingChange
                }
                saveNotificationSettings={saveNotificationSettings}
              />
            </div>
          </div>

          {/* 访问令牌（列较多，整行展示） */}
          <div className='mt-4 md:mt-6'>
            <AccessTokensCard t={t} />
          </div>
        </div>
      </div>

      {/* 模态框组件 */}
      <EmailBindModal
        t={t}
        showEmailBindModal={showEmailBindModal}
        setShowEmailBindModal={setShowEmailBindModal}
        inputs={inputs}
        handleInputChange={handleInputChange}
        sendVerificationCode={sendVerificationCode}
        bindEmail={bindEmail}
        disableButton={disableButton}
        loading={loading}
        countdown={countdown}
        turnstileEnabled={turnstileEnabled}
        turnstileSiteKey={turnstileSiteKey}
        setTurnstileToken={setTurnstileToken}
        recaptchaEnabled={recaptchaEnabled}
        recaptchaSiteKey={recaptchaSiteKey}
        setRecaptchaToken={setRecaptchaToken}
      />

      <WeChatBindModal
        t={t}
        showWeChatBindModal={showWeChatBindModal}
        setShowWeChatBindModal={setShowWeChatBindModal}
        inputs={inputs}
        handleInputChange={handleInputChange}
        bindWeChat={bindWeChat}
        status={status}
      />

      <AccountDeleteModal
        t={t}
        showAccountDeleteModal={showAccountDeleteModal}
        setShowAccountDeleteModal={setShowAccountDeleteModal}
        inputs={inputs}
        handleInputChange={handleInputChange}
        deleteAccount={deleteAccount}
        userState={userState}
        turnstileEnabled={turnstileEnabled}
        turnstileSiteKey={turnstileSiteKey}
        setTurnstileToken={setTurnstileToken}
      />

      <ChangePasswordModal
        t={t}
        showChangePasswordModal={showChangePasswordModal}
        setShowChangePasswordModal={setShowChangePasswordModal}
        inputs={inputs}
        handleInputChange={handleInputChange}
        changePassword={changePassword}
        turnstileEnabled={turnstileEnabled}
        turnstileSiteKey={turnstileSiteKey}
        setTurnstileToken={setTurnstileToken}
      />

      <SecureVerificationModal
        visible={isPasskeyVerificationModalVisible}
        verificationMethods={visiblePasskeyVerificationMethods}
        verificationState={passkeyVerificationState}
        onVerify={executePasskeyVerification}
        onCancel={handlePasskeyVerificationCancel}
        onCodeChange={setPasskeyVerificationCode}
        onPasswordChange={setPasskeyVerificationPassword}
        onMethodSwitch={switchPasskeyVerificationMethod}
        title={passkeyVerificationState.title}
        description={passkeyVerificationState.description}
      />
    </div>
  );
};

export default PersonalSetting;
