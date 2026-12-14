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
*/

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { transport } from '../../../services/__tests__/http';
import MarketplacePanel from '../MarketplacePanel';
import TaskPluginsPanel from '../TaskPluginsPanel';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.spyOn(document, 'createRange').mockImplementation(() =>
    Object.assign(new Range(), { getBoundingClientRect: () => new DOMRect() }),
  );
});

afterEach(() => vi.unstubAllGlobals());

it('keeps toolbar and row actions compact while plugin changes require confirmation', async () => {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({ lng: 'en', resources: {} });
  transport.get.mockImplementation(({ url }) => {
    const data =
      url === '/api/plugin/task'
        ? [{ meta: { key: 'demo' }, enabled: true, source: 'factory' }]
        : [{ key: 'TaskPluginEnabled', value: 'true' }];
    return Promise.resolve({ data: { success: true, data } });
  });
  const user = userEvent.setup();
  render(
    <I18nextProvider i18n={i18n}>
      <TaskPluginsPanel />
    </I18nextProvider>,
  );

  const plugin = await screen.findByRole('switch', { name: '启用插件 demo' });
  const master = screen.getByRole('switch', { name: '启用任务插件' });
  for (const control of [master, plugin]) {
    expect(control.closest('.semi-switch')).toHaveClass('semi-switch-small');
    expect(control).toBeChecked();
  }
  expect(screen.getByRole('button', { name: '上传插件' })).toHaveClass(
    'semi-button-size-small',
  );
  const row = within(screen.getByRole('row', { name: /demo/ }));
  for (const name of ['详情', '版本', '试运行', '上传新版本', '删除']) {
    expect(row.getByRole('button', { name })).toHaveClass(
      'semi-button-size-small',
    );
  }
  expect(row.getByRole('button', { name: '删除' })).toBeDisabled();

  await user.click(plugin);
  expect(await screen.findByText('禁用插件？')).toBeVisible();
  expect(transport.post).not.toHaveBeenCalled();
});

it('aligns the source selector with the compact marketplace actions when multiple sources exist', async () => {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({ lng: 'en', resources: {} });
  transport.get.mockResolvedValue({
    data: {
      success: true,
      data: [
        { name: 'A', index_url: 'https://a.example.test/index.json' },
        { name: 'B', index_url: 'https://b.example.test/index.json' },
      ],
    },
  });
  vi.stubGlobal(
    'fetch',
    vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ indexVersion: 1, name: 'A', plugins: [] }),
      ),
  );
  render(
    <I18nextProvider i18n={i18n}>
      <MarketplacePanel installed={[]} onChanged={vi.fn()} />
    </I18nextProvider>,
  );

  expect(await screen.findByRole('combobox')).toHaveClass('semi-select-small');
  for (const name of ['刷新', '管理源']) {
    expect(screen.getByRole('button', { name })).toHaveClass(
      'semi-button-size-small',
    );
  }
});
