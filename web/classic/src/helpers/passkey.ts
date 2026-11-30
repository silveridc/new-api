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

export function base64UrlToBuffer(
  base64url: string | null | undefined,
): ArrayBuffer {
  if (!base64url) return new ArrayBuffer(0);
  const padding = '='.repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const uintArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1)
    uintArray[i] = rawData.charCodeAt(i);
  return buffer;
}

export function bufferToBase64Url(
  buffer: ArrayBuffer | null | undefined,
): string {
  if (!buffer) return '';
  const uintArray = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < uintArray.byteLength; i += 1)
    binary += String.fromCharCode(uintArray[i]);
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function decodeCredentialDescriptor(
  item: unknown,
): PublicKeyCredentialDescriptor {
  if (
    !isRecord(item) ||
    item.type !== 'public-key' ||
    (item.id != null && typeof item.id !== 'string')
  ) {
    throw new Error('无法从服务端响应中解析 Passkey 参数');
  }
  const descriptor: PublicKeyCredentialDescriptor = {
    ...item,
    type: item.type,
    id: base64UrlToBuffer(item.id),
  };
  // Unknown future transports are retained in the spread for the browser to handle.
  return descriptor;
}

export function prepareCredentialCreationOptions(
  payload: unknown,
): PublicKeyCredentialCreationOptions & { attestationFormats?: unknown } {
  const options = isRecord(payload)
    ? payload.publicKey ||
      payload.PublicKey ||
      payload.response ||
      payload.Response
    : undefined;
  if (
    !isRecord(options) ||
    (options.challenge != null && typeof options.challenge !== 'string') ||
    !isRecord(options.rp) ||
    typeof options.rp.name !== 'string' ||
    !Array.isArray(options.pubKeyCredParams) ||
    !options.pubKeyCredParams.every(
      (item: unknown) =>
        isRecord(item) &&
        item.type === 'public-key' &&
        typeof item.alg === 'number',
    ) ||
    !isRecord(options.user) ||
    typeof options.user.name !== 'string' ||
    typeof options.user.displayName !== 'string' ||
    (options.user.id != null && typeof options.user.id !== 'string')
  ) {
    throw new Error('无法从服务端响应中解析 Passkey 注册参数');
  }
  const params: PublicKeyCredentialParameters[] = options.pubKeyCredParams.map(
    (item: unknown) => {
      if (
        !isRecord(item) ||
        item.type !== 'public-key' ||
        typeof item.alg !== 'number'
      ) {
        throw new Error('无法从服务端响应中解析 Passkey 注册参数');
      }
      return { ...item, type: item.type, alg: item.alg };
    },
  );
  const publicKey: PublicKeyCredentialCreationOptions & {
    attestationFormats?: unknown;
  } = {
    ...options,
    rp: { ...options.rp, name: options.rp.name },
    pubKeyCredParams: params,
    challenge: base64UrlToBuffer(options.challenge),
    user: {
      ...options.user,
      name: options.user.name,
      displayName: options.user.displayName,
      id: base64UrlToBuffer(options.user.id),
    },
  };
  if (Array.isArray(options.excludeCredentials)) {
    publicKey.excludeCredentials = options.excludeCredentials.map(
      decodeCredentialDescriptor,
    );
  }
  if (
    Array.isArray(options.attestationFormats) &&
    options.attestationFormats.length === 0
  ) {
    delete publicKey.attestationFormats;
  }
  return publicKey;
}

export function prepareCredentialRequestOptions(
  payload: unknown,
): PublicKeyCredentialRequestOptions {
  const options = isRecord(payload)
    ? payload.publicKey ||
      payload.PublicKey ||
      payload.response ||
      payload.Response
    : undefined;
  if (
    !isRecord(options) ||
    (options.challenge != null && typeof options.challenge !== 'string')
  ) {
    throw new Error('无法从服务端响应中解析 Passkey 登录参数');
  }
  const publicKey: PublicKeyCredentialRequestOptions = {
    ...options,
    challenge: base64UrlToBuffer(options.challenge),
  };
  if (Array.isArray(options.allowCredentials)) {
    publicKey.allowCredentials = options.allowCredentials.map(
      decodeCredentialDescriptor,
    );
  }
  return publicKey;
}

export interface PasskeyRegistrationResult {
  id: string;
  rawId: string;
  type: string;
  authenticatorAttachment: string | null;
  response: {
    attestationObject: string;
    clientDataJSON: string;
    transports?: string[];
  };
  clientExtensionResults: AuthenticationExtensionsClientOutputs;
}
export interface PasskeyAssertionResult {
  id: string;
  rawId: string;
  type: string;
  authenticatorAttachment: string | null;
  response: {
    authenticatorData: string;
    clientDataJSON: string;
    signature: string;
    userHandle: string | null;
  };
  clientExtensionResults: AuthenticationExtensionsClientOutputs;
}

export function buildRegistrationResult(
  credential: Credential | null,
): PasskeyRegistrationResult | null {
  if (!credential) return null;
  if (
    !(credential instanceof PublicKeyCredential) ||
    !(credential.response instanceof AuthenticatorAttestationResponse)
  )
    return null;
  const { response } = credential;
  const transports =
    typeof response.getTransports === 'function'
      ? response.getTransports()
      : undefined;
  return {
    id: credential.id,
    rawId: bufferToBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    response: {
      attestationObject: bufferToBase64Url(response.attestationObject),
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      transports,
    },
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
  };
}

export function buildAssertionResult(
  assertion: Credential | null,
): PasskeyAssertionResult | null {
  if (!assertion) return null;
  if (
    !(assertion instanceof PublicKeyCredential) ||
    !(assertion.response instanceof AuthenticatorAssertionResponse)
  )
    return null;
  const { response } = assertion;
  return {
    id: assertion.id,
    rawId: bufferToBase64Url(assertion.rawId),
    type: assertion.type,
    authenticatorAttachment: assertion.authenticatorAttachment,
    response: {
      authenticatorData: bufferToBase64Url(response.authenticatorData),
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      signature: bufferToBase64Url(response.signature),
      userHandle: response.userHandle
        ? bufferToBase64Url(response.userHandle)
        : null,
    },
    clientExtensionResults: assertion.getClientExtensionResults?.() ?? {},
  };
}

export async function isPasskeySupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential)
    return false;
  if (
    typeof window.PublicKeyCredential.isConditionalMediationAvailable ===
    'function'
  ) {
    try {
      const available =
        await window.PublicKeyCredential.isConditionalMediationAvailable();
      if (available) return true;
    } catch {
      // Ignore and try the platform-authenticator probe.
    }
  }
  if (
    typeof window.PublicKeyCredential
      .isUserVerifyingPlatformAuthenticatorAvailable === 'function'
  ) {
    try {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      return false;
    }
  }
  return true;
}
