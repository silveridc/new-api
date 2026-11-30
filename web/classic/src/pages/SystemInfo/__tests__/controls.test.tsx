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
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { AxiosHeaders } from 'axios';
import '@douyinfe/semi-ui/react19-adapter';
import { ConfigProvider, Modal, Toast } from '@douyinfe/semi-ui';
import zhCN from '@douyinfe/semi-ui/lib/es/locale/source/zh_CN';
import type { ApiClientResponse } from '../../../types/api';
import { API } from '../../../helpers/api-client';
import { applyAuthBundle, clearAuth } from '../../../helpers/authSession';
import i18n from '../../../i18n/i18n';
import SystemInfo from '../index';

const { getContextDescriptor, rangeRectDescriptor } = vi.hoisted(() => {
  const getContextDescriptor = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'getContext',
  );
  const rangeRectDescriptor = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getBoundingClientRect',
  );
  // Semi's lottie/typography dependencies use these browser APIs in jsdom.
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: vi.fn(() => ({
      fillStyle: '',
      fillRect() {},
      measureText: (text: string) => ({ width: text.length }),
    })),
  });
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 100, 20);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  return { getContextDescriptor, rangeRectDescriptor };
});

const INSTANCE = {
  node_name: 'node-online',
  status: 'online',
  started_at: 1700000000,
  last_seen_at: 1700001000,
  stale_after_seconds: 90,
  info: { node: { name: 'Main node' }, role: { is_master: true } },
};
const STALE_INSTANCE = {
  ...INSTANCE,
  node_name: 'node stale',
  status: 'stale',
  info: { node: { name: 'Stale node' } },
};
const ACTIVE_TASK = {
  id: 1,
  task_id: 'task-active',
  type: 'channel_test',
  status: 'running',
  state: { progress: '42' },
  result: null,
  updated_at: 1700000100,
};
const HISTORY_TASK = {
  ...ACTIVE_TASK,
  id: 2,
  task_id: 'task-history',
  type: 'custom_future_type',
  status: 'failed',
  error: 'history failed',
};

function apiResponse(data: unknown): ApiClientResponse {
  return {
    data,
    status: 200,
    statusText: 'OK',
    headers: {},
    config: { headers: new AxiosHeaders() },
  };
}

function renderPage(): ReturnType<typeof render> {
  return render(
    <ConfigProvider locale={zhCN}>
      <SystemInfo />
    </ConfigProvider>,
  );
}

function setUserRole(role: number): void {
  applyAuthBundle({
    access_token: 'fixture-token',
    user: { id: 1, username: 'test-user', role },
    session: { sid: 'fixture-session' },
  });
}

beforeEach(async () => {
  // Match the entrypoint's official Semi React 19 adapter bootstrap.
  vi.mocked(window.matchMedia).mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  await i18n.changeLanguage('zh-CN');
  setUserRole(100);
  vi.spyOn(API, 'get').mockImplementation((url, config) => {
    if (url === '/api/system-info/instances') {
      return Promise.resolve(
        apiResponse({ success: true, data: [INSTANCE, STALE_INSTANCE] }),
      );
    }
    if (url === '/api/system-task/list') {
      const params: unknown = config?.params;
      const history =
        typeof params === 'object' &&
        params !== null &&
        'scope' in params &&
        params.scope === 'history';
      return Promise.resolve(
        apiResponse({
          success: true,
          data: history ? [HISTORY_TASK] : [ACTIVE_TASK],
          total: history ? 21 : 1,
        }),
      );
    }
    return Promise.resolve(apiResponse({ success: true, data: {} }));
  });
  vi.spyOn(API, 'delete').mockResolvedValue(
    apiResponse({ success: true, data: { deleted_count: 1 } }),
  );
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => {
    Modal.destroyAll();
    Toast.destroyAll();
    await Promise.resolve();
  });
  clearAuth();
});

afterAll(() => {
  if (getContextDescriptor)
    Object.defineProperty(
      HTMLCanvasElement.prototype,
      'getContext',
      getContextDescriptor,
    );
  if (rangeRectDescriptor) {
    Object.defineProperty(
      Range.prototype,
      'getBoundingClientRect',
      rangeRectDescriptor,
    );
  } else {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  }
  vi.unstubAllGlobals();
});

