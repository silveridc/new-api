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

import { API } from '../helpers/api-client';
import type { Status, StatusOAuthProvider } from '../types/status';
import {
  isObject,
  isList,
  isString,
  isBoolean,
  optional,
  serverMessage,
  serviceData,
} from './dto';

export type VerificationMethod = '2fa' | 'passkey' | 'password' | 'oauth';
export interface VerificationOperation {
  scope: string;
  /** The server validates the exact JSON context for this scope. */
  context?: object;
}
export interface VerifiedProof {
  proof_token: string;
  method: VerificationMethod;
  scope: string;
  expires_at: number | string;
}
export interface VerificationMethodOption {
  method: VerificationMethod;
  available: boolean;
  reason?: string;
}
export interface VerificationOAuthProvider {
  slug: string;
  name: string;
}
/** Partial policy DTO accepted by the existing older-server fallback. */
export interface VerificationRequirements {
  scope?: string;
  methods?: VerificationMethodOption[] | null;
  oauth_providers?: VerificationOAuthProvider[] | null;
  password_encryption_enabled?: boolean;
}
export interface VerificationSummary {
  scope?: string;
  methods: VerificationMethodOption[];
  oauthProviders: VerificationOAuthProvider[];
  passwordEncryptionEnabled: boolean;
  has2FA: boolean;
  hasPasskey: boolean;
  hasPassword: boolean;
  hasOAuth: boolean;
  passkeySupported: boolean;
  availableMethods: VerificationMethod[];
}
export interface VerificationInput {
  code?: string;
  password?: string;
  provider?: string;
}
export interface ChannelKeyResponse {
  success: boolean;
  data?: { key?: string } | null;
  message?: unknown;
}
function isChannelKeyResponse(value: unknown): value is ChannelKeyResponse {
  return (
    isObject(value) &&
    isBoolean(value.success) &&
    (value.data == null ||
      (isObject(value.data) && optional(value.data.key, isString)))
  );
}

function isVerificationMethod(value: unknown): value is VerificationMethod {
  return (
    value === '2fa' ||
    value === 'passkey' ||
    value === 'password' ||
    value === 'oauth'
  );
}
function isMethodOption(value: unknown): value is VerificationMethodOption {
  return (
    isObject(value) &&
    isVerificationMethod(value.method) &&
    isBoolean(value.available) &&
    optional(value.reason, isString)
  );
}
function isOAuthProvider(value: unknown): value is VerificationOAuthProvider {
  return isObject(value) && isString(value.slug) && isString(value.name);
}
function isRequirements(value: unknown): value is VerificationRequirements {
  return (
    isObject(value) &&
    optional(value.scope, isString) &&
    optional(value.password_encryption_enabled, isBoolean) &&
    (value.methods == null || isList(value.methods, isMethodOption)) &&
    (value.oauth_providers == null ||
      isList(value.oauth_providers, isOAuthProvider))
  );
}
function isStatusProvider(value: unknown): value is StatusOAuthProvider {
  return (
    isObject(value) &&
    typeof value.id === 'number' &&
    isString(value.name) &&
    isString(value.slug) &&
    isString(value.icon) &&
    isString(value.client_id) &&
    isString(value.authorization_endpoint) &&
    isString(value.scopes)
  );
}
import { getOAuthFlow } from '../helpers/api';
import { buildOAuthAuthorizationUrl } from '../helpers/oauthUrls';
import {
  buildAssertionResult,
  prepareCredentialRequestOptions,
  isPasskeySupported,
} from '../helpers/passkey';
import {
  encryptPassword,
  isPasswordEncryptionSupported,
} from '../helpers/passwordEncryption';
import { openOAuthPopup } from '../helpers/oauthPopup';

// 与后端 service/security_verification.go 的 VerificationMethod* 常量一致。
// session 不在列表里：policy 从不返回它，VerifySecurityInput 也会拒绝它。
export const VERIFICATION_METHODS: VerificationMethod[] = [
  '2fa',
  'passkey',
  'password',
  'oauth',
];

function assertProof(
  proof: unknown,
  method: VerificationMethod,
  operation: Partial<VerificationOperation>,
): VerifiedProof {
  if (
    !isObject(proof) ||
    !isString(proof.proof_token) ||
    !proof.proof_token.length ||
    proof.method !== method ||
    proof.scope !== operation.scope ||
    !isString(proof.scope) ||
    (typeof proof.expires_at !== 'number' &&
      typeof proof.expires_at !== 'string') ||
    !(Number(proof.expires_at) * 1000 > Date.now())
  ) {
    throw new Error('验证凭证无效或已过期，请重新验证');
  }
  // Keep server extensions while only claiming the fields checked above.
  return {
    ...proof,
    proof_token: proof.proof_token,
    method,
    scope: proof.scope,
    expires_at: proof.expires_at,
  };
}

