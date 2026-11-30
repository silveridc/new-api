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

import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';

export interface UserActionModalProps {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  user: Pick<UserDTO, 'id' | 'username'> | null;
  t: TFunction;
}
import type {
  AdminPermissionMatrix,
  PermissionCatalog,
} from '../lib/admin-permissions';
import type { PayMethod, PaymentInfo } from '../helpers/payment';
import { isDomainRecord, isStringArray } from './models-tokens';

export type StandardUserRole = 1 | 10;
export type UserManageAction =
  'enable' | 'disable' | 'promote' | 'demote' | 'delete';
export interface UserDTO {
  id: number;
  username: string;
  role: number;
  status: number;
  quota: number;
  used_quota?: number;
  request_count?: number;
  display_name?: string;
  email?: string;
  github_id?: string;
  github_login?: string;
  discord_id?: string;
  oidc_id?: string;
  wechat_id?: string;
  telegram_id?: string;
  linux_do_id?: string;
  group?: string;
  remark?: string;
  aff_code?: string;
  aff_count?: number;
  aff_quota?: number;
  aff_history_quota?: number;
  inviter_id?: number;
  created_at?: number;
  last_login_at?: number;
  DeletedAt?: string | null;
  admin_permissions?: AdminPermissionMatrix | null;
}
export interface UserRow extends Omit<UserDTO, 'DeletedAt'> {
  key: number;
  DeletedAt?: string | Date | null;
}
export type EditingUser = Partial<UserRow>;
export interface UsersFilterValues {
  searchKeyword: string;
  searchGroup: string;
}
export interface GroupOption {
  label: string;
  value: string;
}
export interface CreateUserFormValues {
  username: string;
  display_name?: string;
  password?: string;
  remark?: string;
  role?: number | string;
}
export interface EditUserFormValues {
  id?: number;
  username?: string;
  display_name?: string;
  password?: string;
  github_id?: string;
  oidc_id?: string;
  discord_id?: string;
  wechat_id?: string;
  telegram_id?: string;
  linux_do_id?: string;
  email?: string;
  quota?: number;
  quota_amount?: number;
  group?: string;
  remark?: string;
  admin_permissions?: AdminPermissionMatrix | null;
}
export type UpdateUserDTO = Omit<EditUserFormValues, 'quota' | 'quota_amount'>;
export type BindingField =
  | 'email'
  | 'github_id'
  | 'discord_id'
  | 'oidc_id'
  | 'wechat_id'
  | 'telegram_id'
  | 'linux_do_id';
export interface OAuthBindingDTO {
  provider_id: number;
  provider_name: string;
  provider_icon: string;
  provider_user_id: string;
}
export interface BindingItem {
  key: string;
  name: string;
  enabled: boolean;
  value: string;
  displayValue?: string;
  icon: ReactNode;
}
export interface BuiltInBindingItem extends BindingItem {
  type: 'builtin';
  field: BindingField;
}
export interface CustomBindingItem extends BindingItem {
  type: 'custom';
  providerId: number;
}

/** Plan money is USD; total_amount is raw quota, not the form's display amount. */
export interface SubscriptionPlanDTO {
  id: number;
  title: string;
  subtitle?: string;
  price_amount: number;
  currency?: string;
  duration_unit?: string;
  duration_value?: number;
  custom_seconds?: number;
  quota_reset_period?: string;
  quota_reset_custom_seconds?: number;
  enabled?: boolean;
  sort_order?: number;
  max_purchase_per_user?: number;
  total_amount?: number;
  upgrade_group?: string;
  downgrade_group?: string;
  stripe_price_id?: string;
  creem_product_id?: string;
  waffo_pancake_product_id?: string;
  allow_balance_pay?: boolean | null;
  allow_wallet_overflow?: boolean | null;
  created_at?: number;
  updated_at?: number;
}
export interface SubscriptionPlanRow {
  plan: SubscriptionPlanDTO;
}
export interface SubscriptionFormValues {
  title: string;
  subtitle: string;
  price_amount: number;
  currency: string;
  duration_unit: string;
  duration_value: number;
  custom_seconds: number;
  quota_reset_period: string;
  quota_reset_custom_seconds: number;
  enabled: boolean;
  sort_order: number;
  max_purchase_per_user: number;
  total_amount: number;
  upgrade_group: string;
  stripe_price_id: string;
  creem_product_id: string;
}
export interface UserSubscriptionDTO {
  id: number;
  plan_id: number;
  user_id?: number;
  amount_total: number;
  amount_used: number;
  start_time: number;
  end_time: number;
  status: string;
  source?: string;
  last_reset_time?: number;
  next_reset_time: number;
  upgrade_group?: string;
  prev_user_group?: string;
  downgrade_group?: string;
  allow_wallet_overflow?: boolean;
}
export interface UserSubscriptionRow {
  subscription: UserSubscriptionDTO;
}
export type BillingPreference =
  'subscription_first' | 'wallet_first' | 'subscription_only' | 'wallet_only';

