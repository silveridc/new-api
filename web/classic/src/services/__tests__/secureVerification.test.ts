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

import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  beforeAll,
} from 'vitest';
import { webcrypto } from 'node:crypto';
import { AxiosError, AxiosHeaders } from 'axios';
import { calls as API, transport } from './http';
import {
  createApiCalls,
  summarizeRequirements,
  pickDefaultVerificationMethod,
  SecureVerificationService,
  VERIFICATION_METHODS,
} from '../secureVerification';
import type {
  VerifiedProof,
  VerificationRequirements,
  VerificationOperation,
} from '../secureVerification';
import { clearPasswordEncryptionCache } from '../../helpers/passwordEncryption';
import {
  OAUTH_POPUP_CALLBACK_MESSAGE,
  OAUTH_POPUP_RESULT_MESSAGE,
} from '../../helpers/oauthPopup';
import { isObject } from '../dto';

const okBody = (data: unknown) => ({ data: { success: true, data } });
const failBody = (message: string) => ({ data: { success: false, message } });
const proof = (overrides: Partial<VerifiedProof> = {}): VerifiedProof => ({
  proof_token: 'proof-1',
  method: '2fa',
  scope: 'channel.key.read',
  expires_at: Math.floor(Date.now() / 1000) + 300,
  ...overrides,
});
const OPERATION: VerificationOperation = {
  scope: 'channel.key.read',
  context: { channel_id: 12 },
};
const PROOF_CONFIG = {
  headers: { 'X-Security-Proof': 'proof-1' },
  singleUseAuthorization: true,
};
const requirements = (): VerificationRequirements => ({
  scope: 'channel.key.read',
  password_encryption_enabled: true,
  methods: VERIFICATION_METHODS.map((method) => ({ method, available: true })),
  oauth_providers: [{ slug: 'github', name: 'GitHub' }],
});

let originalCredentials: PropertyDescriptor | undefined;
beforeEach(() => {
  originalCredentials = Object.getOwnPropertyDescriptor(
    navigator,
    'credentials',
  );
  vi.stubGlobal('crypto', webcrypto);
  clearPasswordEncryptionCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (originalCredentials)
    Object.defineProperty(navigator, 'credentials', originalCredentials);
  else Reflect.deleteProperty(navigator, 'credentials');
  sessionStorage.clear();
  clearPasswordEncryptionCache();
});

describe('proof-authorized API dispatch', () => {
  beforeEach(() => {
    for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const)
      transport[method].mockResolvedValue({ data: { ok: method } });
  });
  it('sends PATCH with a single-use proof header and preserves the returned body', async () => {
    const call = createApiCalls.custom('/api/user/access_tokens/7', 'PATCH', {
      name: 'ci',
    });
    await expect(call('proof-1')).resolves.toEqual({ ok: 'patch' });
    expect(API.patch).toHaveBeenCalledWith(
      '/api/user/access_tokens/7',
      { name: 'ci' },
      PROOF_CONFIG,
    );
    expect(
      transport.patch.mock.calls[0][0].headers.get('X-Security-Proof'),
    ).toBe('proof-1');
  });
  it('accepts lowercase verbs and defaults to POST', async () => {
    await createApiCalls.custom('/api/x', 'patch', { a: 1 })('proof-1');
    expect(API.patch).toHaveBeenCalledWith('/api/x', { a: 1 }, PROOF_CONFIG);
    await createApiCalls.custom('/api/x')('proof-1');
    expect(API.post).toHaveBeenCalledWith('/api/x', {}, PROOF_CONFIG);
  });
  it('sends GET parameters and DELETE bodies with the same authorization flags', async () => {
    await createApiCalls.custom('/api/x', 'GET', { p: 1 })('proof-1');
    expect(API.get).toHaveBeenCalledWith('/api/x', {
      ...PROOF_CONFIG,
      params: { p: 1 },
    });
    await createApiCalls.custom('/api/x/1', 'DELETE')('proof-1');
    expect(API.delete).toHaveBeenCalledWith('/api/x/1', {
      ...PROOF_CONFIG,
      data: {},
    });
  });
  it('dispatches PUT separately and rejects an unsupported verb before sending', async () => {
    await createApiCalls.custom('/api/x/1', 'PUT', { b: 2 })('proof-1');
    expect(API.put).toHaveBeenCalledWith('/api/x/1', { b: 2 }, PROOF_CONFIG);
    expect(API.patch).not.toHaveBeenCalled();
    await expect(
      createApiCalls.custom('/api/x', 'HEAD')('proof-1'),
    ).rejects.toThrow('不支持的HTTP方法: HEAD');
  });
  it('posts a channel key request and preserves its response envelope', async () => {
    transport.post.mockResolvedValue({
      data: { success: true, data: { key: 'redacted-key' } },
    });
    await expect(createApiCalls.viewChannelKey(12)('proof-1')).resolves.toEqual(
      { success: true, data: { key: 'redacted-key' } },
    );
    expect(API.post).toHaveBeenCalledWith(
      '/api/channel/12/key',
      {},
      PROOF_CONFIG,
    );
  });
  it('does not refresh or replay a consumed proof after HTTP 401', async () => {
    transport.post.mockImplementation((config) => {
      return Promise.reject(
        new AxiosError('unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
          status: 401,
          statusText: 'Unauthorized',
          data: {},
          headers: new AxiosHeaders(),
          config,
        }),
      );
    });
    await expect(createApiCalls.custom('/api/x')('proof-1')).rejects.toThrow(
      'unauthorized',
    );
    expect(transport.post).toHaveBeenCalledTimes(1);
    expect(transport.post.mock.calls[0][0].skipAuthRefresh).toBe(true);
  });
});

