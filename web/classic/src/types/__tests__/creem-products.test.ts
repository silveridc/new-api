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

import { expect, test } from 'vitest';
import { isCreemProduct, readDomainList } from '../users-payments';

test('reading wallet Creem products without currency preserves the product object without injecting USD', () => {
  const product = {
    productId: 'prod_usd_pack',
    name: 'USD pack',
    price: 10,
    quota: 1000000,
    merchantLabel: 'Existing metadata',
  };
  const products = [product];

  const parsedProducts = readDomainList(products, isCreemProduct);

  expect(parsedProducts).toBe(products);
  expect(parsedProducts[0]).toBe(product);
  expect(parsedProducts[0]).not.toHaveProperty('currency');
});

test.each(['USD', 'EUR'])(
  'reading a wallet Creem product with explicit %s currency preserves it',
  (currency) => {
    const product = {
      productId: 'prod_currency_pack',
      name: 'Currency pack',
      price: 10,
      quota: 1000000,
      currency,
    };

    expect(readDomainList([product], isCreemProduct)).toEqual([product]);
  },
);

test('reading a wallet Creem product with non-string currency still rejects the malformed product', () => {
  const product = {
    productId: 'prod_invalid_pack',
    name: 'Invalid pack',
    price: 10,
    quota: 1000000,
    currency: 1,
  };

  expect(() => readDomainList([product], isCreemProduct)).toThrow(
    'Invalid API list',
  );
});
