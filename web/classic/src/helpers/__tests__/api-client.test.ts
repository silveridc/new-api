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

import axios, { AxiosError } from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type RequestConfig = InternalAxiosRequestConfig<unknown, unknown>;
type Response = AxiosResponse<unknown, unknown, object, unknown>;

const { notifyError } = vi.hoisted(() => ({
  notifyError: vi.fn<(error: unknown) => void>(),
}));

// Only the user-notification boundary is substituted; Axios, its interceptors,
// authentication state and the JS compatibility module all run their real code.
// Semi's rendering is an external UI boundary; the transport only notifies it.
vi.mock('@douyinfe/semi-ui', () => ({
  Toast: { error: vi.fn(), info: vi.fn() },
  Pagination: vi.fn(),
}));

vi.mock('../utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils')>()),
  showError: notifyError,
}));

const originalAdapter = axios.defaults.adapter;
const adapter = vi.fn<(config: RequestConfig) => Promise<Response>>();
const bundle = {
  access_token: 'old-access',
  user: { id: 7, role: 10 },
  session: { sid: 'active-session' },
};

function reply(
  config: RequestConfig,
  data: unknown = { success: true },
  status = 200,
): Response {
  return {
    config,
    data,
    status,
    statusText: 'OK',
    headers: { 'x-fixture': 'transport' },
  };
}

function unauthorized(
  config: RequestConfig,
): AxiosError<unknown, unknown, unknown> {
  return new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, undefined, {
    ...reply(config, { success: false }, 401),
    statusText: 'Unauthorized',
  });
}

async function loadClient(): Promise<{
  client: typeof import('../api-client');
  legacy: typeof import('../api');
  auth: typeof import('../authSession');
}> {
  return {
    client: await import('../api-client'),
    legacy: await import('../api'),
    auth: await import('../authSession'),
  };
}

beforeEach(() => {
  vi.resetModules();
  adapter.mockReset();
  notifyError.mockClear();
  vi.spyOn(window, 'matchMedia').mockImplementation((media) => ({
    matches: false,
    media,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  }));
  axios.defaults.adapter = adapter;
});

afterEach(() => {
  axios.defaults.adapter = originalAdapter;
});