describe('verification method policy summary', () => {
  it('keeps the server-supported methods and explicit false flags', () => {
    expect(VERIFICATION_METHODS).toEqual([
      '2fa',
      'passkey',
      'password',
      'oauth',
    ]);
    const summary = summarizeRequirements(requirements(), {
      passkeySupported: true,
    });
    expect(summary.availableMethods).toEqual(VERIFICATION_METHODS);
    expect(summary.passwordEncryptionEnabled).toBe(true);
    expect(summary.hasOAuth).toBe(true);
    expect(summary.scope).toBe('channel.key.read');
    expect(summarizeRequirements({ methods: [] })).toMatchObject({
      has2FA: false,
      hasPassword: false,
      hasOAuth: false,
      hasPasskey: false,
    });
  });
  it('marks unsupported Passkeys unavailable without hiding them', () => {
    const summary = summarizeRequirements(requirements());
    expect(summary.availableMethods).toEqual(['2fa', 'password', 'oauth']);
    expect(summary.hasPasskey).toBe(false);
    expect(
      summary.methods.find((item) => item.method === 'passkey')?.reason,
    ).toBe('当前设备不支持 Passkey 验证。');
  });
  it('disables password verification when WebCrypto is unavailable', () => {
    vi.stubGlobal('crypto', undefined);
    const summary = summarizeRequirements(requirements(), {
      passkeySupported: true,
    });
    expect(summary.availableMethods).toEqual(['2fa', 'passkey', 'oauth']);
    expect(
      summary.methods.find((item) => item.method === 'password')?.reason,
    ).toBe('当前站点未启用安全连接，无法加密并校验密码。');
  });
  it('marks OAuth unavailable without an enrolled provider and preserves server reasons', () => {
    const source = requirements();
    source.oauth_providers = [];
    expect(
      summarizeRequirements(source, { passkeySupported: true }).hasOAuth,
    ).toBe(false);
    source.methods = [{ method: '2fa', available: false, reason: '未开启' }];
    const summary = summarizeRequirements(source, { passkeySupported: true });
    expect(summary.methods).toEqual(source.methods);
    expect(summary.availableMethods).toEqual([]);
  });
  it('prefers Passkey then 2FA, only honors usable preferences, and returns null when none work', () => {
    const source: VerificationRequirements = {
      methods: [
        { method: '2fa', available: true },
        { method: 'passkey', available: true },
        { method: 'password', available: true },
      ],
    };
    const summary = summarizeRequirements(source, { passkeySupported: true });
    expect(pickDefaultVerificationMethod(summary)).toBe('passkey');
    expect(pickDefaultVerificationMethod(summarizeRequirements(source))).toBe(
      '2fa',
    );
    expect(pickDefaultVerificationMethod(summary, 'password')).toBe('password');
    expect(pickDefaultVerificationMethod(summary, 'oauth')).toBe('passkey');
    expect(pickDefaultVerificationMethod(summary, null)).toBe('passkey');
    expect(
      pickDefaultVerificationMethod({ availableMethods: [] }, '2fa'),
    ).toBeNull();
  });
  it('requests scoped requirements and uses browser capability probes', async () => {
    vi.stubGlobal('PublicKeyCredential', undefined);
    transport.get.mockResolvedValue(
      okBody({
        scope: 'subscription.reset',
        methods: [
          { method: '2fa', available: true },
          { method: 'passkey', available: true },
        ],
      }),
    );
    const summary =
      await SecureVerificationService.checkAvailableVerificationMethods(
        'subscription.reset',
      );
    expect(API.get).toHaveBeenCalledWith('/api/verify/methods', {
      params: { scope: 'subscription.reset' },
    });
    expect(summary).toMatchObject({
      scope: 'subscription.reset',
      availableMethods: ['2fa'],
      passkeySupported: false,
    });
  });
  it('falls back to the requested scope when omitted and preserves backend failure messages', async () => {
    transport.get.mockResolvedValue(okBody({ methods: [] }));
    expect(
      (await SecureVerificationService.checkAvailableVerificationMethods())
        .scope,
    ).toBe('channel.key.read');
    transport.get.mockResolvedValue(failBody('无权访问'));
    await expect(
      SecureVerificationService.checkAvailableVerificationMethods('x'),
    ).rejects.toThrow('无权访问');
  });
});

