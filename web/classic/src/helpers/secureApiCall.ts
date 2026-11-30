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

import type {
  VerificationMethod,
  VerificationOperation,
  VerifiedProof,
} from '../services/secureVerification';

export type SecurityProof = VerifiedProof;
export type { VerifiedProof, VerificationMethod, VerificationOperation };

export interface RequestVerificationOptions extends Partial<VerificationOperation> {
  title?: string;
  description?: string;
  preferredMethod?: VerificationMethod | null;
}
export type RequestVerificationHandler = (
  options: RequestVerificationOptions,
) => Promise<VerifiedProof | null>;

/** Only the legacy verification codes on HTTP 403 trigger this flow. */
export function isVerificationRequiredError(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('response' in error))
    return false;
  const response = error.response;
  if (!response || typeof response !== 'object') return false;
  if (!('status' in response) || !('data' in response)) return false;
  const data = response.data;
  if (
    response.status !== 403 ||
    !data ||
    typeof data !== 'object' ||
    !('code' in data)
  )
    return false;
  const verificationCodes = [
    'VERIFICATION_REQUIRED',
    'VERIFICATION_EXPIRED',
    'VERIFICATION_INVALID',
  ];
  return typeof data.code === 'string' && verificationCodes.includes(data.code);
}

export function extractVerificationInfo(error: unknown): {
  code: unknown;
  message: unknown;
  required: true;
} {
  const response =
    error && typeof error === 'object' && 'response' in error
      ? error.response
      : undefined;
  const data =
    response && typeof response === 'object' && 'data' in response
      ? response.data
      : undefined;
  return {
    code:
      data && typeof data === 'object' && 'code' in data
        ? data.code
        : undefined,
    message:
      (data && typeof data === 'object' && 'message' in data
        ? data.message
        : undefined) || '需要安全验证',
    required: true,
  };
}

let requestVerificationHandler: RequestVerificationHandler | null = null;

/** The root provider collects credentials; no proof-bearing request is replayed here. */
export function requestVerification(
  options: RequestVerificationOptions = {},
): Promise<VerifiedProof | null> {
  if (typeof requestVerificationHandler !== 'function')
    return Promise.resolve(null);
  return requestVerificationHandler(options);
}

export function registerRequestVerificationHandler(
  handler: RequestVerificationHandler,
): void {
  requestVerificationHandler = handler;
}

export function unregisterRequestVerificationHandler(
  handler?: RequestVerificationHandler,
): void {
  if (requestVerificationHandler === handler) requestVerificationHandler = null;
}
