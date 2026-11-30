/*
Copyright (C) 2023-2026 QuantumNous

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
import { expect, test } from 'vitest'

import type { LogOtherData } from '../../types'
import { getLogChannelRatio, getLogCostBreakdown } from '../format'

test.each([
  {
    other: { group_ratio: 2, user_group_ratio: 0.5 },
    ratio: 0.5,
    original: 10000,
  },
  { other: { group_ratio: 2, user_group_ratio: -1 }, ratio: 2, original: 2500 },
  { other: { group_ratio: 2, user_group_ratio: 0 }, ratio: 0, original: null },
  { other: {}, ratio: null, original: null },
  { other: { group_ratio: Number.NaN }, ratio: null, original: null },
  {
    other: { group_ratio: Number.MIN_VALUE },
    ratio: Number.MIN_VALUE,
    original: null,
  },
])(
  'derives a bounded estimate only from valid historical group ratios: $other',
  ({ other, ratio, original }) => {
    expect(getLogCostBreakdown(2, 5000, other)).toEqual({
      groupRatio: ratio,
      originalQuota: original,
    })
  }
)

test('uses the recorded grouped charge for tiered and fixed-price logs instead of repricing them', () => {
  expect(
    getLogCostBreakdown(2, 5000, {
      group_ratio: 0.5,
      billing_mode: 'tiered_expr',
      fixed_price: 7,
    })
  ).toEqual({ groupRatio: 0.5, originalQuota: 10000 })
})

test('preserves an explicit free fixed price without turning a zero group into a paid group', () => {
  expect(getLogCostBreakdown(2, 0, { group_ratio: 1, fixed_price: 0 })).toEqual(
    { groupRatio: 1, originalQuota: 0 }
  )
  expect(getLogCostBreakdown(2, 0, { group_ratio: 0, fixed_price: 5 })).toEqual(
    { groupRatio: 0, originalQuota: null }
  )
})

test.each([undefined, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, '0.5'])(
  'does not manufacture channel snapshots from invalid or missing values: %s',
  (channelRatio) => {
    const other = {
      admin_info: { channel_ratio: channelRatio },
      group_ratio: 1,
      upstream_ratio: 2,
    } as unknown as LogOtherData
    expect(getLogChannelRatio(other)).toBeNull()
  }
)

test('reads only the recorded channel multiplier', () => {
  expect(getLogChannelRatio({ admin_info: { channel_ratio: 0.5 } })).toBe(0.5)
  expect(getLogChannelRatio(null)).toBeNull()
})
