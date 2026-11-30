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

import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AxiosHeaders } from 'axios';
import { API } from '../../../helpers';
import OtherSetting from '../OtherSetting';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../../helpers', () => ({
  API: { get: vi.fn(), put: vi.fn() },
  showError: vi.fn(),
  showSuccess: vi.fn(),
  timestamp2string: vi.fn(),
}));
vi.mock('../../../helpers/api-client', () => ({ API }));
vi.mock('../../common/SystemUpdateDialog', () => ({ default: () => null }));
vi.mock('../../../hooks/common/useSystemUpdate', () => ({
  useSystemUpdate: () => ({ checking: false }),
}));

const source =
  '## Release notes\n\n**Important**\n\n<img src="/example.png" alt="Screenshot">';

afterEach(() => vi.unstubAllGlobals());

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const response = {
    status: 200,
    statusText: 'OK',
    headers: {},
    config: { headers: new AxiosHeaders() },
  };
  vi.mocked(API.get).mockResolvedValue({
    ...response,
    data: { success: true, data: [{ key: 'Notice', value: source }] },
  });
  vi.mocked(API.put).mockResolvedValue({
    ...response,
    data: { success: true },
  });
});

async function openEditor() {
  const open = screen.getByRole('button', { name: '可视化编辑' });
  await waitFor(() => expect(open).toBeEnabled());
  fireEvent.click(open);
  return within(await screen.findByRole('dialog'));
}

it('loads Markdown and leaves the exact source unchanged when cancelled', async () => {
  render(<OtherSetting />);
  const dialog = await openEditor();
  expect(
    await dialog.findByRole('heading', { level: 2, name: 'Release notes' }),
  ).toBeVisible();
  expect(dialog.getByText('Important').tagName).toBe('STRONG');
  expect(
    dialog.queryByRole('img', { name: 'Screenshot' }),
  ).not.toBeInTheDocument();
  expect(dialog.getByRole('button', { name: '应用' })).toBeDisabled();
  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.heading3' }),
  );
  expect(
    dialog.getByRole('heading', { level: 3, name: 'Release notes' }),
  ).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: '取消' }));
  expect(screen.getByLabelText('公告')).toHaveValue(source);
  expect(API.put).not.toHaveBeenCalled();
});

it('applies supported formatting to the source field and saves only on request', async () => {
  render(<OtherSetting />);
  const dialog = await openEditor();
  await dialog.findByRole('heading', { level: 2, name: 'Release notes' });
  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.heading3' }),
  );
  fireEvent.click(dialog.getByRole('button', { name: '应用' }));

  const html = '<h3>Release notes</h3><p><strong>Important</strong></p>';
  expect(screen.getByLabelText('公告')).toHaveValue(html);
  expect(API.put).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '设置公告' }));
  await waitFor(() =>
    expect(API.put).toHaveBeenCalledExactlyOnceWith('/api/option/', {
      key: 'Notice',
      value: html,
    }),
  );
});
