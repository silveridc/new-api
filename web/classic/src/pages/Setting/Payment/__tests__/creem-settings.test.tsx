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
import SettingsPaymentGatewayCreem from '../SettingsPaymentGatewayCreem';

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
  await i18n.changeLanguage('en');
  updates = [];
  API.defaults.adapter = adapter;
});

afterEach(async () => {
  API.defaults.adapter = originalAdapter;
  await act(() => Promise.resolve().then(() => Toast.destroyAll()));
});

test.each([
  { price: 10, quota: 1000000 },
  { price: '10', quota: '1000000' },
])(
  'loading and saving a Creem product without currency preserves its $price price and optional fields',
  async (amounts) => {
    const product = {
      productId: 'prod_usd_pack',
      name: 'USD pack',
      ...amounts,
      merchantLabel: 'Existing metadata',
    };
    const products = [
      product,
      {
        productId: 'prod_eur_pack',
        name: 'EUR pack',
        price: 20,
        quota: 2000000,
        currency: 'EUR',
      },
    ];
    const refresh = vi.fn();
    render(
      <SettingsPaymentGatewayCreem
        options={{ CreemProducts: JSON.stringify(products) }}
        refresh={refresh}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: i18n.t('更新 Creem 设置') }),
    );

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(updates).toContainEqual({
      key: 'CreemProducts',
      value: JSON.stringify(products),
    });
    expect(screen.getByRole('grid')).toHaveTextContent('USD pack');
    expect(screen.getByRole('gridcell', { name: '$10' })).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: '€20' })).toBeInTheDocument();
  },
);
