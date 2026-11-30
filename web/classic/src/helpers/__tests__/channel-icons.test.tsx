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

import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getChannelIcon } from '../render';

describe('channel provider icons', () => {
  it.each([
    { type: 58, name: 'Advanced Custom' },
    { type: 59, name: 'Sub2API' },
    { type: 60, name: 'New API' },
    { type: 61, name: 'Task Plugin' },
    { type: 62, name: 'vLLM' },
    { type: 63, name: 'SGLang' },
  ])(
    'renders a visible 14px icon for $name in channel selectors and lists',
    ({ type }) => {
      const { container } = render(getChannelIcon(type));
      const icon = container.querySelector('svg, img');
      expect(icon).toBeVisible();
      expect(icon).toHaveAttribute('width', '14');
      expect(icon).toHaveAttribute('height', '14');
    },
  );

  it('keeps unknown channel types without a provider logo', () => {
    expect(getChannelIcon(-1)).toBeNull();
  });
});
