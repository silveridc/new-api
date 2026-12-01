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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { transport } from '../../../../../services/__tests__/http';
import EditTokenModal from '../EditTokenModal';

const i18n = createInstance();
await i18n.init({
  lng: 'en',
  resources: { en: { translation: {} } },
  keySeparator: false,
  interpolation: { escapeValue: false },
});

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  transport.get.mockImplementation((config) => {
    if (config.url === '/api/user/models')
      return Promise.resolve({ data: { success: true, data: [] } });
    if (config.url === '/api/user/self/groups')
      return Promise.resolve({
        data: {
          success: true,
          data: { default: { desc: 'Default', ratio: 1 } },
        },
      });
    if (config.url === '/api/token/auto-groups')
      return Promise.resolve({
        data: { success: true, data: { groups: ['default'], max_count: 5 } },
      });
    throw new Error(`Unexpected GET ${config.url}`);
  });
  transport.post.mockResolvedValue({ data: { success: true } });
});

afterEach(() => vi.unstubAllGlobals());

function mount() {
  return render(
    <I18nextProvider i18n={i18n}>
      <EditTokenModal
        editingToken={{}}
        visiable
        handleClose={vi.fn()}
        refresh={vi.fn()}
      />
    </I18nextProvider>,
  );
}

describe('Token key format', () => {
  it('submits the hexadecimal character set selected in the form', async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      await screen.findByPlaceholderText('请输入名称'),
      'hex-key',
    );
    const charset = screen.getByRole('combobox', {
      name: 'Random character set',
    });
    await user.click(charset);
    await user.click(await screen.findByText('Hexadecimal (0-9, a-f)'));
    expect(transport.post).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(charset).toHaveTextContent('Hexadecimal (0-9, a-f)'),
    );
    await user.click(screen.getByRole('button', { name: /提交/ }));
    await waitFor(() => expect(transport.post).toHaveBeenCalled());
    expect(
      JSON.parse(String(transport.post.mock.calls[0][0].data)),
    ).toMatchObject({ key_charset: 'hex' });
  });

  it('submits the custom template and total length through the real form', async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      await screen.findByPlaceholderText('请输入名称'),
      'custom-key',
    );
    await user.clear(screen.getByLabelText('Key format'));
    await user.type(
      screen.getByLabelText('Key format'),
      'sk-team-{{random}-prod',
    );
    fireEvent.change(screen.getByLabelText('Total key length'), {
      target: { value: '64' },
    });
    fireEvent.blur(screen.getByLabelText('Total key length'));
    await user.click(screen.getByRole('button', { name: /提交/ }));
    await waitFor(() => expect(transport.post).toHaveBeenCalled());
    expect(
      JSON.parse(String(transport.post.mock.calls[0][0].data)),
    ).toMatchObject({
      key_format: 'sk-team-{random}-prod',
      key_length: 64,
      key_charset: 'alphanumeric',
    });
  });

  it('does not submit a template without a random placeholder', async () => {
    const user = userEvent.setup();
    mount();
    await user.type(
      await screen.findByPlaceholderText('请输入名称'),
      'invalid-key',
    );
    await user.clear(screen.getByLabelText('Key format'));
    await user.type(screen.getByLabelText('Key format'), 'sk-fixed');
    await user.click(screen.getByRole('button', { name: /提交/ }));
    expect(
      await screen.findByText(
        'Use sk- followed by letters, digits, hyphens or underscores and exactly one {random} placeholder',
      ),
    ).toBeVisible();
    expect(transport.post).not.toHaveBeenCalled();
  });
});