describe('verification proof issuance', () => {
  it('trims a TOTP code and returns a current proof bound to the requested action', async () => {
    transport.post.mockResolvedValue(okBody(proof()));
    await expect(
      SecureVerificationService.verify('2fa', { code: ' 123456 ' }, OPERATION),
    ).resolves.toMatchObject({ proof_token: 'proof-1', method: '2fa' });
    expect(API.post).toHaveBeenCalledWith('/api/verify', {
      method: '2fa',
      scope: OPERATION.scope,
      context: OPERATION.context,
      code: '123456',
    });
  });
  it.each([
    { method: 'passkey' as const },
    { scope: 'other.scope' },
    { expires_at: 1 },
    { proof_token: '' },
  ])('rejects a mismatched or expired proof %j', async (overrides) => {
    transport.post.mockResolvedValue(okBody(proof(overrides)));
    await expect(
      SecureVerificationService.verify2FA('123456', OPERATION),
    ).rejects.toThrow('验证凭证无效或已过期');
  });
  it('accepts a timestamp string without dropping server extensions', async () => {
    transport.post.mockResolvedValue(
      okBody({
        ...proof({ expires_at: String(Math.floor(Date.now() / 1000) + 300) }),
        extension: 'kept',
      }),
    );
    await expect(
      SecureVerificationService.verify2FA('123456', OPERATION),
    ).resolves.toMatchObject({ extension: 'kept' });
  });
  it('rejects unsupported session verification before a network request', async () => {
    await expect(
      SecureVerificationService.verify('session', {}, OPERATION),
    ).rejects.toThrow('不支持的验证方式：session');
    expect(transport.post).not.toHaveBeenCalled();
  });
});

