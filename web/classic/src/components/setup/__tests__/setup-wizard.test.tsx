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
import axios from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Toast } from '@douyinfe/semi-ui';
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
import SetupWizard from '../SetupWizard';
import { API } from '../../../helpers/api';

type TestAdapter = (
  config: InternalAxiosRequestConfig<unknown>,
) => Promise<AxiosResponse<unknown>>;
const i18n = createInstance();
const originalAdapter = API.defaults.adapter;
let adapter = vi.fn<TestAdapter>();
let rootInitialized = false;
let submissionReply: unknown = { success: false, message: 'Setup not saved' };

beforeAll(async () => {
  await i18n
    .use(initReactI18next)
    .init({ lng: 'en', resources: {}, fallbackLng: false });
});

beforeEach(() => {
  rootInitialized = false;
  submissionReply = { success: false, message: 'Setup not saved' };
  adapter = vi.fn<TestAdapter>((config) =>
    Promise.resolve({
      config,
      data:
        config.method === 'get'
          ? {
              success: true,
              data: {
                status: false,
                root_init: rootInitialized,
                database_type: 'sqlite',
              },
            }
          : submissionReply,
      status: 200,
      statusText: 'OK',
      headers: {},
    }),
  );
  API.defaults.adapter = adapter;
});

afterEach(async () => {
  API.defaults.adapter = originalAdapter;
  vi.unstubAllGlobals();
  vi.useRealTimers();
  await act(() => {
    Toast.destroyAll();
    return Promise.resolve();
  });
});

function renderWizard() {
  return render(
    <I18nextProvider i18n={i18n}>
      <SetupWizard />
    </I18nextProvider>,
  );
}

async function completeAdminStep(): Promise<void> {
  await screen.findByText('数据库警告');
  fireEvent.click(screen.getByRole('button', { name: '下一步' }));
  fireEvent.change(screen.getByPlaceholderText('请输入管理员用户名'), {
    target: { value: 'site-admin' },
  });
  fireEvent.change(screen.getByPlaceholderText('请输入管理员密码'), {
    target: { value: 'fixture-only-password' },
  });
  fireEvent.change(screen.getByPlaceholderText('请确认管理员密码'), {
    target: { value: 'fixture-only-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: '下一步' }));
  await screen.findByRole('radio', { name: /对外运营模式/ });
}

describe('Classic system setup', () => {
  it('keeps administrator inputs across back navigation and does not advance an incomplete account', async () => {
    renderWizard();
    await screen.findByText('数据库警告');
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    await act(() => {
      fireEvent.change(screen.getByPlaceholderText('请输入管理员用户名'), {
        target: { value: 'site-admin' },
      });
      fireEvent.click(screen.getByRole('button', { name: '下一步' }));
      return Promise.resolve();
    });
    expect(screen.getByPlaceholderText('请输入管理员密码')).toBeVisible();
    expect(
      screen.queryByRole('radio', { name: /自用模式/ }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '上一步' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect(screen.getByPlaceholderText('请输入管理员用户名')).toHaveValue(
      'site-admin',
    );
    expect(
      adapter.mock.calls.filter(([config]) => config.method === 'post'),
    ).toHaveLength(0);
  });

  it.each([
    ['对外运营模式', false, false],
    ['自用模式', true, false],
    ['演示站点模式', false, true],
  ])(
    'submits %s mode with backend flags and retained account fields, excluding UI-only usageMode',
    async (label, selfUse, demo) => {
      renderWizard();
      await completeAdminStep();
      fireEvent.click(screen.getByRole('radio', { name: new RegExp(label) }));
      fireEvent.click(screen.getByRole('button', { name: '下一步' }));
      expect(screen.getByText('site-admin')).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: /初始化系统/ }));
      await waitFor(() =>
        expect(
          adapter.mock.calls.filter(([config]) => config.method === 'post'),
        ).toHaveLength(1),
      );
      const request = adapter.mock.calls.find(
        ([config]) => config.method === 'post',
      )?.[0];
      expect(request?.url).toBe('/api/setup');
      if (typeof request?.data !== 'string')
        throw new Error('Expected setup JSON body');
      const body: unknown = JSON.parse(request.data);
      expect(body).toEqual({
        username: 'site-admin',
        password: 'fixture-only-password',
        confirmPassword: 'fixture-only-password',
        SelfUseModeEnabled: selfUse,
        DemoSiteEnabled: demo,
      });
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: /初始化系统/ }),
        ).not.toBeDisabled(),
      );
    },
  );

  it('reloads the site only after the server confirms setup succeeded', async () => {
    submissionReply = { success: true };
    const reload = vi.fn<() => void>();
    const browserLocation = window.location;
    vi.stubGlobal(
      'window',
      new Proxy(window, {
        get(target, property): unknown {
          if (property === 'location')
            return {
              get origin() {
                return browserLocation.origin;
              },
              get href() {
                return browserLocation.href;
              },
              get pathname() {
                return browserLocation.pathname;
              },
              get search() {
                return browserLocation.search;
              },
              get hash() {
                return browserLocation.hash;
              },
              reload,
            };
          return Reflect.get(target, property);
        },
      }),
    );
    renderWizard();
    await completeAdminStep();
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    vi.useFakeTimers();
    await act(() => {
      fireEvent.click(screen.getByRole('button', { name: /初始化系统/ }));
      return Promise.resolve();
    });
    expect(
      adapter.mock.calls.filter(([config]) => config.method === 'post'),
    ).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps a failed submission retryable without logging the Axios config containing the administrator password', async () => {
    const loggedError = vi.spyOn(console, 'error');
    adapter.mockImplementation((config) => {
      if (config.method === 'post') {
        return Promise.reject(
          new axios.AxiosError('Network Error', 'ERR_NETWORK', config),
        );
      }
      return Promise.resolve({
        config,
        data: {
          success: true,
          data: { status: false, root_init: false, database_type: 'sqlite' },
        },
        status: 200,
        statusText: 'OK',
        headers: {},
      });
    });
    renderWizard();
    await completeAdminStep();
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    fireEvent.click(screen.getByRole('button', { name: /初始化系统/ }));
    await waitFor(() =>
      expect(
        adapter.mock.calls.filter(([config]) => config.method === 'post'),
      ).toHaveLength(1),
    );
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /初始化系统/ }),
      ).not.toBeDisabled(),
    );
    expect(
      loggedError.mock.calls
        .flat()
        .some((value: unknown) => axios.isAxiosError(value)),
    ).toBe(false);
  });

  it('allows an already initialized administrator to finish without entering a replacement password', async () => {
    rootInitialized = true;
    renderWizard();
    await screen.findByText('数据库警告');
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect(
      screen.getByText('管理员账号已经初始化过，请继续设置其他参数'),
    ).toBeVisible();
    expect(
      screen.queryByPlaceholderText('请输入管理员密码'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect(screen.getByRole('radio', { name: /对外运营模式/ })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));
    expect(screen.getByText('已初始化')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /初始化系统/ }));
    await waitFor(() =>
      expect(
        adapter.mock.calls.filter(([config]) => config.method === 'post'),
      ).toHaveLength(1),
    );
  });
});
