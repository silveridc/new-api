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
import {
  getLogChannelRatio,
  getLogCostBreakdown,
} from '../../../../helpers/log';

test.each([
  [{ group_ratio: 2, user_group_ratio: 0.5 }, 0.5, 10000],
  [{ group_ratio: 2, user_group_ratio: -1 }, 2, 2500],
  [{ group_ratio: 2, user_group_ratio: 0 }, 0, null],
  [{}, null, null],
  [{ group_ratio: Number.POSITIVE_INFINITY }, null, null],
])(
  'uses only the historical effective ratio, preserving zero and missing values: %j',
  (other, ratio, original) => {
    expect(getLogCostBreakdown(2, 5000, other)).toEqual({
      groupRatio: ratio,
      originalQuota: original,
    });
  },
);

test.each([
  [5, { group_ratio: 0.5 }],
  [6, { group_ratio: 0.5 }],
  [2, { group_ratio: 0.5, violation_fee: true }],
  [2, { group_ratio: 0.5, actual_quota: 10000, pre_consumed_quota: 5000 }],
])(
  'does not reinterpret errors, refunds, fees or task deltas as a full request: %s %j',
  (type, other) => {
    expect(getLogCostBreakdown(type, 5000, other)).toBeNull();
  },
);

test('uses final recorded spend for fixed/tiered billing rather than recalculating a price', () => {
  const metadata = {
    billing_mode: 'tiered_expr',
    fixed_price: 7,
    group_ratio: 0.5,
  };
  expect(getLogCostBreakdown(2, 5000, metadata)).toEqual({
    groupRatio: 0.5,
    originalQuota: 10000,
  });
});

test.each([
  undefined,
  null,
  0,
  -1,
  '0.5',
  Number.NaN,
  Number.POSITIVE_INFINITY,
])(
  'shows no channel multiplier for missing or invalid snapshots: %s',
  (ratio) => {
    const metadata = {
      admin_info: { channel_ratio: ratio },
      group_ratio: 1,
      upstream_ratio: 2,
    };
    expect(getLogChannelRatio(metadata)).toBeNull();
  },
);

test('reads a positive finite historical channel ratio without consulting configuration', () => {
  expect(getLogChannelRatio({ admin_info: { channel_ratio: 0.5 } })).toBe(0.5);
});