describe('password verification encryption', () => {
  let publicKeyPem: string;
  let privateKey: webcrypto.CryptoKey;
  beforeAll(async () => {
    const keys = await webcrypto.subtle.generateKey(
      {
        name: 'RSA-OAEP',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['encrypt', 'decrypt'],
    );
    privateKey = keys.privateKey;
    const spki = await webcrypto.subtle.exportKey('spki', keys.publicKey);
    publicKeyPem = `-----BEGIN PUBLIC KEY-----\n${Buffer.from(spki).toString('base64')}\n-----END PUBLIC KEY-----`;
  });
  it('encrypts required passwords with the fetched public key before verifying', async () => {
    transport.get.mockResolvedValue(
      okBody({ kid: 'kid-1', public_key: publicKeyPem }),
    );
    transport.post.mockResolvedValue(okBody(proof({ method: 'password' })));
    await SecureVerificationService.verify(
      'password',
      { password: 'pw' },
      OPERATION,
      { passwordEncryptionEnabled: true },
    );
    const config = transport.post.mock.calls[0][0];
    const sent: unknown =
      typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    if (!isObject(sent) || typeof sent.password_encrypted !== 'string')
      throw new Error('Expected encrypted password');
    expect(sent).toMatchObject({
      method: 'password',
      scope: OPERATION.scope,
      context: OPERATION.context,
      encryption_key_id: 'kid-1',
    });
    expect(sent).not.toHaveProperty('password');
    const plaintext = await webcrypto.subtle.decrypt(
      { name: 'RSA-OAEP' },
      privateKey,
      Buffer.from(sent.password_encrypted, 'base64'),
    );
    expect(new TextDecoder().decode(plaintext)).toBe('pw');
  });
  it('uses plaintext only when encryption is disabled', async () => {
    transport.post.mockResolvedValue(okBody(proof({ method: 'password' })));
    await SecureVerificationService.verifyPassword('pw', OPERATION, false);
    expect(transport.get).not.toHaveBeenCalled();
    expect(API.post).toHaveBeenCalledWith('/api/verify', {
      method: 'password',
      scope: OPERATION.scope,
      context: OPERATION.context,
      password: 'pw',
    });
  });
  it('never submits verify after encryption fails', async () => {
    vi.stubGlobal('crypto', undefined);
    transport.get.mockResolvedValue(
      okBody({ kid: 'kid-1', public_key: publicKeyPem }),
    );
    await expect(
      SecureVerificationService.verifyPassword('pw', OPERATION, true),
    ).rejects.toThrow('不支持密码加密');
    expect(transport.post).not.toHaveBeenCalled();
  });
});

class AssertionResponseFixture {
  authenticatorData = new Uint8Array([1]).buffer;
  clientDataJSON = new Uint8Array([2]).buffer;
  signature = new Uint8Array([3]).buffer;
  userHandle = null;
}
class PublicKeyFixture {
  id = 'cred-1';
  type = 'public-key';
  rawId = new Uint8Array([4]).buffer;
  authenticatorAttachment = null;
  response = new AssertionResponseFixture();
  getClientExtensionResults(): AuthenticationExtensionsClientOutputs {
    return {};
  }
}
describe('Passkey verification', () => {
  beforeEach(() => {
    vi.stubGlobal('PublicKeyCredential', PublicKeyFixture);
    vi.stubGlobal('AuthenticatorAssertionResponse', AssertionResponseFixture);
  });
  it('uses the browser assertion and consumes the begin flow once without replay', async () => {
    const get = vi
      .fn<CredentialsContainer['get']>()
      .mockResolvedValue(new PublicKeyFixture());
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { get },
    });
    transport.post
      .mockResolvedValueOnce(
        okBody({
          flow_token: 'flow-1',
          options: { publicKey: { challenge: 'YWJj' } },
        }),
      )
      .mockResolvedValueOnce(okBody(proof({ method: 'passkey' })));
    expect(
      (await SecureVerificationService.verify('passkey', {}, OPERATION)).method,
    ).toBe('passkey');
    expect(API.post).toHaveBeenNthCalledWith(
      1,
      '/api/user/passkey/verify/begin',
      OPERATION,
    );
    expect(get).toHaveBeenCalledWith({
      publicKey: { challenge: new Uint8Array([97, 98, 99]).buffer },
    });
    expect(API.post).toHaveBeenNthCalledWith(
      2,
      '/api/user/passkey/verify/finish',
      {
        flow_token: 'flow-1',
        credential: {
          id: 'cred-1',
          rawId: 'BA',
          type: 'public-key',
          authenticatorAttachment: null,
          response: {
            authenticatorData: 'AQ',
            clientDataJSON: 'Ag',
            signature: 'Aw',
            userHandle: null,
          },
          clientExtensionResults: {},
        },
      },
      { singleUseAuthorization: true },
    );
    expect(transport.post.mock.calls[1][0].skipAuthRefresh).toBe(true);
  });
  it('does not finish when the browser returns no credential', async () => {
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: {
        get: vi.fn<CredentialsContainer['get']>().mockResolvedValue(null),
      },
    });
    transport.post.mockResolvedValue(
      okBody({
        flow_token: 'flow-1',
        options: { publicKey: { challenge: 'YWJj' } },
      }),
    );
    await expect(
      SecureVerificationService.verifyPasskey(OPERATION),
    ).rejects.toThrow('Passkey 验证失败');
    expect(transport.post).toHaveBeenCalledTimes(1);
  });
});

