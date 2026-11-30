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
import type { AxiosAdapter } from 'axios';
import { AxiosHeaders } from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { API } from '../../../../helpers';
import i18n from '../../../../i18n/i18n';
import SettingsPaymentGatewayWaffo from '../SettingsPaymentGatewayWaffo';

const originalAdapter = API.defaults.adapter;
let updates: unknown[];

const adapter: AxiosAdapter = (config) => {
  const body: unknown =
    typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
  updates.push(body);
  return Promise.resolve({
    data: { success: true },
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  });
};

beforeEach(async () => {
  await i18n.changeLanguage('zh');
  updates = [];
  API.defaults.adapter = adapter;
  vi.stubGlobal(
    'ResizeObserver',
    class implements ResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
});

afterEach(async () => {
  API.defaults.adapter = originalAdapter;
  await act(() => Promise.resolve().then(() => Toast.destroyAll()));
  vi.unstubAllGlobals();
});

test.each([
  {
    name: 'Card',
    payMethodType: 'CREDITCARD,DEBITCARD',
    payMethodName: '',
  },
  { name: 'Hosted checkout' },
])(
  'saving a stored Waffo method with omitted optional fields preserves $name unchanged',
  async (method) => {
    const methods = [
      method,
      {
        name: 'Apple Pay',
        icon: '/pay-apple.png',
        payMethodType: 'APPLEPAY',
        payMethodName: 'APPLEPAY',
        merchantLabel: 'Existing metadata',
      },
    ];
    const refresh = vi.fn();
    render(
      <SettingsPaymentGatewayWaffo
        options={{ WaffoPayMethods: JSON.stringify(methods) }}
        refresh={refresh}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: i18n.t('更新 Waffo 设置') }),
    );

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(updates).toContainEqual({
      key: 'WaffoPayMethods',
      value: JSON.stringify(methods),
    });
    expect(screen.getByRole('grid')).toHaveTextContent(method.name);
  },
);
