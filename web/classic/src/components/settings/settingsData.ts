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

import { API } from '../../helpers/api-client';
import {
  isBoolean,
  isList,
  isNumber,
  isObject,
  isString,
  optional,
} from '../../services/dto';
import type { Profile } from '../../types/auth';
import type {
  AccessTokenCatalog,
  AccessTokenItem,
  AccessTokenList,
  CheckinData,
  CustomOAuthProvider,
  LegacyAccessToken,
  LoginSessionView,
  OAuthBinding,
  OAuthDiscovery,
  OIDCClient,
  PasskeyStatus,
  PersonalStatus,
  TwoFASetup,
  TwoFAStatus,
  UIDeploymentSettings,
} from '../../types/settings-components';
import type { SidebarConfig } from '../../types/dashboard-hooks';

export function isSettingsRecord(
  value: unknown,
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => typeof item === 'string')
  );
}

export type SettingsResponse<T = unknown> =
  | { success: true; data: T; message?: string }
  | { success: false; data?: unknown; message?: string };

export function readSettingsResponse<T>(
  value: unknown,
  guard: (data: unknown) => data is T,
): SettingsResponse<T>;
export function readSettingsResponse(value: unknown): SettingsResponse;
export function readSettingsResponse(
  value: unknown,
  guard?: (data: unknown) => boolean,
): SettingsResponse {
  if (
    !isSettingsRecord(value) ||
    !isBoolean(value.success) ||
    !optional(value.message, isString)
  )
    throw new TypeError('Invalid settings response');
  if (!value.success)
    return { success: false, message: value.message, data: value.data };
  if (guard && !guard(value.data))
    throw new TypeError('Invalid settings response data');
  return { success: true, message: value.message, data: value.data };
}

export interface SettingsOptionDTO {
  key: string;
  value: string;
}

export function isSettingsOptions(
  value: unknown,
): value is SettingsOptionDTO[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        isSettingsRecord(item) &&
        typeof item.key === 'string' &&
        typeof item.value === 'string',
    )
  );
}

export async function getSettingsOptions(): Promise<
  SettingsResponse<SettingsOptionDTO[]>
> {
  const response = await API.get('/api/option/');
  return readSettingsResponse(response.data, isSettingsOptions);
}

/** Preserve the existing Axios-body-first error fallback without trusting it. */
export function settingsErrorMessage(
  error: unknown,
  fallback: string,
  responseFirst = false,
): string {
  if (isSettingsRecord(error)) {
    const response = error.response;
    if (
      responseFirst &&
      isSettingsRecord(response) &&
      isSettingsRecord(response.data) &&
      typeof response.data.message === 'string' &&
      response.data.message
    ) {
      return response.data.message;
    }
    if (typeof error.message === 'string' && error.message)
      return error.message;
  }
  return fallback;
}

export function isProfileRecord(value: unknown): value is Profile {
  return isObject(value);
}