const readData = serviceData;

export class SecureVerificationService {
  static async checkAvailableVerificationMethods(
    scope = 'channel.key.read',
  ): Promise<VerificationSummary> {
    const response = await API.get('/api/verify/methods', {
      params: { scope },
    });
    const requirements = readData(response, '获取验证方式失败') || {};
    if (!isRequirements(requirements)) throw new Error('获取验证方式失败');
    const passkeySupported = await isPasskeySupported();
    return summarizeRequirements(
      { ...requirements, scope: requirements.scope || scope },
      { passkeySupported },
    );
  }

  // OAuth 授权的 client_id / 端点只在 /api/status 里，弹窗需要它来拼授权 URL。
  static async loadOAuthStatus(): Promise<Status> {
    try {
      const response = await API.get('/api/status');
      const body = response.data;
      const data = isObject(body) && isObject(body.data) ? body.data : {};
      const status: Status = {};
      for (const key of [
        'github_client_id',
        'discord_client_id',
        'oidc_client_id',
        'oidc_authorization_endpoint',
        'linuxdo_client_id',
      ] as const) {
        if (isString(data[key])) status[key] = data[key];
      }
      if (isList(data.custom_oauth_providers, isStatusProvider))
        status.custom_oauth_providers = data.custom_oauth_providers;
      return status;
    } catch {
      return {};
    }
  }

  static async verify2FA(
    code: string | undefined,
    operation: Partial<VerificationOperation>,
  ): Promise<VerifiedProof> {
    const response = await API.post('/api/verify', {
      method: '2fa',
      scope: operation.scope,
      context: operation.context,
      code: (code || '').trim(),
    });
    return assertProof(readData(response, '验证失败'), '2fa', operation);
  }

  static async verifyPassword(
    password: string | undefined,
    operation: Partial<VerificationOperation>,
    passwordEncryptionEnabled?: boolean,
  ): Promise<VerifiedProof> {
    const fields =
      passwordEncryptionEnabled === true
        ? await encryptPassword(password ?? '')
        : { password };
    const response = await API.post('/api/verify', {
      method: 'password',
      scope: operation.scope,
      context: operation.context,
      ...fields,
    });
    return assertProof(readData(response, '验证失败'), 'password', operation);
  }

  static async verifyPasskey(
    operation: Partial<VerificationOperation>,
  ): Promise<VerifiedProof> {
    const beginResponse = await API.post('/api/user/passkey/verify/begin', {
      scope: operation.scope,
      context: operation.context,
    });
    const data = readData(beginResponse, '开始验证失败');
    if (!isObject(data)) throw new Error('开始验证失败');
    const publicKey = prepareCredentialRequestOptions(data.options || data);
    const credential = await navigator.credentials.get({ publicKey });
    const assertion = buildAssertionResult(credential);
    if (!assertion) throw new Error('Passkey 验证失败');
    const finishResponse = await API.post(
      '/api/user/passkey/verify/finish',
      { flow_token: data.flow_token, credential: assertion },
      { singleUseAuthorization: true },
    );
    return assertProof(
      readData(finishResponse, '验证失败'),
      'passkey',
      operation,
    );
  }

  static async verifyOAuth(
    provider: string | undefined,
    operation: Partial<VerificationOperation>,
  ): Promise<VerifiedProof> {
    if (!provider) throw new Error('请选择用于验证的已绑定账号');
    const exchange = await openOAuthPopup({
      provider,
      intent: 'verify',
      prepare: async () => {
        const flow = await getOAuthFlow({
          intent: 'verify',
          provider,
          scope: operation.scope,
          context: operation.context,
        });
        if (!flow?.flow_token) throw new Error('OAuth 授权请求失败');
        if (provider === 'telegram') {
          if (!flow.authorization_url) throw new Error('OAuth 授权请求失败');
          return { state: flow.flow_token, url: flow.authorization_url };
        }
        const status = await SecureVerificationService.loadOAuthStatus();
        return {
          state: flow.flow_token,
          url: buildOAuthAuthorizationUrl(provider, flow.flow_token, status),
        };
      },
    });
    const { callback } = exchange;
    try {
      const response = await API.get(`/api/oauth/${provider}`, {
        params: {
          state: callback.state,
          code: callback.code,
          error: callback.error,
          error_description: callback.errorDescription,
        },
        singleUseAuthorization: true,
      });
      const proof = readData(response, 'OAuth 验证失败');
      exchange.finish({ success: true });
      return assertProof(proof, 'oauth', operation);
    } catch (error) {
      exchange.finish({
        success: false,
        message: serverMessage(
          isObject(error) ? error.message : undefined,
          'OAuth 验证失败',
        ),
      });
      throw error;
    }
  }

