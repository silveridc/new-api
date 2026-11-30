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
import i18next from 'i18next';
import { getServerMessage } from './serverMessage';

export interface PayMethod {
  type?: string;
  name?: string;
  min_topup?: number | string;
}
export interface PaymentInfo {
  enable_alipay_official_topup?: boolean;
  alipay_official_exchange_rate?: number | string;
  payment_compliance_confirmed?: boolean;
  pay_methods?: PayMethod[];
  enable_online_topup?: boolean;
  enable_stripe_topup?: boolean;
  enable_waffo_topup?: boolean;
  enable_waffo_pancake_topup?: boolean;
  min_topup?: number | string;
  stripe_min_topup?: number | string;
  waffo_min_topup?: number | string;
  waffo_pancake_min_topup?: number | string;
}

export function getPaymentErrorMessage(
  response: unknown,
  fallback: string,
): string {
  const responseBody =
    response && typeof response === 'object' && 'response' in response
      ? response.response
      : undefined;
  const body: unknown =
    (responseBody && typeof responseBody === 'object' && 'data' in responseBody
      ? responseBody.data
      : undefined) || response;
  if (
    body &&
    typeof body === 'object' &&
    'message_key' in body &&
    typeof body.message_key === 'string' &&
    body.message_key
  ) {
    return i18next.t(body.message_key, {
      ...('message_params' in body &&
      body.message_params &&
      typeof body.message_params === 'object'
        ? body.message_params
        : {}),
      defaultValue:
        'data' in body && typeof body.data === 'string'
          ? body.data
          : body.message_key,
    });
  }
  return (
    getServerMessage(body) ||
    (body &&
    typeof body === 'object' &&
    'data' in body &&
    typeof body.data === 'string' &&
    body.data
      ? i18next.t(body.data)
      : undefined) ||
    (body &&
    typeof body === 'object' &&
    'message' in body &&
    typeof body.message === 'string' &&
    body.message !== 'error' &&
    body.message !== 'success'
      ? i18next.t(body.message)
      : undefined) ||
    fallback
  );
}

export function isOfficialAlipayReady(
  info: PaymentInfo | null | undefined,
): boolean {
  const rate = Number(info?.alipay_official_exchange_rate);
  return (
    info?.enable_alipay_official_topup === true &&
    info.payment_compliance_confirmed !== false &&
    Number.isFinite(rate) &&
    rate > 0 &&
    Array.isArray(info.pay_methods) &&
    info.pay_methods.some((method) => method.type === 'alipay_official')
  );
}

export function getMinTopupAmount(
  info: PaymentInfo | null | undefined,
): number {
  const minimums = [];
  if (info?.enable_online_topup || isOfficialAlipayReady(info))
    minimums.push(Number(info?.min_topup));
  if (info?.enable_stripe_topup) minimums.push(Number(info.stripe_min_topup));
  if (info?.enable_waffo_topup)
    minimums.push(Number(info.waffo_min_topup ?? 1));
  if (info?.enable_waffo_pancake_topup)
    minimums.push(Number(info.waffo_pancake_min_topup ?? 1));
  const validMinimums = minimums.filter(
    (value) => Number.isFinite(value) && value > 0,
  );
  return validMinimums.length > 0 ? Math.min(...validMinimums) : 1;
}

export function isOfficialAlipayRedirect(
  body: unknown,
): body is { message: 'success'; url: string; data: Record<string, string> } {
  return (
    body !== null &&
    typeof body === 'object' &&
    'message' in body &&
    body.message === 'success' &&
    'url' in body &&
    (body.url === 'https://openapi.alipay.com/gateway.do' ||
      body.url === 'https://openapi-sandbox.dl.alipaydev.com/gateway.do') &&
    'data' in body &&
    !!body.data &&
    typeof body.data === 'object' &&
    !Array.isArray(body.data) &&
    Object.keys(body.data).length > 0 &&
    Object.values(body.data).every((value) => typeof value === 'string')
  );
}

export function getEpayMethods<T extends PayMethod>(payMethods: T[] = []): T[] {
  return payMethods.filter(
    (method) =>
      method?.type &&
      !['stripe', 'creem', 'alipay_official'].includes(method.type),
  );
}

export function getOfficialAlipayCnyAmount(
  usd: number | string | null | undefined,
  rate: number | string | null | undefined,
): string | null {
  const exchangeRate = Number(rate);
  const amount = Number(usd) * exchangeRate;
  if (
    !Number.isFinite(Number(usd)) ||
    Number(usd) <= 0 ||
    !Number.isFinite(exchangeRate) ||
    exchangeRate <= 0 ||
    !Number.isFinite(amount)
  )
    return null;
  const rounded = Math.round(Number((amount * 100).toPrecision(15))) / 100;
  return Number.isFinite(rounded) ? rounded.toFixed(2) : null;
}

// Shared existing Epay POST redirect behavior, also used for official Alipay.
export function submitPaymentForm({
  url,
  params,
}: {
  url: string;
  params?: Record<string, unknown>;
}): void {
  const form = document.createElement('form');
  form.action = url;
  form.method = 'POST';
  const isSafari =
    navigator.userAgent.indexOf('Safari') > -1 &&
    navigator.userAgent.indexOf('Chrome') < 1;
  if (!isSafari) form.target = '_blank';
  Object.entries(params || {}).forEach(([key, value]) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = key;
    input.value = String(value);
    form.appendChild(input);
  });
  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);
}