/** Display configuration is not an authentication bundle or authorization decision. */
export function isPersonalStatus(value: unknown): value is PersonalStatus {
  if (!isObject(value)) return false;
  return (
    [
      'checkin_enabled',
      'turnstile_check',
      'recaptcha_check',
      'wechat_login',
      'github_oauth',
      'discord_oauth',
      'oidc_enabled',
      'linuxdo_oauth',
      'telegram_oauth',
    ].every((key) => optional(value[key], isBoolean)) &&
    [
      'turnstile_site_key',
      'recaptcha_site_key',
      'wechat_qrcode',
      'github_client_id',
      'discord_client_id',
      'oidc_client_id',
      'oidc_authorization_endpoint',
      'linuxdo_client_id',
      'telegram_bot_name',
    ].every((key) => optional(value[key], isString)) &&
    optional(
      value.custom_oauth_providers,
      (
        providers,
      ): providers is NonNullable<PersonalStatus['custom_oauth_providers']> =>
        isList(
          providers,
          (
            provider,
          ): provider is NonNullable<
            PersonalStatus['custom_oauth_providers']
          >[number] =>
            isObject(provider) &&
            isNumber(provider.id) &&
            [
              'name',
              'slug',
              'icon',
              'client_id',
              'authorization_endpoint',
              'scopes',
            ].every((key) => isString(provider[key])),
        ),
    )
  );
}
export function isPasskeyStatus(value: unknown): value is PasskeyStatus {
  return (
    isObject(value) &&
    isBoolean(value.enabled) &&
    (value.last_used_at == null || isString(value.last_used_at)) &&
    optional(value.backup_eligible, isBoolean) &&
    optional(value.backup_state, isBoolean)
  );
}
export function isLoginSession(value: unknown): value is LoginSessionView {
  return (
    isObject(value) &&
    ['sid', 'login_method', 'ip', 'user_agent'].every((key) =>
      isString(value[key]),
    ) &&
    isBoolean(value.current) &&
    ['created_at', 'last_active_at', 'expires_at'].every((key) =>
      isNumber(value[key]),
    )
  );
}
export function isAccessTokenItem(value: unknown): value is AccessTokenItem {
  return (
    isObject(value) &&
    isNumber(value.id) &&
    ['name', 'token_ref', 'token_hint', 'last_used_ip'].every((key) =>
      isString(value[key]),
    ) &&
    isStringList(value.scopes) &&
    ['expires_at', 'last_used_at', 'created_at'].every((key) =>
      isNumber(value[key]),
    )
  );
}
function isLegacyAccessToken(value: unknown): value is LegacyAccessToken {
  return (
    isObject(value) &&
    ['token_ref', 'token_hint', 'last_used_ip'].every((key) =>
      isString(value[key]),
    ) &&
    ['created_at', 'last_used_at', 'retire_at'].every((key) =>
      isNumber(value[key]),
    )
  );
}
export function isAccessTokenList(value: unknown): value is AccessTokenList {
  return (
    isObject(value) &&
    isList(value.items, isAccessTokenItem) &&
    (value.legacy === null || isLegacyAccessToken(value.legacy))
  );
}
export function isAccessTokenCatalog(
  value: unknown,
): value is AccessTokenCatalog {
  return (
    isObject(value) &&
    isNumber(value.max_tokens) &&
    isNumber(value.default_expiry_days) &&
    isList(
      value.groups,
      (group): group is AccessTokenCatalog['groups'][number] =>
        isObject(group) &&
        isString(group.group) &&
        isList(
          group.resources,
          (
            resource,
          ): resource is AccessTokenCatalog['groups'][number]['resources'][number] =>
            isObject(resource) &&
            isString(resource.resource) &&
            isString(resource.label_key) &&
            isList(
              resource.actions,
              (
                action,
              ): action is AccessTokenCatalog['groups'][number]['resources'][number]['actions'][number] =>
                isObject(action) &&
                isString(action.action) &&
                isString(action.label_key) &&
                isString(action.description_key),
            ),
        ),
    )
  );
}
export function isTwoFAStatus(value: unknown): value is TwoFAStatus {
  return (
    isObject(value) &&
    isBoolean(value.enabled) &&
    isBoolean(value.locked) &&
    optional(value.backup_codes_remaining, isNumber) &&
    optional(value.login_methods, isStringList) &&
    optional(value.skip_methods, isStringList)
  );
}
export function isTwoFASetup(value: unknown): value is TwoFASetup {
  return (
    isObject(value) &&
    ['secret', 'qr_code_data', 'flow_token'].every((key) =>
      isString(value[key]),
    ) &&
    isStringList(value.backup_codes) &&
    isNumber(value.expires_at)
  );
}
export function isCheckinData(value: unknown): value is CheckinData {
  return (
    isObject(value) &&
    isBoolean(value.enabled) &&
    optional(
      value.stats,
      (stats): stats is NonNullable<CheckinData['stats']> =>
        isObject(stats) &&
        isBoolean(stats.checked_in_today) &&
        ['total_checkins', 'total_quota', 'checkin_count'].every((key) =>
          isNumber(stats[key]),
        ) &&
        optional(stats.records, (records) =>
          isList(
            records,
            (
              record,
            ): record is { checkin_date: string; quota_awarded: number } =>
              isObject(record) &&
              isString(record.checkin_date) &&
              isNumber(record.quota_awarded),
          ),
        ),
    )
  );
}
export function isOAuthBinding(value: unknown): value is OAuthBinding {
  return (
    isObject(value) &&
    isNumber(value.provider_id) &&
    [
      'provider_name',
      'provider_slug',
      'provider_icon',
      'provider_user_id',
    ].every((key) => isString(value[key]))
  );
}
export function isOIDCClient(value: unknown): value is OIDCClient {
  return (
    isObject(value) &&
    isNumber(value.id) &&
    ['client_id', 'name', 'scopes'].every((key) => isString(value[key])) &&
    isStringList(value.redirect_uris) &&
    isBoolean(value.public) &&
    isBoolean(value.enabled)
  );
}
export function isCustomOAuthProvider(
  value: unknown,
): value is CustomOAuthProvider {
  return (
    isObject(value) &&
    isNumber(value.id) &&
    isNumber(value.auth_style) &&
    isBoolean(value.enabled) &&
    [
      'name',
      'slug',
      'icon',
      'client_id',
      'authorization_endpoint',
      'token_endpoint',
      'user_info_endpoint',
      'scopes',
      'user_id_field',
      'username_field',
      'display_name_field',
      'email_field',
      'well_known',
      'access_policy',
      'access_denied_message',
    ].every((key) => isString(value[key]))
  );
}
export function isOAuthDiscovery(value: unknown): value is OAuthDiscovery {
  return (
    isObject(value) &&
    ['authorization_endpoint', 'token_endpoint', 'userinfo_endpoint'].every(
      (key) => optional(value[key], isString),
    ) &&
    optional(value.scopes_supported, isStringList) &&
    optional(value.claims_supported, isStringList)
  );
}
export function isSidebarConfig(value: unknown): value is SidebarConfig {
  return (
    isObject(value) &&
    Object.values(value).every(
      (section) => isObject(section) && Object.values(section).every(isBoolean),
    )
  );
}
export function isUIDeploymentSettings(
  value: unknown,
): value is UIDeploymentSettings {
  return (
    isObject(value) &&
    (value.default_ui_variant === 'classic' ||
      value.default_ui_variant === 'next') &&
    (value.saved_ui_variant === 'classic' ||
      value.saved_ui_variant === 'next') &&
    isBoolean(value.next_ui_available) &&
    isBoolean(value.use_nginx)
  );
}