describe('SystemInfo instance and task controls', () => {
  it('shows only the existing performance content to non-root users', async () => {
    setUserRole(10);

    renderPage();

    expect(
      await screen.findByText('实例与后台任务管理仅 Root 可见。'),
    ).toBeVisible();
    expect(screen.getByText('模型性能')).toBeVisible();
    expect(screen.queryByText('系统实例')).not.toBeInTheDocument();
    expect(screen.queryByText('后台系统任务')).not.toBeInTheDocument();
    expect(API.get).not.toHaveBeenCalledWith('/api/system-info/instances');
    expect(API.get).not.toHaveBeenCalledWith(
      '/api/system-task/list',
      expect.anything(),
    );
  });

  it('loads typed rows and refreshes active tasks on the existing eight-second interval', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const get = vi.mocked(API.get);
    const view = renderPage();
    expect(await screen.findByText('task-active')).toBeVisible();
    expect(screen.getByText('Main node')).toBeVisible();
    const activeRow = screen.getByText('task-active').closest('tr');
    if (!activeRow) throw new Error('Active task row must be rendered');
    expect(within(activeRow).getByText('42%')).toBeVisible();
    expect(screen.getByText('custom_future_type')).toBeVisible();
    get.mockResolvedValueOnce(
      apiResponse({
        success: true,
        data: [
          { ...ACTIVE_TASK, task_id: 'task-polled', state: { progress: 150 } },
        ],
      }),
    );

    await act(() => vi.advanceTimersByTimeAsync(8000));

    expect(await screen.findByText('task-polled')).toBeVisible();
    expect(screen.getByText('100%')).toBeVisible();
    const callsBeforeUnmount = get.mock.calls.length;
    view.unmount();
    await act(() => vi.advanceTimersByTimeAsync(8000));
    expect(get).toHaveBeenCalledTimes(callsBeforeUnmount);
  });

  it('keeps history pagination and resets its offset after selecting a status filter', async () => {
    renderPage();
    expect(await screen.findByText('task-history')).toBeVisible();
    const get = vi.mocked(API.get);

    fireEvent.click(screen.getByRole('listitem', { name: 'Page 2' }));
    await waitFor(() =>
      expect(get).toHaveBeenCalledWith('/api/system-task/list', {
        params: { limit: 10, scope: 'history', offset: 10 },
      }),
    );
    const statusFilter = screen
      .getAllByRole('combobox')
      .find((element) => within(element).queryByText('状态'));
    if (!statusFilter)
      throw new Error('Visible status filter must be rendered');
    fireEvent.click(statusFilter);
    fireEvent.click(await screen.findByRole('option', { name: /已失败/ }));

    await waitFor(() =>
      expect(get).toHaveBeenCalledWith('/api/system-task/list', {
        params: { limit: 10, scope: 'history', status: 'failed' },
      }),
    );
  });

  it('disables online-instance removal and waits for confirmation before deleting stale instances', async () => {
    renderPage();
    expect(await screen.findByText('Stale node')).toBeVisible();
    const onlineRow = screen.getByText('Main node').closest('tr');
    const staleRow = screen.getByText('Stale node').closest('tr');
    if (!onlineRow || !staleRow)
      throw new Error('Instance rows must be rendered');
    expect(
      within(onlineRow).getByRole('button', { name: '删除该失联实例' }),
    ).toBeDisabled();

    fireEvent.click(
      within(staleRow).getByRole('button', { name: '删除该失联实例' }),
    );
    expect(API.delete).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Stale node');
    fireEvent.click(within(dialog).getByRole('button', { name: 'confirm' }));

    await waitFor(() =>
      expect(API.delete).toHaveBeenCalledWith(
        '/api/system-info/instances/node%20stale',
      ),
    );
    expect(await screen.findByText('已删除')).toBeVisible();
  });

  it('shows existing error messages and empty states after rejected instance and task loads', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(API.get).mockImplementation((url) => {
      if (url === '/api/system-info/instances')
        return Promise.reject(new Error('instance denied'));
      if (url === '/api/system-task/list') return Promise.reject(new Error());
      return Promise.resolve(apiResponse({ success: true, data: {} }));
    });

    renderPage();

    expect(await screen.findByText('错误：instance denied')).toBeVisible();
    expect(screen.getByText('暂无实例上报记录')).toBeVisible();
    expect(screen.getByText('当前没有等待或运行中的系统任务')).toBeVisible();
    expect(screen.getByText('暂无历史任务')).toBeVisible();
    expect(await screen.findByText('错误：获取系统任务失败')).toBeVisible();
    expect(await screen.findByText('错误：获取任务历史失败')).toBeVisible();
  });
});
