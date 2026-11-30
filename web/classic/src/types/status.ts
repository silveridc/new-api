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

export interface StatusApiInfo extends Record<string, unknown> {
  id?: number;
  route: string;
  url: string;
  description: string;
  color: string;
}

export interface StatusAnnouncement extends Record<string, unknown> {
  content: string;
  publishDate: string;
  type?: unknown;
  extra?: unknown;
}

export interface StatusFaq extends Record<string, unknown> {
  question: string;
  answer: string;
}

export interface StatusOAuthProvider extends Record<string, unknown> {
  id: number;
  name: string;
  slug: string;
  icon: string;
  client_id: string;
  authorization_endpoint: string;
  scopes: string;
}

/**
 * Fields read by Classic's Context consumers, not a runtime /api/status validator.
 * Optional fields accommodate the unloaded/partial snapshots already in use.
 * Unrecognized server extensions stay unknown until their consumers narrow them.
 */
export interface Status extends Record<string, unknown> {
  version?: string;
  start_time?: number;
  setup?: boolean;
  demo_site_enabled?: boolean;
  self_use_mode_enabled?: boolean;
  docs_link?: string;
  server_address?: string;
  HeaderNavModules?: string;
  SidebarModulesAdmin?: string;
  default_use_auto_group?: boolean;

  price?: number;
  usd_exchange_rate?: number;
  custom_currency_exchange_rate?: number;
  custom_currency_symbol?: string;
  quota_display_type?: string;
  min_topup?: number;
  enable_online_topup?: boolean;
  enable_stripe_topup?: boolean;
  quota_remind_enabled?: boolean;

  api_info_enabled?: boolean;
  announcements_enabled?: boolean;
  faq_enabled?: boolean;
  uptime_kuma_enabled?: boolean;
  api_info?: StatusApiInfo[];
  announcements?: StatusAnnouncement[];
  faq?: StatusFaq[];

  email_verification?: boolean;
  turnstile_check?: boolean;
  turnstile_site_key?: string;
  recaptcha_check?: boolean;
  recaptcha_site_key?: string;
  user_agreement_enabled?: boolean;
  privacy_policy_enabled?: boolean;
  passkey_login?: boolean;
  github_oauth?: boolean;
  github_client_id?: string;
  discord_oauth?: boolean;
  discord_client_id?: string;
  oidc_enabled?: boolean;
  oidc_client_id?: string;
  oidc_authorization_endpoint?: string;
  linuxdo_oauth?: boolean;
  linuxdo_client_id?: string;
  telegram_oauth?: boolean;
  telegram_bot_name?: string;
  wechat_login?: boolean;
  wechat_qrcode?: string;
  custom_oauth_providers?: StatusOAuthProvider[];
}
