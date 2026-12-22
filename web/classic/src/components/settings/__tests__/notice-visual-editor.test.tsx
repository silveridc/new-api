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
import DOMPurify from 'dompurify';
import { API } from '../../../helpers';
import NoticeRichContent, {
  noticeHtmlPolicy,
} from '../../common/NoticeRichContent';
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

it('inserts Semi UI components, previews them live, and preserves them when re-opened', async () => {
  render(<OtherSetting />);
  const dialog = await openEditor();
  await dialog.findByRole('heading', { level: 2, name: 'Release notes' });

  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.semi.banner' }),
  );
  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.semi.card' }),
  );
  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.semi.tag' }),
  );
  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.semi.button' }),
  );
  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.semi.divider' }),
  );

  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.modePreview' }),
  );
  const preview = screen
    .getByRole('dialog')
    .querySelector('.notice-visual-preview');
  expect(preview).not.toBeNull();
  expect(preview?.querySelector('.semi-banner')).not.toBeNull();
  expect(preview?.querySelector('.semi-card')).not.toBeNull();
  expect(preview?.querySelector('.semi-tag')).not.toBeNull();
  expect(preview?.querySelector('.semi-button')).not.toBeNull();
  expect(preview?.querySelector('.semi-divider')).not.toBeNull();

  fireEvent.click(
    dialog.getByRole('button', { name: 'noticeEditor.modeEdit' }),
  );
  fireEvent.click(dialog.getByRole('button', { name: '应用' }));

  const noticeField = screen.getByLabelText<HTMLTextAreaElement>('公告');
  expect(noticeField.value).toContain('data-semi-component="banner"');
  expect(noticeField.value).toContain('data-semi-component="card"');
  expect(noticeField.value).toContain('data-semi-component="tag"');
  expect(noticeField.value).toContain('data-semi-component="button"');
  expect(noticeField.value).toContain('data-semi-component="divider"');

  const reopened = await openEditor();
  expect(
    await reopened.findByText('noticeEditor.semi.bannerDefaultTitle'),
  ).toBeVisible();
  expect(
    reopened.getByDisplayValue('noticeEditor.semi.cardDefaultTitle'),
  ).toBeVisible();
  expect(reopened.getByText('noticeEditor.semi.cardDefaultBody')).toBeVisible();
});

it('hydrates Semi UI notice HTML safely while sanitizing unsafe attributes and protocols', () => {
  const dirty =
    '<div data-semi-component="banner" data-semi-type="warning" data-semi-anim="fade-up" data-evil="1"><p>Warning body</p><img src="/x.png" alt="x" /></div>';
  const clean = DOMPurify.sanitize(dirty, noticeHtmlPolicy);
  expect(clean).toContain('data-semi-component="banner"');
  expect(clean).toContain('data-semi-type="warning"');
  expect(clean).toContain('data-semi-anim="fade-up"');
  expect(clean).not.toContain('data-evil');
  expect(clean).not.toContain('<img');

  const html = [
    '<div data-semi-component="banner" data-semi-type="success" data-semi-anim="fade-up" data-semi-title="Released"><p>All good</p></div>',
    '<div data-semi-component="card" data-semi-anim="bogus" data-semi-title="Details"><p><span data-semi-component="tag" data-semi-color="green" data-semi-variant="solid" data-semi-anim="shine">v2.0</span></p></div>',
    '<p><a data-semi-component="button" data-semi-type="primary" data-semi-theme="solid" data-semi-anim="pulse" href="https://example.com">Docs</a><a data-semi-component="button" href="javascript:alert(1)">BadLink</a></p>',
    '<hr data-semi-component="divider" data-semi-text="More" />',
  ].join('');

  const { container, unmount } = render(<NoticeRichContent html={html} />);
  expect(container.querySelector('.semi-banner-success')).not.toBeNull();
  expect(container.querySelector('.semi-banner')).toHaveClass(
    'notice-semi-anim-fade-up',
  );
  const card = container.querySelector('.semi-card');
  expect(card).not.toBeNull();
  expect(card).not.toHaveClass('notice-semi-anim-bogus');
  expect(container.querySelector('.semi-tag')).toHaveTextContent('v2.0');
  expect(container.querySelector('.semi-tag')).toHaveClass(
    'notice-semi-anim-shine',
  );
  expect(container.querySelector('.semi-divider')).toHaveTextContent('More');

  const safeLink = container.querySelector('a.semi-button');
  expect(safeLink).toHaveAttribute('href', 'https://example.com');
  expect(safeLink).toHaveAttribute('target', '_blank');
  expect(safeLink).toHaveAttribute('rel', 'noopener noreferrer');
  expect(safeLink).toHaveClass('notice-semi-anim-pulse');

  const blockedButton = container.querySelector('button.semi-button');
  expect(blockedButton).toBeDisabled();
  expect(blockedButton).toHaveTextContent('BadLink');
  unmount();

  const { container: legacyContainer } = render(
    <NoticeRichContent html='<p><strong>Plain HTML</strong></p>' />,
  );
  expect(legacyContainer.querySelector('strong')).toHaveTextContent(
    'Plain HTML',
  );
});
