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

import React from 'react';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Toast } from '@douyinfe/semi-ui';
import { API } from '../../../helpers/api';
import { clearAuth, getAuthBundle } from '../../../helpers/authSession';
import type { AuthUser } from '../../../types/auth';
import TwoFAVerification from '../TwoFAVerification';

type TestAdapter = (
  config: InternalAxiosRequestConfig<unknown>,
) => Promise<AxiosResponse<unknown>>;
const originalAdapter = API.defaults.adapter;
const i18n = createInstance();
const bundle = {
  access_token: 'verified-access',
  user: { id: 7, username: 'verified-user' },
  session: { sid: 'verified-session' },
};
let adapter = vi.fn<TestAdapter>();

beforeAll(async () => {
  await i18n
    .use(initReactI18next)
    .init({ lng: 'en', resources: {}, fallbackLng: false });
});

beforeEach(() => {
  clearAuth();
  adapter = vi.fn<TestAdapter>((config) =>
    Promise.resolve({
      config,
      data: { success: true, data: bundle },
      status: 200,
      statusText: 'OK',
      headers: {},
    }),
  );
  API.defaults.adapter = adapter;
});

afterEach(async () => {
  API.defaults.adapter = originalAdapter;
  clearAuth();
  await act(() => {
    Toast.destroyAll();
    return Promise.resolve();
  });
});

function renderVerification(onSuccess = vi.fn<(user: AuthUser) => void>()) {
  render(
    <I18nextProvider i18n={i18n}>
      <TwoFAVerification
        flowToken='challenge-once'
        isModal
        onSuccess={onSuccess}
      />
    </I18nextProvider>,
  );
  return onSuccess;
}

describe('Classic two-factor login', () => {
  it('submits the six-digit authenticator code with the existing challenge and applies only a valid auth bundle', async () => {
    const onSuccess = renderVerification();
    fireEvent.change(screen.getByPlaceholderText('请输入6位验证码'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: '验证并登录' }));
    await waitFor(() =>
      expect(onSuccess).toHaveBeenCalledExactlyOnceWith(bundle.user),
    );
    const request = adapter.mock.calls[0]?.[0];
    expect(request?.url).toBe('/api/user/login/verify');
    if (typeof request?.data !== 'string')
      throw new Error('Expected verification JSON body');
    const body: unknown = JSON.parse(request.data);
    expect(body).toEqual({
      flow_token: 'challenge-once',
      method: '2fa',
      code: '123456',
    });
    expect(getAuthBundle()).toEqual(bundle);
  });

  it('does not submit malformed authenticator input', async () => {
    renderVerification();
    await act(() => {
      fireEvent.change(screen.getByPlaceholderText('请输入6位验证码'), {
        target: { value: '12x456' },
      });
      fireEvent.click(screen.getByRole('button', { name: '验证并登录' }));
      return Promise.resolve();
    });
    expect(adapter).not.toHaveBeenCalled();
    expect(getAuthBundle()).toBeNull();
  });

  it('normalizes a formatted backup code for the same verification endpoint', async () => {
    const onSuccess = renderVerification();
    fireEvent.click(screen.getByRole('button', { name: '使用备用码' }));
    fireEvent.change(screen.getByPlaceholderText('请输入8位备用码'), {
      target: { value: 'AB12-CD34' },
    });
    fireEvent.click(screen.getByRole('button', { name: '验证并登录' }));
    await waitFor(() =>
      expect(onSuccess).toHaveBeenCalledExactlyOnceWith(bundle.user),
    );
    const request = adapter.mock.calls[0]?.[0];
    if (typeof request?.data !== 'string')
      throw new Error('Expected verification JSON body');
    const body: unknown = JSON.parse(request.data);
    expect(body).toEqual({
      flow_token: 'challenge-once',
      method: '2fa',
      code: 'AB12CD34',
    });
  });

  it('does not promote a malformed successful verification response to an authenticated session', async () => {
    adapter.mockImplementation((config) =>
      Promise.resolve({
        config,
        data: { success: true, data: { user: { id: 7 } } },
        status: 200,
        statusText: 'OK',
        headers: {},
      }),
    );
    const onSuccess = renderVerification();
    fireEvent.change(screen.getByPlaceholderText('请输入6位验证码'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: '验证并登录' }));
    await waitFor(() => expect(adapter).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '验证并登录' }),
      ).not.toBeDisabled(),
    );
    expect(onSuccess).not.toHaveBeenCalled();
    expect(getAuthBundle()).toBeNull();
  });
});