export interface RedemptionDTO {
  id: number;
  key: string;
  name: string;
  status: number;
  quota: number;
  created_time: number;
  redeemed_time: number;
  expired_time: number;
  user_id?: number;
  used_user_id?: number;
  count?: number;
  DeletedAt?: string | null;
}
export type RedemptionRow = RedemptionDTO;
export type EditingRedemption = Partial<RedemptionDTO>;
export type RedemptionAction = 'enable' | 'disable' | 'delete';
export interface RedemptionsFilterValues {
  searchKeyword: string;
}
export interface RedemptionFormValues {
  id?: number;
  name: string;
  quota: number;
  amount: number;
  count: number;
  expired_time: Date | string | number | null;
}
export interface TopupDTO {
  id: number;
  user_id?: number;
  amount: number;
  money: number;
  trade_no: string;
  payment_method: string;
  status: string;
  create_time: number;
}
export interface WalletPayMethod extends PayMethod {
  type: string;
  name: string;
  color?: string;
  icon?: string;
}
export interface WaffoPayMethod {
  name: string;
  icon?: string;
  color?: string;
  payMethodType: string;
  payMethodName: string;
}
export interface CreemProduct {
  productId: string;
  name: string;
  price: number;
  currency?: string;
  quota: number;
}
export interface PresetAmount {
  value: number;
  discount?: number;
}
export interface TopupSettings extends PaymentInfo {
  amount_options: number[];
  discount: Record<string, number>;
  enable_redemption?: boolean;
  payment_compliance_terms_version?: string;
  enable_creem_topup?: boolean;
  pay_methods?: WalletPayMethod[];
  waffo_pay_methods?: WaffoPayMethod[];
  creem_products?: string;
  topup_link?: string;
}
export interface ConfirmedQuote {
  topUpCount: number;
  payment: string;
  selectionId: number;
}

/** Display-only projection. This does not validate authentication or permissions. */
export interface WalletUser {
  quota?: number;
  used_quota?: number;
  request_count?: number;
  aff_quota?: number;
  aff_history_quota?: number;
  aff_count?: number;
}
export interface WalletState {
  user?: WalletUser;
}
export function readWalletUser(value: unknown): WalletUser | undefined {
  if (!isDomainRecord(value)) return undefined;
  const user: WalletUser = {};
  for (const field of [
    'quota',
    'used_quota',
    'request_count',
    'aff_quota',
    'aff_history_quota',
    'aff_count',
  ] as const) {
    if (typeof value[field] === 'number') user[field] = value[field];
  }
  return user;
}
export interface PaymentCapabilities {
  enableOnlineTopUp?: boolean;
  enableStripeTopUp?: boolean;
  enableOfficialAlipay?: boolean;
  officialAlipayExchangeRate?: number | string;
  enableCreemTopUp?: boolean;
}
export interface SubscriptionPlansCardProps extends PaymentCapabilities {
  t: TFunction;
  loading?: boolean;
  plans?: SubscriptionPlanRow[];
  payMethods?: WalletPayMethod[];
  billingPreference: BillingPreference;
  onChangeBillingPreference: (
    preference: BillingPreference,
  ) => void | Promise<void>;
  activeSubscriptions?: UserSubscriptionRow[];
  allSubscriptions?: UserSubscriptionRow[];
  reloadSubscriptionSelf?: () => void | Promise<void>;
  withCard?: boolean;
}
export function readPaymentResponse(value: unknown): {
  success: boolean;
  message: string;
  data: unknown;
  url?: string;
} {
  if (!isDomainRecord(value)) throw new Error('Invalid payment response');
  return {
    success: value.success === true,
    message: typeof value.message === 'string' ? value.message : '',
    data: value.data,
    url: typeof value.url === 'string' ? value.url : undefined,
  };
}
export function readCheckoutLink(
  value: unknown,
  field: 'pay_link' | 'checkout_url' | 'payment_url',
): string | undefined {
  return isDomainRecord(value) && typeof value[field] === 'string'
    ? value[field]
    : undefined;
}

