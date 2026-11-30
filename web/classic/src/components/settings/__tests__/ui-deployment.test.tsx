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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { Toast } from '@douyinfe/semi-ui';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';

const { originalCanvas } = vi.hoisted(() => {
  const originalCanvas = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'getContext',
  );
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),
    }),
  });
  return { originalCanvas };
});
afterAll(() => {
  if (originalCanvas)
    Object.defineProperty(
      HTMLCanvasElement.prototype,
      'getContext',
      originalCanvas,
    );
});

import { API } from '../../../helpers/api';
import UIDeploymentSetting from '../UIDeploymentSetting';

import type { UIDeploymentSettings } from '../../../types/settings-components';
import type { InternalAxiosRequestConfig } from 'axios';

import { isSettingsRecord } from '../settingsData';

const originalAdapter = API.defaults.adapter;
const nginxConfig = 'server { root /var/www/new-api/web/default/dist; }\n';
let settings: UIDeploymentSettings;
let requests: InternalAxiosRequestConfig<unknown, { variant?: string }>[];
let saveSuccess: boolean;
let configText: string;
const assign = vi.fn();
const createObjectURL = vi.fn((_blob: Blob) => 'blob:nginx-config');
const errorToast = vi.fn(() => 'error-toast');

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'zh-CN',
    fallbackLng: 'zh-CN',
    resources: { 'zh-CN': { translation: {} } },
  });
});

beforeEach(() => {
  settings = {
    default_ui_variant: 'classic',
    saved_ui_variant: 'classic',
    next_ui_available: true,
    use_nginx: false,
  };
  requests = [];
  saveSuccess = true;
  configText = nginxConfig;
  assign.mockReset();
  createObjectURL.mockClear();
  API.defaults.adapter = (
    config: InternalAxiosRequestConfig<unknown, { variant?: string }>,
  ) => {
    requests.push(config);
    let data: unknown;
    if (config.url === '/api/ui-deployment/nginx-config') {
      data = configText;
    } else if (config.method === 'put') {
      const payload: unknown = JSON.parse(
        typeof config.data === 'string' ? config.data : 'null',
      );
      if (
        !isSettingsRecord(payload) ||
        (payload.default_ui_variant !== 'classic' &&
          payload.default_ui_variant !== 'next')
      )
        throw new TypeError('Invalid deployment save request');
      const variant = payload.default_ui_variant;
      data = {
        success: saveSuccess,
        message: saveSuccess
          ? ''
          : 'The new interface is not bundled in this build',
        data: {
          ...settings,
          default_ui_variant: variant,
          saved_ui_variant: variant,
        },
      };
    } else {
      data = { success: true, data: settings };
    }
    return Promise.resolve({
      data,
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    });
  };
  const location = { ...window.location, assign };
  vi.stubGlobal(
    'window',
    new Proxy(window, {
      get: (target, key): unknown =>
        key === 'location' ? location : Reflect.get(target, key),
    }),
  );
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL,
      revokeObjectURL: vi.fn(),
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.spyOn(Toast, 'success').mockImplementation(() => 'success-toast');
  errorToast.mockClear();
  vi.spyOn(Toast, 'error').mockImplementation(errorToast);
});

afterEach(() => {
  cleanup();
  API.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('saving a Go-served interface reloads the whole application at the root', async () => {
  render(<UIDeploymentSetting />);
  await screen.findByText('已打入当前二进制');
  fireEvent.click(screen.getByRole('radio', { name: '新版界面' }));
  expect(requests.filter((request) => request.method === 'put')).toHaveLength(
    0,
  );
  fireEvent.click(screen.getByRole('button', { name: '保存默认界面' }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith('/'));
  const save = requests.find((request) => request.method === 'put');
  expect(save).toBeDefined();
  expect(save?.url).toBe('/api/ui-deployment');
  expect(JSON.parse(String(save?.data))).toEqual({
    default_ui_variant: 'next',
  });
});

it('a refused save leaves the current application in place and keeps the draft', async () => {
  saveSuccess = false;
  render(<UIDeploymentSetting />);
  await screen.findByText('已打入当前二进制');
  fireEvent.click(screen.getByRole('radio', { name: '新版界面' }));
  fireEvent.click(screen.getByRole('button', { name: '保存默认界面' }));
  await waitFor(() => expect(errorToast).toHaveBeenCalled());
  expect(assign).not.toHaveBeenCalled();
  expect(screen.getByRole('radio', { name: '新版界面' })).toBeChecked();
  expect(screen.getByRole('button', { name: '保存默认界面' })).toBeEnabled();
});

it.each(['classic', 'next'])(
  'nginx target %s downloads a template without saving, including an unbundled new interface',
  async (target) => {
    settings.use_nginx = true;
    settings.next_ui_available = false;
    settings.saved_ui_variant = target === 'classic' ? 'next' : 'classic';
    render(<UIDeploymentSetting />);
    await screen.findByText('外部 nginx（USE_NGINX=true）');
    const radio = screen.getByRole('radio', {
      name: target === 'classic' ? '旧版界面' : '新版界面',
    });
    expect(radio).toBeEnabled();
    fireEvent.click(radio);
    expect(radio).toBeChecked();
    const save = screen.getByRole('button', { name: '保存默认界面' });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    fireEvent.click(screen.getByRole('button', { name: '下载 nginx 配置' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    expect(requests.filter((request) => request.method === 'put')).toHaveLength(
      0,
    );
    expect(
      requests.find((request) => request.url?.endsWith('/nginx-config'))
        ?.params,
    ).toEqual({ variant: target });
    expect(assign).not.toHaveBeenCalled();
    const file = createObjectURL.mock.calls[0][0];
    const text = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.addEventListener(
        'load',
        () => resolve(typeof reader.result === 'string' ? reader.result : ''),
        {
          once: true,
        },
      );
      reader.readAsText(file);
    });
    expect(text).toBe(nginxConfig);
    expect(
      screen.getByText(/应用下载的配置并 reload nginx 后才生效/),
    ).toBeVisible();
    expect(screen.queryByText(/只能使用旧版界面/)).not.toBeInTheDocument();
  },
);

it('a Go build without the new bundle disables that option and rejects saving it', async () => {
  settings.next_ui_available = false;
  settings.saved_ui_variant = 'next';
  render(<UIDeploymentSetting />);
  await screen.findByText(/当前二进制没有打包新版界面/);
  expect(screen.getByRole('radio', { name: '新版界面' })).toBeDisabled();
  const save = screen.getByRole('button', { name: '保存默认界面' });
  expect(save).toBeDisabled();
  fireEvent.click(save);
  expect(requests.filter((request) => request.method === 'put')).toHaveLength(
    0,
  );
  expect(
    screen.getByText(/当前二进制没有打包新版界面（web\/default\/dist）/),
  ).toBeVisible();
});

it('an empty nginx response reports failure without producing a configuration file', async () => {
  configText = '';
  render(<UIDeploymentSetting />);
  await screen.findByRole('radio', { name: '旧版界面' });
  fireEvent.click(screen.getByRole('button', { name: '下载 nginx 配置' }));
  await waitFor(() => expect(errorToast).toHaveBeenCalled());
  expect(createObjectURL).not.toHaveBeenCalled();
});
