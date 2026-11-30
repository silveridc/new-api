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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { refreshPost } = vi.hoisted(() => ({
  refreshPost: vi.fn<(...args: unknown[]) => Promise<{ data: unknown }>>(),
}));

vi.mock('axios', () => ({
  default: { create: () => ({ post: refreshPost }) },
}));

const HINT = 'new_api_has_session';
const bundle = {
  access_token: 'token-1',
  user: { id: 1, role: 100 },
  session: { sid: 'session-1' },
};

const loadAuthSession = async () => {
  vi.resetModules();
  return import('../authSession');
};

const setHint = (value: string): void => {
  document.cookie = `${HINT}=${value}; Path=/`;
};

describe('restoreAuthentication', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setHint('1');
    refreshPost.mockReset();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    document.cookie = `${HINT}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  });

  it('resumes the session before the first paint when the hint is present', async () => {
    refreshPost.mockResolvedValue({ data: { data: bundle } });
    const { restoreAuthentication, getCommonAuthHeaders } =
      await loadAuthSession();

    await restoreAuthentication();

    expect(refreshPost).toHaveBeenCalledTimes(1);
    expect(getCommonAuthHeaders()).toEqual({ Authorization: 'Bearer token-1' });
  });

  it('skips the doomed request for anonymous visitors', async () => {
    document.cookie = `${HINT}=; Path=/; Max-Age=0`;
    const { restoreAuthentication, getCommonAuthHeaders } =
      await loadAuthSession();

    await expect(restoreAuthentication()).resolves.toBeNull();

    expect(refreshPost).not.toHaveBeenCalled();
    expect(getCommonAuthHeaders()).toEqual({});
  });

  it('restores only once per page load', async () => {
    refreshPost.mockResolvedValue({ data: { data: bundle } });
    const { restoreAuthentication } = await loadAuthSession();

    await restoreAuthentication();
    await restoreAuthentication();

    expect(refreshPost).toHaveBeenCalledTimes(1);
  });

  it('resolves instead of blocking render when the refresh fails', async () => {
    refreshPost.mockRejectedValue(
      Object.assign(new Error('gone'), { response: { status: 401 } }),
    );
    const { restoreAuthentication, getCommonAuthHeaders } =
      await loadAuthSession();

    await expect(restoreAuthentication()).resolves.toBeNull();

    expect(getCommonAuthHeaders()).toEqual({});
  });

  it('renders after five seconds while a pending refresh can still finish', async () => {
    let finishRefresh!: (response: { data: unknown }) => void;
    refreshPost.mockReturnValue(
      new Promise((resolve) => {
        finishRefresh = resolve;
      }),
    );
    const { restoreAuthentication, getAuthBundle, refreshAuthentication } =
      await loadAuthSession();
    const restored = restoreAuthentication();
    const settled = vi.fn();
    void restored.then(settled);

    await vi.advanceTimersByTimeAsync(4999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(restored).resolves.toBeNull();
    expect(getAuthBundle()).toBeNull();

    finishRefresh({ data: { data: bundle } });
    await expect(refreshAuthentication()).resolves.toEqual(bundle);
    expect(refreshPost).toHaveBeenCalledTimes(1);
    expect(getAuthBundle()).toEqual(bundle);
  });
});

describe('authentication bundle boundary', () => {
  beforeEach(() => {
    refreshPost.mockReset();
  });

  it('accepts only the existing minimal checked core without inventing profile validation', async () => {
    const { applyAuthBundle, getAuthBundle, getAuthUser } =
      await loadAuthSession();
    const minimal = {
      access_token: 'minimal-token',
      user: { id: 2, role: { unchecked: true } },
      session: { sid: '' },
      access_expires_at: 'not-yet-normalized',
    };

    expect(applyAuthBundle(minimal)).toBe(minimal.user);
    expect(getAuthBundle()).toBe(minimal);
    expect(getAuthUser({ username: 'legacy-no-id' })).toEqual({
      username: 'legacy-no-id',
    });
    expect(getAuthUser({ user: { setting: false } })).toEqual({
      setting: false,
    });
    expect(getAuthUser(null)).toBeNull();
  });

  it.each([
    { access_token: '', user: { id: 1 }, session: { sid: 's' } },
    { access_token: 't', user: { id: '1' }, session: { sid: 's' } },
    { access_token: 't', user: { id: 1.5 }, session: { sid: 's' } },
    { access_token: 't', user: { id: 1 }, session: { sid: 1 } },
  ])(
    'rejects an invalid checked core while keeping the current bundle',
    async (invalid) => {
      const { applyAuthBundle, getAuthBundle } = await loadAuthSession();
      applyAuthBundle(bundle);

      expect(applyAuthBundle(invalid)).toBeNull();
      expect(getAuthBundle()).toBe(bundle);
    },
  );

  it('rotates only the active sid and preserves unvalidated optional rotation fields', async () => {
    const { applyAuthBundle, applyAuthRotation, getAuthBundle } =
      await loadAuthSession();
    applyAuthBundle(bundle);

    expect(
      applyAuthRotation({ access_token: 'other', session: { sid: 'other' } }),
    ).toBeNull();
    expect(getAuthBundle()).toBe(bundle);
    expect(
      applyAuthRotation({
        access_token: '',
        token_type: 42,
        access_expires_at: null,
        session: { sid: 'session-1', metadata: false },
      }),
    ).toBe(bundle.user);
    expect(getAuthBundle()).toMatchObject({
      access_token: '',
      token_type: 42,
      access_expires_at: null,
      session: { sid: 'session-1', metadata: false },
    });
  });

  it('sends one refresh for concurrent callers and forwards the active sid', async () => {
    let finishRefresh!: (response: { data: unknown }) => void;
    refreshPost.mockReturnValue(
      new Promise((resolve) => {
        finishRefresh = resolve;
      }),
    );
    const { applyAuthBundle, refreshAuthentication } = await loadAuthSession();
    applyAuthBundle(bundle);

    const first = refreshAuthentication();
    const second = refreshAuthentication();
    finishRefresh({ data: { data: { ...bundle, access_token: 'token-2' } } });

    await expect(Promise.all([first, second])).resolves.toEqual([
      { ...bundle, access_token: 'token-2' },
      { ...bundle, access_token: 'token-2' },
    ]);
    expect(refreshPost).toHaveBeenCalledTimes(1);
    expect(refreshPost).toHaveBeenCalledWith(
      '/api/user/auth/refresh',
      undefined,
      {
        headers: { 'X-Auth-Session': 'session-1' },
      },
    );
  });

  it.each([401, 503])(
    'preserves rejection identity and clears only an unauthorized refresh (%s)',
    async (status) => {
      const error = Object.assign(new Error('refresh failed'), {
        response: { status },
      });
      refreshPost.mockRejectedValue(error);
      const { applyAuthBundle, refreshAuthentication, getAuthBundle } =
        await loadAuthSession();
      applyAuthBundle(bundle);

      await expect(refreshAuthentication()).rejects.toBe(error);
      expect(getAuthBundle()).toBe(status === 401 ? null : bundle);
    },
  );

  it('rejects an invalid refresh body without clearing an existing valid session', async () => {
    refreshPost.mockResolvedValue({
      data: { data: { access_token: 'missing-user' } },
    });
    const { applyAuthBundle, refreshAuthentication, getAuthBundle } =
      await loadAuthSession();
    applyAuthBundle(bundle);

    await expect(refreshAuthentication()).rejects.toThrow(
      'Invalid authentication response',
    );
    expect(getAuthBundle()).toBe(bundle);
  });

  it('keeps the existing token when proactive refresh fails and clears it after a rejected logout', async () => {
    refreshPost.mockRejectedValue(new Error('offline'));
    const { applyAuthBundle, ensureAuthHeaders, logout, getAuthBundle } =
      await loadAuthSession();
    applyAuthBundle({ ...bundle, access_expires_at: 1 });

    await expect(ensureAuthHeaders()).resolves.toEqual({
      Authorization: 'Bearer token-1',
    });
    await expect(logout()).rejects.toThrow('offline');
    expect(getAuthBundle()).toBeNull();
  });
});
