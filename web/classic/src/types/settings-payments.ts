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

export interface CreemProduct {
  name: string;
  productId: string;
  price: number | string;
  quota: number | string;
  currency: string;
}
export interface WaffoPayMethod {
  name: string;
  icon: string;
  payMethodType: string;
  payMethodName: string;
}
export interface AlipaySettingsFormValues {
  enabled: boolean;
  sandbox: boolean;
  product: string;
  app_id: string;
  seller_id: string;
  alipay_public_key: string;
  exchange_rate: string;
  merchant_private_key: string;
  clear_merchant_private_key: boolean;
}
export interface AlipayPublicSettings extends Omit<
  AlipaySettingsFormValues,
  'merchant_private_key' | 'clear_merchant_private_key'
> {
  merchant_private_key_configured: boolean;
}
export interface AlipaySettingsUpdate extends Omit<
  AlipaySettingsFormValues,
  'merchant_private_key' | 'clear_merchant_private_key'
> {
  merchant_private_key_configured: boolean;
  merchant_private_key?: string;
  clear_merchant_private_key?: boolean;
}
export interface AlipayReconciliation {
  checked: number;
  completed: number;
  closed: number;
  pending: number;
  failed: number;
}