export function isUserDTO(value: unknown): value is UserDTO {
  if (
    !isDomainRecord(value) ||
    typeof value.id !== 'number' ||
    typeof value.username !== 'string' ||
    typeof value.role !== 'number' ||
    typeof value.status !== 'number' ||
    typeof value.quota !== 'number'
  )
    return false;
  for (const key of [
    'display_name',
    'email',
    'github_id',
    'github_login',
    'discord_id',
    'oidc_id',
    'wechat_id',
    'telegram_id',
    'linux_do_id',
    'group',
    'remark',
    'aff_code',
  ]) {
    if (value[key] !== undefined && typeof value[key] !== 'string')
      return false;
  }
  for (const key of [
    'used_quota',
    'request_count',
    'aff_count',
    'aff_quota',
    'aff_history_quota',
    'inviter_id',
    'created_at',
    'last_login_at',
  ]) {
    if (value[key] !== undefined && typeof value[key] !== 'number')
      return false;
  }
  return (
    (value.DeletedAt === undefined ||
      value.DeletedAt === null ||
      typeof value.DeletedAt === 'string') &&
    (value.admin_permissions == null ||
      isPermissionMatrix(value.admin_permissions))
  );
}
export function isPermissionMatrix(
  value: unknown,
): value is AdminPermissionMatrix {
  return (
    isDomainRecord(value) &&
    Object.values(value).every(
      (actions) =>
        isDomainRecord(actions) &&
        Object.values(actions).every((granted) => typeof granted === 'boolean'),
    )
  );
}
export function isPermissionCatalog(
  value: unknown,
): value is PermissionCatalog {
  return (
    isDomainRecord(value) &&
    Array.isArray(value.resources) &&
    value.resources.every(
      (resource: unknown) =>
        isDomainRecord(resource) &&
        typeof resource.resource === 'string' &&
        typeof resource.label_key === 'string' &&
        Array.isArray(resource.actions) &&
        resource.actions.every(
          (action: unknown) =>
            isDomainRecord(action) &&
            typeof action.action === 'string' &&
            typeof action.label_key === 'string' &&
            typeof action.description_key === 'string',
        ),
    ) &&
    Array.isArray(value.roles) &&
    value.roles.every(
      (role: unknown) =>
        isDomainRecord(role) &&
        typeof role.key === 'string' &&
        typeof role.name === 'string' &&
        typeof role.built_in === 'boolean' &&
        typeof role.superuser === 'boolean' &&
        isPermissionMatrix(role.grants),
    )
  );
}
export function isOAuthBinding(value: unknown): value is OAuthBindingDTO {
  return (
    isDomainRecord(value) &&
    typeof value.provider_id === 'number' &&
    typeof value.provider_name === 'string' &&
    typeof value.provider_icon === 'string' &&
    typeof value.provider_user_id === 'string'
  );
}
export function isSubscriptionPlan(
  value: unknown,
): value is SubscriptionPlanDTO {
  if (
    !isDomainRecord(value) ||
    typeof value.id !== 'number' ||
    typeof value.title !== 'string' ||
    typeof value.price_amount !== 'number'
  )
    return false;
  for (const key of [
    'subtitle',
    'currency',
    'duration_unit',
    'quota_reset_period',
    'upgrade_group',
    'downgrade_group',
    'stripe_price_id',
    'creem_product_id',
    'waffo_pancake_product_id',
  ]) {
    if (value[key] !== undefined && typeof value[key] !== 'string')
      return false;
  }
  for (const key of [
    'duration_value',
    'custom_seconds',
    'quota_reset_custom_seconds',
    'sort_order',
    'max_purchase_per_user',
    'total_amount',
    'created_at',
    'updated_at',
  ]) {
    if (value[key] !== undefined && typeof value[key] !== 'number')
      return false;
  }
  return (
    (value.enabled === undefined || typeof value.enabled === 'boolean') &&
    ['allow_balance_pay', 'allow_wallet_overflow'].every(
      (key) => value[key] == null || typeof value[key] === 'boolean',
    )
  );
}
export function isSubscriptionPlanRow(
  value: unknown,
): value is SubscriptionPlanRow {
  return isDomainRecord(value) && isSubscriptionPlan(value.plan);
}
export function isUserSubscription(
  value: unknown,
): value is UserSubscriptionDTO {
  if (!isDomainRecord(value) || typeof value.status !== 'string') return false;
  for (const key of [
    'id',
    'plan_id',
    'amount_total',
    'amount_used',
    'start_time',
    'end_time',
    'next_reset_time',
  ]) {
    if (typeof value[key] !== 'number') return false;
  }
  return (
    ['source', 'upgrade_group', 'prev_user_group', 'downgrade_group'].every(
      (key) => value[key] === undefined || typeof value[key] === 'string',
    ) &&
    ['user_id', 'last_reset_time'].every(
      (key) => value[key] === undefined || typeof value[key] === 'number',
    ) &&
    (value.allow_wallet_overflow === undefined ||
      typeof value.allow_wallet_overflow === 'boolean')
  );
}
export function isUserSubscriptionRow(
  value: unknown,
): value is UserSubscriptionRow {
  return isDomainRecord(value) && isUserSubscription(value.subscription);
}
export function isBillingPreference(
  value: unknown,
): value is BillingPreference {
  return (
    value === 'subscription_first' ||
    value === 'wallet_first' ||
    value === 'subscription_only' ||
    value === 'wallet_only'
  );
}
export function isRedemptionDTO(value: unknown): value is RedemptionDTO {
  if (
    !isDomainRecord(value) ||
    !['key', 'name'].every((key) => typeof value[key] === 'string') ||
    ![
      'id',
      'status',
      'quota',
      'created_time',
      'redeemed_time',
      'expired_time',
    ].every((key) => typeof value[key] === 'number')
  )
    return false;
  return (
    ['user_id', 'used_user_id', 'count'].every(
      (key) => value[key] === undefined || typeof value[key] === 'number',
    ) &&
    (value.DeletedAt == null || typeof value.DeletedAt === 'string')
  );
}
export function isTopupDTO(value: unknown): value is TopupDTO {
  return (
    isDomainRecord(value) &&
    ['id', 'amount', 'money', 'create_time'].every(
      (key) => typeof value[key] === 'number',
    ) &&
    ['trade_no', 'payment_method', 'status'].every(
      (key) => typeof value[key] === 'string',
    ) &&
    (value.user_id === undefined || typeof value.user_id === 'number')
  );
}
export function isWalletPayMethod(value: unknown): value is WalletPayMethod {
  return (
    isDomainRecord(value) &&
    typeof value.name === 'string' &&
    typeof value.type === 'string' &&
    ['color', 'icon'].every(
      (key) => value[key] === undefined || typeof value[key] === 'string',
    ) &&
    (value.min_topup === undefined ||
      typeof value.min_topup === 'number' ||
      typeof value.min_topup === 'string')
  );
}
export function isCreemProduct(value: unknown): value is CreemProduct {
  return (
    isDomainRecord(value) &&
    ['productId', 'name'].every((key) => typeof value[key] === 'string') &&
    (value.currency === undefined || typeof value.currency === 'string') &&
    ['price', 'quota'].every((key) => typeof value[key] === 'number')
  );
}
export function readDomainList<T>(
  value: unknown,
  guard: (item: unknown) => item is T,
): T[] {
  if (value == null) return [];
  if (!Array.isArray(value) || !value.every(guard))
    throw new Error('Invalid API list');
  return value;
}
export function readDomainPage<T>(
  value: unknown,
  guard: (item: unknown) => item is T,
): { items: T[]; page: number; total: number } {
  if (!isDomainRecord(value)) throw new Error('Invalid API page');
  return {
    items: readDomainList(value.items, guard),
    page: typeof value.page === 'number' ? value.page : 1,
    total: typeof value.total === 'number' ? value.total : 0,
  };
}
export function readTopupSettings(value: unknown): TopupSettings {
  if (!isDomainRecord(value)) throw new Error('Invalid topup settings');
  const data: TopupSettings = {
    amount_options: readDomainList(
      value.amount_options,
      (item): item is number => typeof item === 'number',
    ),
    discount: {},
  };
  if (isDomainRecord(value.discount)) {
    for (const [amount, discount] of Object.entries(value.discount)) {
      if (typeof discount === 'number') data.discount[amount] = discount;
    }
  }
  for (const key of [
    'enable_alipay_official_topup',
    'payment_compliance_confirmed',
    'enable_online_topup',
    'enable_stripe_topup',
    'enable_waffo_topup',
    'enable_waffo_pancake_topup',
    'enable_creem_topup',
    'enable_redemption',
  ] as const) {
    if (typeof value[key] === 'boolean') data[key] = value[key];
  }
  for (const key of [
    'alipay_official_exchange_rate',
    'min_topup',
    'stripe_min_topup',
    'waffo_min_topup',
    'waffo_pancake_min_topup',
  ] as const) {
    if (typeof value[key] === 'number' || typeof value[key] === 'string')
      data[key] = value[key];
  }
  for (const key of [
    'creem_products',
    'topup_link',
    'payment_compliance_terms_version',
  ] as const) {
    if (typeof value[key] === 'string') data[key] = value[key];
  }
  const methods: unknown =
    typeof value.pay_methods === 'string'
      ? JSON.parse(value.pay_methods)
      : value.pay_methods;
  data.pay_methods = readDomainList(methods, isWalletPayMethod);
  data.waffo_pay_methods = readDomainList(
    value.waffo_pay_methods,
    (method): method is WaffoPayMethod =>
      isDomainRecord(method) &&
      typeof method.name === 'string' &&
      typeof method.payMethodType === 'string' &&
      typeof method.payMethodName === 'string' &&
      (method.icon === undefined || typeof method.icon === 'string') &&
      (method.color === undefined || typeof method.color === 'string'),
  );
  return data;
}
export function readStringList(value: unknown): string[] {
  if (value == null) return [];
  if (!isStringArray(value)) throw new Error('Invalid string list');
  return value;
}