  /**
   * @param {string} method - 2fa | passkey | password | oauth
   * @param {Object} input - 该方式需要的凭据：{code} / {} / {password} / {provider}
   * @param {Object} operation - {scope, context}
   * @param {Object} [requirements] - 验证方式汇总，用于读取 passwordEncryptionEnabled
   */
  static async verify(
    method: string | null,
    input: VerificationInput = {},
    operation: Partial<VerificationOperation> = {},
    requirements: Pick<
      Partial<VerificationSummary>,
      'passwordEncryptionEnabled'
    > = {},
  ): Promise<VerifiedProof> {
    switch (method) {
      case '2fa':
        return this.verify2FA(input.code, operation);
      case 'passkey':
        return this.verifyPasskey(operation);
      case 'password':
        return this.verifyPassword(
          input.password,
          operation,
          requirements.passwordEncryptionEnabled,
        );
      case 'oauth':
        return this.verifyOAuth(input.provider, operation);
      default:
        throw new Error(`不支持的验证方式：${method}`);
    }
  }
}

/**
 * 把 /api/verify/methods 的响应整理成 UI 可直接消费的结构。
 * 设备能力与站点配置只会让某个方式「不可用」并带上原因，不会把它从列表里
 * 删掉，用户才知道下一步该去做什么。
 */
export function summarizeRequirements(
  requirements: VerificationRequirements,
  { passkeySupported = false }: { passkeySupported?: boolean } = {},
): VerificationSummary {
  const oauthProviders = requirements.oauth_providers || [];
  const encryptionUsable =
    requirements.password_encryption_enabled !== true ||
    isPasswordEncryptionSupported();

  const methods = (requirements.methods || []).map((option) => {
    if (!option.available) return option;
    if (option.method === 'passkey' && !passkeySupported) {
      return {
        ...option,
        available: false,
        reason: '当前设备不支持 Passkey 验证。',
      };
    }
    if (option.method === 'password' && !encryptionUsable) {
      return {
        ...option,
        available: false,
        reason: '当前站点未启用安全连接，无法加密并校验密码。',
      };
    }
    if (option.method === 'oauth' && oauthProviders.length === 0) {
      return {
        ...option,
        available: false,
        reason: '还没有可用于验证的已绑定账号。',
      };
    }
    return option;
  });

  const isAvailable = (method: VerificationMethod): boolean =>
    methods.some((option) => option.method === method && option.available);

  return {
    scope: requirements.scope,
    methods,
    oauthProviders,
    passwordEncryptionEnabled:
      requirements.password_encryption_enabled === true,
    has2FA: isAvailable('2fa'),
    hasPasskey: isAvailable('passkey'),
    hasPassword: isAvailable('password'),
    hasOAuth: isAvailable('oauth'),
    passkeySupported,
    availableMethods: methods
      .filter((option) => option.available)
      .map((option) => option.method),
  };
}

// 默认方式沿用 classic 原有偏好：Passkey 优先，其次两步验证，再退到密码与已绑定账号。
export function pickDefaultVerificationMethod(
  requirements: Pick<Partial<VerificationSummary>, 'availableMethods'>,
  preferred?: string | null,
): VerificationMethod | null {
  const usable = (method: unknown): method is VerificationMethod =>
    isVerificationMethod(method) &&
    (requirements.availableMethods || []).includes(method);
  if (usable(preferred)) return preferred;
  const candidates: VerificationMethod[] = [
    'passkey',
    '2fa',
    'password',
    'oauth',
  ];
  return candidates.find((method) => usable(method)) || null;
}

export const createApiCalls = {
  viewChannelKey:
    (channelId: string | number) =>
    async (proofToken: string): Promise<ChannelKeyResponse> => {
      const response = await API.post(
        `/api/channel/${channelId}/key`,
        {},
        {
          headers: { 'X-Security-Proof': proofToken },
          singleUseAuthorization: true,
        },
      );
      const body = response.data;
      if (!isChannelKeyResponse(body)) throw new Error('请求失败');
      return body;
    },
  custom:
    (url: string, method = 'POST', extraData: object = {}) =>
    async (proofToken: string): Promise<unknown> => {
      const config = {
        headers: { 'X-Security-Proof': proofToken },
        singleUseAuthorization: true,
      };
      let response;
      switch (method.toUpperCase()) {
        case 'GET':
          response = await API.get(url, { ...config, params: extraData });
          break;
        case 'POST':
          response = await API.post(url, extraData, config);
          break;
        case 'PUT':
          response = await API.put(url, extraData, config);
          break;
        case 'PATCH':
          response = await API.patch(url, extraData, config);
          break;
        case 'DELETE':
          response = await API.delete(url, { ...config, data: extraData });
          break;
        default:
          throw new Error(`不支持的HTTP方法: ${method}`);
      }
      return response.data;
    },
};
