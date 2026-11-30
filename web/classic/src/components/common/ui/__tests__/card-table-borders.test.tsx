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

import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import '../../../../i18n/i18n';
import CardTable from '../CardTable';

beforeEach(() => {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query === '(max-width: 767px)',
  }));
});

it('uses solid row separators in mobile data cards', () => {
  render(
    <CardTable
      columns={[
        { key: 'name', dataIndex: 'name', title: 'Name' },
        { key: 'status', dataIndex: 'status', title: 'Status' },
      ]}
      dataSource={[{ key: 'channel-1', name: 'Primary', status: 'Enabled' }]}
    />,
  );
  for (const title of ['Name', 'Status']) {
    expect(screen.getByText(title).parentElement).toHaveClass('border-solid');
    expect(screen.getByText(title).parentElement).not.toHaveClass(
      'border-dashed',
    );
  }
  expect(screen.getByText('Primary')).toBeVisible();
});

it('uses the same solid separators while mobile cards are loading', () => {
  const view = render(
    <CardTable
      columns={[{ key: 'name', dataIndex: 'name', title: 'Name' }]}
      dataSource={[]}
      loading
    />,
  );
  const separators = view.container.querySelectorAll('.border-b');
  expect(separators).toHaveLength(3);
  for (const separator of separators) {
    expect(separator).toHaveClass('border-solid');
    expect(separator).not.toHaveClass('border-dashed');
  }
});
