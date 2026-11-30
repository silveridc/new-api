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

import type { IChartSpec } from '@visactor/vchart';

type DeclaredChartColor = Exclude<IChartSpec['color'], undefined | string[]>;
export type RuntimeChartColor = string[] | Partial<DeclaredChartColor>;

/**
 * VChart 1.8's runtime fills absent domain/range/type in BaseChart._transformSpecScale,
 * while its declaration marks them required. Keep this version-specific bridge
 * local instead of changing the existing chart colors or fabricating domains.
 */
export function chartColor(
  color: RuntimeChartColor,
): NonNullable<IChartSpec['color']> {
  return color as NonNullable<IChartSpec['color']>;
}
