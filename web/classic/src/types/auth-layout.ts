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

import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type { NavigateFunction } from 'react-router-dom';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type { UserState } from '../context/User/reducer';
import type { Status, StatusOAuthProvider } from './status';

export type GitHubButtonState = 'idle' | 'redirecting' | 'timeout';

export interface LoginInputs {
  username: string;
  password: string;
  wechat_verification_code: string;
}

export interface RegisterInputs extends LoginInputs {
  password2: string;
  email: string;
  verification_code: string;
  aff_code?: string | null;
}

export type LoginVerificationChallenge = { flow_token: string };

export interface MainNavLink {
  text: string;
  itemKey: string;
  to?: string;
  isExternal?: boolean;
  externalLink?: string;
}

export interface NavigationProps {
  mainNavLinks: MainNavLink[];
  isMobile: boolean;
  isLoading: boolean;
  userState: UserState;
  pricingRequireAuth: boolean;
  rankingsRequireAuth: boolean;
}

export interface UserAreaProps {
  userState: UserState;
  isLoading: boolean;
  isMobile: boolean;
  isSelfUseMode: boolean;
  logout: () => void | Promise<void>;
  navigate: NavigateFunction;
  t: TFunction;
}

export type ThemeMode = 'light' | 'dark' | 'auto';
export interface ThemeToggleProps {
  theme: string | null;
  onThemeToggle: (theme: ThemeMode) => void;
  t: TFunction;
}

export interface LanguageSelectorProps {
  currentLang: string;
  onLanguageChange: (language: string) => void | Promise<void>;
  t: TFunction;
}

export interface NotificationButtonProps {
  unreadCount: number;
  onNoticeOpen: () => void;
  t: TFunction;
}

export interface ActionButtonsProps
  extends
    UserAreaProps,
    ThemeToggleProps,
    LanguageSelectorProps,
    NotificationButtonProps {
  isNewYear: boolean;
}

export type UsageMode = 'external' | 'self' | 'demo';
export interface SetupFormData {
  username: string;
  password: string;
  confirmPassword: string;
  usageMode: UsageMode;
}

export interface SetupStatus {
  status: boolean;
  root_init: boolean;
  database_type: string;
}

export interface SetupStepProps {
  renderNavigationButtons?: () => ReactNode;
  t: TFunction;
}

export interface SetupStatusStepProps extends SetupStepProps {
  setupStatus: SetupStatus;
}

export interface AdminStepProps extends SetupStatusStepProps {
  formData: SetupFormData;
  setFormData: Dispatch<SetStateAction<SetupFormData>>;
  formRef: RefObject<FormApi<SetupFormData> | null>;
}

export interface StepNavigationProps {
  currentStep: number;
  steps: { title: string; description: string }[];
  prev: () => void;
  next: () => void;
  onSubmit: () => void;
  loading: boolean;
  t: TFunction;
}

/** UI/API objects remain unknown until their individual fields are checked. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

export function readApiBody(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function responseErrorMessage(error: unknown): string {
  const response =
    isRecord(error) && isRecord(error.response) ? error.response : undefined;
  const body = response && isRecord(response.data) ? response.data : undefined;
  if (typeof body?.message === 'string' && body.message) return body.message;
  if (isRecord(error) && typeof error.message === 'string')
    return error.message;
  return '';
}

export function isLoginVerificationChallenge(
  value: unknown,
): value is LoginVerificationChallenge {
  return (
    isRecord(value) &&
    Boolean(value.require_verification) &&
    typeof value.flow_token === 'string' &&
    value.flow_token.length > 0
  );
}

export function isStatusOAuthProvider(
  value: unknown,
): value is StatusOAuthProvider {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    [
      'name',
      'slug',
      'icon',
      'client_id',
      'authorization_endpoint',
      'scopes',
    ].every((key) => typeof value[key] === 'string')
  );
}

/** Only the auth page's public status snapshot is read from legacy storage. */
export function readStoredAuthStatus(): Status {
  const saved = localStorage.getItem('status');
  if (!saved) return {};
  try {
    const value: unknown = JSON.parse(saved);
    if (!isRecord(value)) return {};
    const status: Status = {};
    const booleanKeys = [
      'email_verification',
      'turnstile_check',
      'recaptcha_check',
      'user_agreement_enabled',
      'privacy_policy_enabled',
      'passkey_login',
      'github_oauth',
      'discord_oauth',
      'oidc_enabled',
      'linuxdo_oauth',
      'telegram_oauth',
      'wechat_login',
      'self_use_mode_enabled',
    ] as const;
    for (const key of booleanKeys) {
      if (typeof value[key] === 'boolean') status[key] = value[key];
    }
    const stringKeys = [
      'turnstile_site_key',
      'recaptcha_site_key',
      'github_client_id',
      'discord_client_id',
      'oidc_client_id',
      'oidc_authorization_endpoint',
      'linuxdo_client_id',
      'telegram_bot_name',
      'wechat_qrcode',
    ] as const;
    for (const key of stringKeys) {
      if (typeof value[key] === 'string') status[key] = value[key];
    }
    if (Array.isArray(value.custom_oauth_providers)) {
      status.custom_oauth_providers = value.custom_oauth_providers.filter(
        isStatusOAuthProvider,
      );
    }
    return status;
  } catch {
    return {};
  }
}