describe('typed Axios transport compatibility', () => {
  it('keeps the JS re-export live and makes legacy OAuth use the replacement client', async () => {
    adapter.mockImplementation((config) =>
      Promise.resolve(
        reply(config, {
          success: true,
          data: { flow_token: 'flow-1' },
        }),
      ),
    );
    const { client, legacy } = await loadClient();
    const first = client.API;
    expect(legacy.API).toBe(first);

    legacy.updateAPI();
    expect(client.API).not.toBe(first);
    expect(legacy.API).toBe(client.API);
    first.defaults.adapter = () => {
      throw new Error('Stale API snapshot');
    };
    await expect(legacy.getOAuthState({ provider: 'github' })).resolves.toBe(
      'flow-1',
    );
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(adapter.mock.calls[0]?.[0].url).toBe('/api/oauth/state');

    const second = client.API;
    client.updateAPI();
    expect(legacy.API).not.toBe(second);
    expect(legacy.API).toBe(client.API);
  });

  it('shares an in-flight GET promise and returns the complete Axios response envelope', async () => {
    let dispatched!: () => void;
    const started = new Promise<void>((resolve) => {
      dispatched = resolve;
    });
    let release!: () => void;
    adapter.mockImplementation((config) => {
      dispatched();
      return new Promise((resolve) => {
        release = () => resolve(reply(config, { value: 7 }, 202));
      });
    });
    const { client } = await loadClient();
    const first = client.API.get('/same', { params: { page: 1 } });
    const second = client.API.get('/same', { params: { page: 1 } });

    expect(second).toBe(first);
    await started;
    expect(adapter).toHaveBeenCalledTimes(1);
    release();
    const response = await first;
    expect(response).toMatchObject({
      data: { value: 7 },
      status: 202,
      statusText: 'OK',
      headers: { 'x-fixture': 'transport' },
      config: { url: '/same', params: { page: 1 }, withCredentials: true },
    });

    adapter.mockImplementation((config) => Promise.resolve(reply(config)));
    await client.API.get('/same', { params: { page: 1 } });
    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])(
    'does not merge different params or an explicit duplicate bypass (%s)',
    async (disableDuplicate) => {
      adapter.mockImplementation((config) => Promise.resolve(reply(config)));
      const { client } = await loadClient();
      const first = client.API.get('/parallel', {
        params: { page: 1 },
        disableDuplicate,
      });
      const second = client.API.get('/parallel', {
        params: { page: disableDuplicate ? 1 : 2 },
        disableDuplicate,
      });

      await Promise.all([first, second]);
      expect(second).not.toBe(first);
      expect(adapter).toHaveBeenCalledTimes(2);
    },
  );

  it('removes rejected GETs from the duplicate cache while preserving the original error', async () => {
    const error = new AxiosError<unknown, unknown, unknown>(
      'network unavailable',
      'ERR_NETWORK',
    );
    adapter.mockImplementation((config) => {
      error.config = config;
      return Promise.reject(error);
    });
    const { client } = await loadClient();
    const first = client.API.get('/failed', { skipErrorHandler: true });
    const second = client.API.get('/failed', { skipErrorHandler: true });

    expect(first).toBe(second);
    await expect(first).rejects.toBe(error);
    await expect(second).rejects.toBe(error);
    await expect(
      client.API.get('/failed', { skipErrorHandler: true }),
    ).rejects.toBe(error);
    expect(adapter).toHaveBeenCalledTimes(2);
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('refreshes an expired request once and retries with the new access token', async () => {
    const requests: RequestConfig[] = [];
    let privateAttempts = 0;
    adapter.mockImplementation((config) => {
      requests.push(config);
      if (config.url === '/api/user/auth/refresh') {
        return Promise.resolve(
          reply(config, { data: { ...bundle, access_token: 'fresh-access' } }),
        );
      }
      privateAttempts += 1;
      if (privateAttempts === 1) return Promise.reject(unauthorized(config));
      return Promise.resolve(reply(config, { success: true, data: 'private' }));
    });
    const { client, auth } = await loadClient();
    auth.applyAuthBundle(bundle);

    await expect(client.API.get('/private')).resolves.toMatchObject({
      data: { success: true, data: 'private' },
      status: 200,
    });
    expect(requests.map((request) => request.url)).toEqual([
      '/private',
      '/api/user/auth/refresh',
      '/private',
    ]);
    expect(requests[1]?.headers.get('X-Auth-Session')).toBe('active-session');
    expect(requests[2]?.headers.get('Authorization')).toBe(
      'Bearer fresh-access',
    );
    expect(requests[2]?.authRetry).toBe(true);
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('does not refresh a retried unauthorized request again and notifies with the final failure', async () => {
    let finalFailure: AxiosError<unknown, unknown, unknown> | undefined;
    adapter.mockImplementation((config) => {
      if (config.url === '/api/user/auth/refresh')
        return Promise.resolve(reply(config, { data: bundle }));
      finalFailure = unauthorized(config);
      return Promise.reject(finalFailure);
    });
    const { client, auth } = await loadClient();
    auth.applyAuthBundle(bundle);

    await expect(client.API.get('/still-unauthorized')).rejects.toBeInstanceOf(
      AxiosError,
    );
    expect(
      adapter.mock.calls.filter(
        ([config]) => config.url === '/api/user/auth/refresh',
      ),
    ).toHaveLength(1);
    expect(
      adapter.mock.calls.filter(
        ([config]) => config.url === '/still-unauthorized',
      ),
    ).toHaveLength(2);
    expect(notifyError).toHaveBeenCalledExactlyOnceWith(finalFailure);
  });

  it('clears authentication when refresh fails and rethrows the original protected-request error', async () => {
    let protectedFailure: AxiosError<unknown, unknown, unknown> | undefined;
    adapter.mockImplementation((config) => {
      if (config.url === '/api/user/auth/refresh')
        return Promise.reject(new Error('refresh offline'));
      protectedFailure = unauthorized(config);
      return Promise.reject(protectedFailure);
    });
    const { client, auth } = await loadClient();
    auth.applyAuthBundle(bundle);
    const request = client.API.get('/protected');

    await expect(request).rejects.toBeInstanceOf(AxiosError);
    await expect(request).rejects.toBe(protectedFailure);
    expect(auth.getAuthBundle()).toBeNull();
    expect(notifyError).toHaveBeenCalledExactlyOnceWith(protectedFailure);
  });

  it.each([
    { singleUseAuthorization: true },
    { headers: { 'X-Security-Proof': 'single-proof' } },
  ])(
    'refreshes before consuming a one-time authorization and never replays a 401 (%j)',
    async (proofConfig) => {
      const requests: RequestConfig[] = [];
      let proofFailure: AxiosError<unknown, unknown, unknown> | undefined;
      adapter.mockImplementation((config) => {
        requests.push(config);
        if (config.url === '/api/user/auth/refresh')
          return Promise.resolve(reply(config, { data: bundle }));
        proofFailure = unauthorized(config);
        return Promise.reject(proofFailure);
      });
      const { client } = await loadClient();
      const request = client.API.post(
        '/consume-once',
        { operation: 'confirm' },
        proofConfig,
      );

      await expect(request).rejects.toBeInstanceOf(AxiosError);
      await expect(request).rejects.toBe(proofFailure);
      expect(requests.map((config) => config.url)).toEqual([
        '/api/user/auth/refresh',
        '/consume-once',
      ]);
      expect(requests[1]?.skipAuthRefresh).toBe(true);
      expect(requests[1]?.headers.get('Authorization')).toBe(
        'Bearer old-access',
      );
      if ('headers' in proofConfig) {
        expect(requests[1]?.headers.get('X-Security-Proof')).toBe(
          'single-proof',
        );
      }
      expect(notifyError).toHaveBeenCalledExactlyOnceWith(proofFailure);
    },
  );

  it('does not send a one-time request when its preflight refresh fails', async () => {
    adapter.mockImplementation((config) =>
      Promise.reject(unauthorized(config)),
    );
    const { client } = await loadClient();

    await expect(
      client.API.post('/never-consumed', {}, { singleUseAuthorization: true }),
    ).rejects.toMatchObject({
      config: { url: '/never-consumed', skipAuthRefresh: true },
    });
    expect(adapter.mock.calls.map(([config]) => config.url)).toEqual([
      '/api/user/auth/refresh',
    ]);
    expect(notifyError).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'accepts only opted-in successful rotation for the active sid (%s)',
    async (matchingSid) => {
      const rotation = {
        access_token: 'rotated-access',
        session: {
          sid: matchingSid ? bundle.session.sid : 'different-session',
        },
      };
      adapter.mockImplementation((config) =>
        Promise.resolve(reply(config, { success: true, data: rotation })),
      );
      const { client, auth } = await loadClient();
      auth.applyAuthBundle(bundle);

      await client.API.post('/rotate', {}, { acceptAuthRotation: true });
      expect(auth.getAccessToken()).toBe(
        matchingSid ? 'rotated-access' : 'old-access',
      );
      expect(localStorage.getItem('user')).toBe(
        matchingSid ? JSON.stringify(bundle.user) : null,
      );
    },
  );
});