/** A typed browser-window boundary; local popup/state/URL helpers stay real. */
function popupFixture() {
  const close = vi.fn();
  const replace = vi.fn();
  const postMessage = vi.fn();
  const popup = new Proxy(window, {
    get(target, key): unknown {
      if (key === 'closed') return false;
      if (key === 'close') return close;
      if (key === 'location') return { replace };
      if (key === 'postMessage') return postMessage;
      return Reflect.get(target, key);
    },
  });
  vi.spyOn(window, 'open').mockReturnValue(popup);
  return { popup, close, replace, postMessage };
}
async function deliverOAuthCallback(
  popup: Window,
  provider = 'github',
): Promise<void> {
  await vi.waitFor(() =>
    expect(sessionStorage.getItem(`oauth_popup_flow:${provider}`)).toBe(
      JSON.stringify({ state: 'flow-1', intent: 'verify' }),
    ),
  );
  const event = new MessageEvent<unknown>('message', {
    origin: window.location.origin,
    data: {
      type: OAUTH_POPUP_CALLBACK_MESSAGE,
      intent: 'verify',
      provider,
      state: 'flow-1',
      code: 'code-1',
    },
  });
  Object.defineProperty(event, 'source', { value: popup });
  window.dispatchEvent(event);
}
describe('OAuth verification', () => {
  it('uses the server PKCE URL to verify a Telegram-only account without loading public client configuration', async () => {
    const browser = popupFixture();
    const url =
      'https://oauth.telegram.org/auth?client_id=123&response_type=code&state=flow-1&code_challenge=server-challenge&code_challenge_method=S256';
    transport.post.mockResolvedValue(
      okBody({ flow_token: 'flow-1', authorization_url: url }),
    );
    transport.get.mockResolvedValue(okBody(proof({ method: 'oauth' })));
    const pending = SecureVerificationService.verifyOAuth(
      'telegram',
      OPERATION,
    );
    await deliverOAuthCallback(browser.popup, 'telegram');
    expect((await pending).method).toBe('oauth');
    expect(browser.replace).toHaveBeenCalledWith(url);
    expect(API.get).toHaveBeenCalledWith('/api/oauth/telegram', {
      params: {
        state: 'flow-1',
        code: 'code-1',
        error: undefined,
        error_description: undefined,
      },
      singleUseAuthorization: true,
    });
    expect(
      transport.get.mock.calls.some(([config]) => config.url === '/api/status'),
    ).toBe(false);
    expect(browser.close).toHaveBeenCalledTimes(1);
  });
  it('requires an enrolled provider selection', async () => {
    await expect(
      SecureVerificationService.verify('oauth', {}, OPERATION),
    ).rejects.toThrow('请选择用于验证的已绑定账号');
  });
  it('prepares a scoped state, opens the provider URL, exchanges once, and acknowledges success', async () => {
    const browser = popupFixture();
    transport.post.mockResolvedValue(okBody('flow-1'));
    transport.get.mockImplementation((config) =>
      Promise.resolve(
        config.url === '/api/status'
          ? okBody({ github_client_id: 'gh-id' })
          : okBody(proof({ method: 'oauth' })),
      ),
    );
    const pending = SecureVerificationService.verify(
      'oauth',
      { provider: 'github' },
      OPERATION,
    );
    await deliverOAuthCallback(browser.popup);
    expect((await pending).method).toBe('oauth');
    expect(API.post).toHaveBeenCalledWith(
      '/api/oauth/state',
      expect.objectContaining({
        intent: 'verify',
        provider: 'github',
        scope: OPERATION.scope,
        context: OPERATION.context,
      }),
      undefined,
    );
    expect(browser.replace).toHaveBeenCalledWith(
      'https://github.com/login/oauth/authorize?client_id=gh-id&state=flow-1&scope=user%3Aemail',
    );
    expect(API.get).toHaveBeenCalledWith('/api/oauth/github', {
      params: {
        state: 'flow-1',
        code: 'code-1',
        error: undefined,
        error_description: undefined,
      },
      singleUseAuthorization: true,
    });
    expect(browser.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: OAUTH_POPUP_RESULT_MESSAGE,
        success: true,
      }),
      window.location.origin,
    );
    expect(browser.close).toHaveBeenCalledTimes(1);
  });
  it('acknowledges business failure and preserves its message', async () => {
    const browser = popupFixture();
    transport.post.mockResolvedValue(okBody('flow-1'));
    transport.get.mockImplementation((config) =>
      Promise.resolve(
        config.url === '/api/status'
          ? okBody({ github_client_id: 'gh-id' })
          : failBody('该 OAuth 授权已失效'),
      ),
    );
    const pending = SecureVerificationService.verifyOAuth('github', OPERATION);
    const rejection = expect(pending).rejects.toThrow('该 OAuth 授权已失效');
    await deliverOAuthCallback(browser.popup);
    await rejection;
    expect(browser.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        message: '该 OAuth 授权已失效',
      }),
      window.location.origin,
    );
  });
  it('never exchanges a callback if the browser blocks the popup', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    await expect(
      SecureVerificationService.verifyOAuth('github', OPERATION),
    ).rejects.toThrow('授权弹窗被浏览器拦截');
    expect(transport.get).not.toHaveBeenCalled();
    expect(transport.post).not.toHaveBeenCalled();
  });
});
