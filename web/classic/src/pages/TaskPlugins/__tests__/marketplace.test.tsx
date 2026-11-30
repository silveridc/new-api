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

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { transport } from '../../../services/__tests__/http';
import MarketplacePanel from '../MarketplacePanel';

beforeEach(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.spyOn(document, 'createRange').mockImplementation(() =>
    Object.assign(new Range(), {
      getBoundingClientRect: () => new DOMRect(),
    }),
  );
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: {} } },
    initImmediate: false,
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('plugin marketplace wire boundary', () => {
  it('loads API source/index shapes but blocks installation from a file URL', async () => {
    transport.get.mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            name: 'Fixture repository',
            index_url: 'https://plugins.example.test/index.json',
          },
        ],
      },
    });
    const fetchBoundary = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          indexVersion: 1,
          name: 'Fixture marketplace',
          plugins: [
            {
              key: 'fixture-plugin',
              name: 'Fixture plugin',
              description: { en: 'A test-only task plugin' },
              latest: '1.0.0',
              versions: [
                {
                  version: '1.0.0',
                  kind: 'task',
                  path: 'file:///private/plugin.js',
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchBoundary);
    const onChanged = vi.fn<() => void>();
    const user = userEvent.setup();
    await act(() => {
      render(
        <I18nextProvider i18n={i18n}>
          <MarketplacePanel installed={[]} onChanged={onChanged} />
        </I18nextProvider>,
      );
      return Promise.resolve();
    });

    const install = await screen.findByRole('button', { name: '安装' });
    expect(screen.getByText('Fixture marketplace')).toBeInTheDocument();
    expect(screen.getByText('A test-only task plugin')).toBeInTheDocument();
    expect(transport.get).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/api/plugin/task/marketplace/sources' }),
    );
    expect(fetchBoundary).toHaveBeenCalledWith(
      'https://plugins.example.test/index.json',
      { cache: 'no-cache' },
    );

    await act(async () => user.click(install));

    expect(
      await screen.findByText('插件路径无法解析到源仓库内'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '安装并启用' })).toBeDisabled();
    expect(fetchBoundary).toHaveBeenCalledTimes(1);
    expect(transport.post).not.toHaveBeenCalled();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
