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

import { Toast } from '@douyinfe/semi-ui';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';
import { AxiosHeaders } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { API } from '../../../../helpers';
import i18n from '../../../../i18n/i18n';
import type {
  SettingsMutationResponse,
  SettingsOptionMap,
} from '../../../../types/settings-pages';
import SettingsLog from '../SettingsLog';

const originalAdapter = API.defaults.adapter;
let updates: unknown[];
let updateResult: SettingsMutationResponse;

const adapter: AxiosAdapter = (
  config: InternalAxiosRequestConfig<unknown, unknown>,
): Promise<AxiosResponse<unknown, unknown, object, unknown>> => {
  if (config.method === 'put') {
    const body: unknown =
      typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    updates.push(body);
  }
  return Promise.resolve({
    data:
      config.method === 'put' ? updateResult : { success: true, data: null },
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  });
};

afterEach(async () => {
  API.defaults.adapter = originalAdapter;
  await act(() =>
    Promise.resolve().then(() => {
      Toast.destroyAll();
    }),
  );
});

beforeEach(async () => {
  await i18n.changeLanguage('en');
  updates = [];
  updateResult = { success: true };
  API.defaults.adapter = adapter;
});

test.each([false, true])(
  'changing Sentry reporting from %s saves only that option as a string',
  async (enabled) => {
    const refresh = vi.fn();
    const options: SettingsOptionMap = {
      LogConsumeEnabled: true,
      RecordIpLogEnabled: false,
    };
    if (enabled) options.SentryChannelErrorsEnabled = true;
    render(<SettingsLog options={options} refresh={refresh} />);

    fireEvent.click(
      screen.getByRole('switch', {
        name: i18n.t('向 Sentry 报告渠道错误'),
        checked: enabled,
      }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: i18n.t('保存日志设置') }),
    );

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(updates).toEqual([
      { key: 'SentryChannelErrorsEnabled', value: String(!enabled) },
    ]);
  },
);

test('a rejected Sentry option update shows the error without refreshing', async () => {
  updateResult = {
    success: false,
    message: 'Channel reporting update rejected',
  };
  const refresh = vi.fn();
  render(<SettingsLog options={{}} refresh={refresh} />);
  fireEvent.click(
    screen.getByRole('switch', { name: i18n.t('向 Sentry 报告渠道错误') }),
  );
  fireEvent.click(screen.getByRole('button', { name: i18n.t('保存日志设置') }));

  expect(
    await screen.findByText(/Channel reporting update rejected/),
  ).toBeInTheDocument();
  expect(refresh).not.toHaveBeenCalled();
});
