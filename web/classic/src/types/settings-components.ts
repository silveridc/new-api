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

import type { TFunction } from 'i18next';
import type { PermissionResourceDef } from '../lib/admin-permissions';
import type { Status } from './status';

export interface TranslatedSettingsProps {
  t: TFunction;
}
export interface PersonalInputs {
  wechat_verification_code: string;
  email_verification_code: string;
  email: string;
  self_account_deletion_confirmation: string;
  original_password: string;
  set_new_password: string;
  set_new_password_confirmation: string;
}
export interface PersonalInputProps extends TranslatedSettingsProps {
  inputs: PersonalInputs;
  handleInputChange: (name: keyof PersonalInputs, value: string) => void;
}
export interface SettingsCaptchaProps {
  turnstileEnabled: boolean;
  turnstileSiteKey: string;
  setTurnstileToken: (token: string) => void;
}
export interface PersonalStatus
  extends
    Pick<
      Status,
      | 'turnstile_check'
      | 'turnstile_site_key'
      | 'recaptcha_check'
      | 'recaptcha_site_key'
      | 'wechat_login'
      | 'wechat_qrcode'
      | 'github_oauth'
      | 'github_client_id'
      | 'discord_oauth'
      | 'discord_client_id'
      | 'oidc_enabled'
      | 'oidc_client_id'
      | 'oidc_authorization_endpoint'
      | 'linuxdo_oauth'
      | 'linuxdo_client_id'
      | 'telegram_oauth'
      | 'telegram_bot_name'
      | 'custom_oauth_providers'
    >,
    Record<string, unknown> {
  checkin_enabled?: boolean;
}
export interface PasskeyStatus {
  enabled: boolean;
  last_used_at?: string | null;
  backup_eligible?: boolean;
  backup_state?: boolean;
}
export interface NotificationValues {
  warningType: string;
  warningThreshold: number | string;
  webhookUrl: string;
  webhookSecret: string;
  notificationEmail: string;
  barkUrl: string;
  gotifyUrl: string;
  gotifyToken: string;
  gotifyPriority: number | string;
  upstreamModelUpdateNotifyEnabled: boolean;
  quotaWarningEnabled: boolean | undefined;
  channelNotifyEnabled: boolean | undefined;
  acceptUnsetModelRatioModel: boolean;
  recordIpLog: boolean;
}
export type NotificationChange = <Key extends keyof NotificationValues>(
  key: Key,
  value: NotificationValues[Key],
) => void;
export interface LoginSessionView {
  sid: string;
  current: boolean;
  login_method: string;
  ip: string;
  user_agent: string;
  created_at: number;
  last_active_at: number;
  expires_at: number;
}
export interface AccessTokenItem {
  id: number;
  name: string;
  token_ref: string;
  token_hint: string;
  scopes: string[];
  expires_at: number;
  last_used_at: number;
  last_used_ip: string;
  created_at: number;
}
export interface LegacyAccessToken {
  token_hint: string;
  token_ref: string;
  created_at: number;
  last_used_at: number;
  last_used_ip: string;
  retire_at: number;
}
export interface AccessTokenCatalog {
  groups: {
    group: string;
    resources: PermissionResourceDef[];
  }[];
  max_tokens: number;
  default_expiry_days: number;
}
export interface AccessTokenList {
  items: AccessTokenItem[];
  legacy: LegacyAccessToken | null;
}
export interface AccessTokenForm {
  name: string;
  scopes: string[];
  expiryDays?: number;
}
export type AccessTokenDialogMode = 'create' | 'edit';
export interface TwoFAStatus {
  enabled: boolean;
  locked: boolean;
  backup_codes_remaining?: number;
  login_methods?: string[];
  skip_methods?: string[];
}
export interface TwoFASetup {
  secret: string;
  qr_code_data: string;
  backup_codes: string[];
  flow_token: string;
  expires_at: number;
}
export interface CheckinData {
  enabled: boolean;
  stats?: {
    checked_in_today: boolean;
    total_checkins: number;
    total_quota: number;
    checkin_count: number;
    records?: { checkin_date: string; quota_awarded: number }[];
  };
}
export interface OAuthBinding {
  provider_id: number;
  provider_name: string;
  provider_slug: string;
  provider_icon: string;
  provider_user_id: string;
}
export interface OIDCClient {
  id: number;
  client_id: string;
  name: string;
  redirect_uris: string[];
  scopes: string;
  public: boolean;
  enabled: boolean;
}
export interface CustomOAuthProvider {
  id: number;
  name: string;
  slug: string;
  icon: string;
  enabled: boolean;
  client_id: string;
  authorization_endpoint: string;
  token_endpoint: string;
  user_info_endpoint: string;
  scopes: string;
  user_id_field: string;
  username_field: string;
  display_name_field: string;
  email_field: string;
  well_known: string;
  auth_style: number;
  access_policy: string;
  access_denied_message: string;
}
export type CustomOAuthForm = Partial<CustomOAuthProvider> & {
  client_secret?: string;
  preset?: string;
  base_url?: string;
};
export interface OAuthDiscovery {
  authorization_endpoint?: string;
  token_endpoint?: string;
  userinfo_endpoint?: string;
  scopes_supported?: string[];
  claims_supported?: string[];
}
export type UIVariant = 'classic' | 'next';
export interface UIDeploymentSettings {
  default_ui_variant: UIVariant;
  saved_ui_variant: UIVariant;
  next_ui_available: boolean;
  use_nginx: boolean;
}
