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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../../../i18n/i18n';
import { transport } from '../../../../services/__tests__/http';
import DeploymentsPage from '../index';
import UpdateConfigModal from '../modals/UpdateConfigModal';

afterEach(() => vi.unstubAllGlobals());

beforeEach(async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  await i18n.changeLanguage('en');
  transport.get.mockImplementation((config) => {
    let data: unknown = { items: [], page: 1, total: 0 };
    if (config.url === '/api/deployments/hardware-types') {
      data = {
        hardware_types: [
          { id: 7, name: 'A100', max_gpus: 1, available_count: 2 },
        ],
      };
    } else if (config.url?.startsWith('/api/deployments/available-replicas?')) {
      data = {
        replicas: [
          { location_id: 9, location_name: 'Test region', available_count: 2 },
        ],
      };
    }
    return Promise.resolve({ data: { success: true, data } });
  });
});

describe('Classic deployment migration compatibility', () => {
  it('successful create forwards its result to refresh without repairing the legacy page argument', async () => {
    transport.post.mockImplementation((config) =>
      Promise.resolve({
        data: {
          success: true,
          data:
            config.url === '/api/deployments'
              ? { id: 'created-deployment' }
              : { estimated_cost: 1, currency: 'usdc' },
        },
      }),
    );
    render(<DeploymentsPage />);
    await waitFor(() =>
      expect(transport.get).toHaveBeenCalledWith(
        expect.objectContaining({ url: '/api/deployments/?p=1&page_size=10' }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: i18n.t('新建容器') }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(
      within(dialog).getByRole('combobox', { name: i18n.t('硬件类型') }),
    );
    fireEvent.click(await screen.findByText('A100', { exact: true }));
    const location = within(dialog).getByRole('combobox', {
      name: i18n.t('部署位置'),
    });
    await waitFor(() =>
      expect(location).not.toHaveAttribute('aria-disabled', 'true'),
    );
    fireEvent.click(location);
    fireEvent.click(await screen.findByText('Test region', { exact: true }));
    await screen.findByText('1.0000 USDC');
    fireEvent.click(
      within(dialog).getByRole('button', { name: i18n.t('创建') }),
    );

    await waitFor(() =>
      expect(transport.post).toHaveBeenCalledWith(
        expect.objectContaining({ url: '/api/deployments' }),
      ),
    );
    await waitFor(() =>
      expect(transport.get).toHaveBeenCalledWith(
        expect.objectContaining({
          // HEAD passed the result object, not the active page or page 1.
          url: '/api/deployments/?p=[object Object]&page_size=10',
        }),
      ),
    );
  });

  it('opening environment settings preserves the original danger Tag classes without a light preset', async () => {
    render(
      <UpdateConfigModal
        visible
        onCancel={() => {}}
        deployment={{ id: 'deployment-1', container_name: 'Test deployment' }}
        t={i18n.t}
      />,
    );
    fireEvent.click(screen.getByText(i18n.t('环境变量'), { exact: true }));
    const tag = await screen.findByLabelText(`Tag: ${i18n.t('加密存储')}`);
    expect(tag).toHaveClass('semi-tag-danger', 'semi-tag-grey-danger');
    expect(tag).not.toHaveClass('semi-tag-light');
    expect(tag).not.toHaveClass('semi-tag-grey-light');
    for (const message of ['暂无环境变量', '暂无机密环境变量']) {
      const card = screen.getByText(i18n.t(message)).parentElement;
      expect(card).toHaveClass('border-solid', 'rounded-2xl');
      expect(card).not.toHaveClass('border-dashed', 'border-2');
    }
  });
});
