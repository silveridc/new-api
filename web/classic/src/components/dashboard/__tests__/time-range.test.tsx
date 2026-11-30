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

import React, { useEffect } from 'react';
import '@douyinfe/semi-ui/react19-adapter';
import {
  act,
  cleanup,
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
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';

const { originalResizeObserver, originalRangeRect } = vi.hoisted(() => {
  const originalResizeObserver = Object.getOwnPropertyDescriptor(
    globalThis,
    'ResizeObserver',
  );
  const originalRangeRect = Object.getOwnPropertyDescriptor(
    Range.prototype,
    'getBoundingClientRect',
  );
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    writable: true,
    value: () => new DOMRect(0, 0, 100, 20),
  });
  return { originalResizeObserver, originalRangeRect };
});

vi.mock('@visactor/react-vchart', () => ({
  // Only replace the canvas renderer; real dashboard components build the data.
  VChart: (props: {
    spec?: {
      type?: string;
      data?: {
        values?: { nodes?: { key: string; name: string; value: number }[] }[];
      }[];
    };
  }) => (
    <div role='img' aria-label={props.spec?.type || 'chart'}>
      {props.spec?.data?.[0]?.values?.[0]?.nodes?.map((node) => (
        <span key={node.key}>
          {node.name}: {node.value}
        </span>
      ))}
    </div>
  ),
}));
vi.mock('@visactor/vchart-semi-theme', () => ({
  initVChartSemiTheme: vi.fn(),
}));

import { API } from '../../../helpers/api';
import { applyAuthBundle, clearAuth } from '../../../helpers/authSession';
import { useDashboardData } from '../../../hooks/dashboard/useDashboardData';
import ChartsPanel from '../ChartsPanel';

const i18n = i18next.createInstance();
void i18n.init({
  lng: 'zh-CN',
  fallbackLng: 'zh-CN',
  resources: { 'zh-CN': { translation: {} } },
  initImmediate: false,
});

const START = 1767225617; // 2026-01-01T00:00:17Z
const END = 1767355217; // 2026-01-02T12:00:17Z
interface RequestReply {
  data: { success: boolean; data?: unknown; message?: string };
}
const request =
  vi.fn<(url: string, config: { params?: unknown }) => Promise<RequestReply>>();
const originalAdapter = API.defaults.adapter;
const userDispatch = vi.fn();
const flowRow = {
  user_id: 7,
  username: 'alice',
  node_name: 'node-a',
  token_id: 2,
  token_name: 'token-a',
  use_group: 'default',
  model_name: 'model-a',
  channel_id: 3,
  channel_name: 'channel-a',
  count: 2,
  quota: 1000,
};

function RangeDashboard(props: {
  user: { id: number; username: string; role: number };
}) {
  const data = useDashboardData({ user: props.user }, userDispatch, {
    status: undefined,
  });
  useEffect(() => {
    void data.loadQuotaData();
  }, []);

  return (
    <>
      <label>
        Global start
        <input
          value={data.inputs.start_timestamp}
          onChange={(event) =>
            data.handleInputChange(event.target.value, 'start_timestamp')
          }
        />
      </label>
      <label>
        Global end
        <input
          value={data.inputs.end_timestamp}
          onChange={(event) =>
            data.handleInputChange(event.target.value, 'end_timestamp')
          }
        />
      </label>
      <label>
        Global granularity
        <select
          value={data.dataExportDefaultTime}
          onChange={(event) =>
            data.handleInputChange(
              event.target.value,
              'data_export_default_time',
            )
          }
        >
          <option value='hour'>Hour</option>
          <option value='day'>Day</option>
        </select>
      </label>
      {data.isAdminUser && (
        <label>
          Global username
          <input
            value={data.inputs.username}
            onChange={(event) =>
              data.handleInputChange(event.target.value, 'username')
            }
          />
        </label>
      )}
      <output aria-label='Applied minutes'>
        {data.performanceMetrics.timeDiff}
      </output>
      <output aria-label='Quota models'>
        {data.quotaData.map((row) => row.model_name).join(', ')}
      </output>
      <button
        onClick={() => {
          void data.handleSearchConfirm();
        }}
      >
        Query
      </button>
      <button
        onClick={() => {
          void data.refresh();
        }}
      >
        Page refresh
      </button>
      <ChartsPanel
        activeChartTab={data.activeChartTab}
        setActiveChartTab={data.setActiveChartTab}
        appliedQuery={data.appliedQuery}
        isAdminUser={data.isAdminUser}
        CARD_PROPS={{}}
        CHART_CONFIG={{}}
        t={data.t}
      />
    </>
  );
}

function renderDashboard(role = 100, canReadLogs = role >= 10) {
  const user = {
    id: 7,
    username: 'alice',
    role,
    permissions: { admin_permissions: { log: { read: canReadLogs } } },
  };
  applyAuthBundle({
    access_token: 'test-only',
    user,
    session: { sid: 'test-session' },
  });
  render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <RangeDashboard user={user} />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

function editRange() {
  fireEvent.change(screen.getByLabelText('Global start'), {
    target: { value: '2026-01-01T00:00:17Z' },
  });
  fireEvent.change(screen.getByLabelText('Global end'), {
    target: { value: '2026-01-02T12:00:17Z' },
  });
  fireEvent.change(screen.getByLabelText('Global granularity'), {
    target: { value: 'day' },
  });
}

const callsTo = (endpoint: string) =>
  request.mock.calls.filter(([url]) => url === endpoint);
const response = (data: unknown): RequestReply => ({
  data: { success: true, data },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', window.localStorage);
  vi.stubGlobal('sessionStorage', window.sessionStorage);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  // Keep the real API client, including GET deduplication and interceptors.
  API.defaults.adapter = async (config) => ({
    ...(await request(config.url ?? '', { params: config.params })),
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  });
  request.mockImplementation((url): Promise<RequestReply> => {
    if (url === '/api/user/self')
      return Promise.resolve(response({ id: 7, username: 'alice' }));
    if (url === '/api/uptime/status' || url.includes('?'))
      return Promise.resolve(response([]));
    if (url === '/api/data/flow' || url === '/api/data/flow/self')
      return Promise.resolve(response([flowRow]));
    if (url.endsWith('/perf-metrics/summary')) {
      return Promise.resolve(
        response({
          models: [
            {
              model_name: 'model-a',
              avg_latency_ms: 1200,
              success_rate: 100,
              avg_tps: 20,
            },
          ],
        }),
      );
    }
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
});

afterEach(() => {
  cleanup();
  clearAuth();
  API.defaults.adapter = originalAdapter;
  vi.unstubAllGlobals();
});

afterAll(() => {
  if (originalResizeObserver)
    Object.defineProperty(globalThis, 'ResizeObserver', originalResizeObserver);
  else Reflect.deleteProperty(globalThis, 'ResizeObserver');
  if (originalRangeRect)
    Object.defineProperty(
      Range.prototype,
      'getBoundingClientRect',
      originalRangeRect,
    );
  else Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
});

describe('dashboard applied time range', () => {
  it('uses personal analytics for an administrator without log read permission', async () => {
    renderDashboard(10, false);
    fireEvent.click(screen.getByRole('tab', { name: '流量分析' }));
    await screen.findByRole('img', { name: 'sankey' });
    await waitFor(() => expect(callsTo('/api/data/flow/self')).toHaveLength(1));
    expect(callsTo('/api/data/flow')).toHaveLength(0);
    expect(
      request.mock.calls.some(([url]) => url.startsWith('/api/data/self/?')),
    ).toBe(true);
  });
  it.each([1, 10, 100])(
    'keeps edits pending until Query and gives later-opened tabs the applied seconds range (role %s)',
    async (role) => {
      renderDashboard(role);
      await waitFor(() =>
        expect(
          request.mock.calls.some(([url]) => url.includes('start_timestamp=')),
        ).toBe(true),
      );
      const initialQuotaCall = request.mock.calls.find(([url]) =>
        url.includes('start_timestamp='),
      );
      if (!initialQuotaCall)
        throw new Error('The initial quota request was not sent');
      const quotaUrl = initialQuotaCall[0];
      const initialParams = new URL(quotaUrl, 'http://localhost').searchParams;
      const initialRange = {
        start_timestamp: Number(initialParams.get('start_timestamp')),
        end_timestamp: Number(initialParams.get('end_timestamp')),
      };
      const flowEndpoint =
        role >= 10 ? '/api/data/flow' : '/api/data/flow/self';
      const latencyEndpoint =
        role >= 10
          ? '/api/data/perf-metrics/summary'
          : '/api/perf-metrics/summary';

      expect(callsTo(flowEndpoint)).toHaveLength(0);
      expect(callsTo(latencyEndpoint)).toHaveLength(0);
      fireEvent.click(screen.getByRole('tab', { name: '流量分析' }));
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith(flowEndpoint, {
          params: { ...initialRange, default_time: 'hour' },
        }),
      );
      expect(screen.getByText('按消费')).toBeVisible();
      expect(screen.queryByText('近 24 小时')).not.toBeInTheDocument();
      expect(Boolean(screen.queryByText('节点'))).toBe(role === 100);

      const flowCount = callsTo(flowEndpoint).length;
      const initialMinutes =
        screen.getByLabelText('Applied minutes').textContent;
      editRange();
      if (role >= 10) {
        fireEvent.change(screen.getByLabelText('Global username'), {
          target: { value: 'alice' },
        });
      }
      expect(callsTo(flowEndpoint)).toHaveLength(flowCount);
      expect(screen.getByLabelText('Applied minutes')).toHaveTextContent(
        initialMinutes,
      );

      fireEvent.click(screen.getByRole('tab', { name: '模型耗时' }));
      expect(
        await screen.findByRole('gridcell', { name: 'model-a' }),
      ).toBeVisible();
      expect(request).toHaveBeenLastCalledWith(latencyEndpoint, {
        params: initialRange,
      });
      expect(screen.queryByText('24 小时')).not.toBeInTheDocument();
      expect(screen.queryByText('7 天')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Query' }));
      expect(screen.getByLabelText('Applied minutes')).toHaveTextContent(
        '2160',
      );
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith(latencyEndpoint, {
          params: { start_timestamp: START, end_timestamp: END },
        }),
      );
      fireEvent.click(screen.getByRole('tab', { name: '流量分析' }));
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith(flowEndpoint, {
          params: {
            start_timestamp: START,
            end_timestamp: END,
            default_time: 'day',
            ...(role >= 10 ? { username: 'alice' } : {}),
          },
        }),
      );
    },
  );

  it('applies edited dates on page refresh and reloads both panels when the applied range is unchanged', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('tab', { name: '流量分析' }));
    await screen.findByRole('img', { name: 'sankey' });
    editRange();
    fireEvent.click(screen.getByRole('button', { name: 'Page refresh' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/api/data/flow', {
        params: {
          start_timestamp: START,
          end_timestamp: END,
          default_time: 'day',
        },
      }),
    );
    const flowCount = callsTo('/api/data/flow').length;
    fireEvent.click(screen.getByRole('button', { name: 'Page refresh' }));
    await waitFor(() =>
      expect(callsTo('/api/data/flow')).toHaveLength(flowCount + 1),
    );

    fireEvent.click(screen.getByRole('tab', { name: '模型耗时' }));
    await screen.findByRole('gridcell', { name: 'model-a' });
    expect(request).toHaveBeenCalledWith('/api/data/perf-metrics/summary', {
      params: { start_timestamp: START, end_timestamp: END },
    });
    const latencyCount = callsTo('/api/data/perf-metrics/summary').length;
    fireEvent.click(screen.getByRole('button', { name: 'Page refresh' }));
    await waitFor(() =>
      expect(callsTo('/api/data/perf-metrics/summary')).toHaveLength(
        latencyCount + 1,
      ),
    );
  });

  it('keeps the latest global quota result when an older query finishes later', async () => {
    const get = request.getMockImplementation();
    if (!get) throw new Error('The default network implementation is missing');
    let resolveOld: ((reply: RequestReply) => void) | undefined;
    request.mockImplementation((url, config) => {
      if (!url.includes('start_timestamp=')) return get(url, config);
      if (!url.includes(`start_timestamp=${START}`))
        return new Promise<RequestReply>((resolve) => {
          resolveOld = resolve;
        });
      return Promise.resolve(
        response([
          {
            model_name: 'current-quota',
            created_at: START,
            count: 1,
            quota: 50,
          },
        ]),
      );
    });
    renderDashboard();
    await waitFor(() => expect(resolveOld).toBeTypeOf('function'));
    editRange();
    fireEvent.click(screen.getByRole('button', { name: 'Query' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Quota models')).toHaveTextContent(
        'current-quota',
      ),
    );
    await act(async () => {
      if (!resolveOld) throw new Error('The old request has not started');
      resolveOld(
        response([
          {
            model_name: 'stale-quota',
            created_at: START - 86400,
            count: 1,
            quota: 100,
          },
        ]),
      );
      await Promise.resolve();
    });
    expect(screen.getByLabelText('Quota models')).toHaveTextContent(
      'current-quota',
    );
    expect(screen.getByLabelText('Quota models')).not.toHaveTextContent(
      'stale-quota',
    );
  });

  it.each([
    ['流量分析', '/api/data/flow', [flowRow], 'sankey'],
    [
      '模型耗时',
      '/api/data/perf-metrics/summary',
      { models: [{ model_name: 'old-model', avg_latency_ms: 900 }] },
      'old-model',
    ],
  ])(
    'starts a new network request when %s is refreshed before the previous same-range request finishes',
    async (tab, endpoint, oldData, staleLabel) => {
      const get = request.getMockImplementation();
      if (!get)
        throw new Error('The default network implementation is missing');
      let resolveOld: ((reply: RequestReply) => void) | undefined;
      let panelCalls = 0;
      request.mockImplementation((url, config) => {
        if (url !== endpoint) return get(url, config);
        panelCalls += 1;
        if (panelCalls === 1)
          return new Promise<RequestReply>((resolve) => {
            resolveOld = resolve;
          });
        return Promise.resolve(
          response(tab === '流量分析' ? [] : { models: [] }),
        );
      });
      renderDashboard();
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      await waitFor(() => expect(callsTo(endpoint)).toHaveLength(1));
      fireEvent.click(screen.getByRole('button', { name: 'Page refresh' }));
      try {
        await waitFor(() => expect(callsTo(endpoint)).toHaveLength(2));
        expect(callsTo(endpoint)[1][1]).toEqual(callsTo(endpoint)[0][1]);
      } finally {
        await act(async () => {
          if (!resolveOld) throw new Error('The old request has not started');
          resolveOld(response(oldData));
          await Promise.resolve();
        });
      }
      if (tab === '流量分析') {
        expect(screen.getByText('当前时间范围内暂无调用数据')).toBeVisible();
        expect(
          screen.queryByRole('img', { name: staleLabel }),
        ).not.toBeInTheDocument();
      } else {
        expect(screen.getByText('暂无模型耗时数据')).toBeVisible();
        expect(screen.queryByText(staleLabel)).not.toBeInTheDocument();
      }
    },
  );

  it('preserves stage filtering and count metric when a new global range is applied', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('tab', { name: '流量分析' }));
    const chart = await screen.findByRole('img', { name: 'sankey' });
    expect(within(chart).getByText('node-a: 1000')).toBeVisible();
    fireEvent.click(screen.getByText('节点', { exact: true }));
    expect(within(chart).queryByText('node-a: 1000')).not.toBeInTheDocument();
    const metricSelect = screen.getByRole('combobox', { name: 'selected' });
    fireEvent.click(metricSelect);
    expect(metricSelect).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(await screen.findByText('按调用次数', { exact: true }));
    expect(within(chart).getByText('model-a: 2')).toBeVisible();
    editRange();
    fireEvent.click(screen.getByRole('button', { name: 'Query' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/api/data/flow', {
        params: {
          start_timestamp: START,
          end_timestamp: END,
          default_time: 'day',
        },
      }),
    );
    expect(within(chart).getByText('model-a: 2')).toBeVisible();
    expect(within(chart).queryByText(/node-a:/)).not.toBeInTheDocument();
  });

  it('keeps model latency, success rate, TPS and descending model order after querying a new range', async () => {
    const get = request.getMockImplementation();
    if (!get) throw new Error('The default network implementation is missing');
    request.mockImplementation((url, config) => {
      if (!url.endsWith('/perf-metrics/summary')) return get(url, config);
      return Promise.resolve(
        response({
          models: [
            {
              model_name: 'fast',
              avg_latency_ms: 810,
              success_rate: 98.75,
              avg_tps: 33.25,
            },
            {
              model_name: 'unmeasured',
              avg_latency_ms: 0,
              success_rate: 100,
              avg_tps: 0,
            },
            {
              model_name: 'slow',
              avg_latency_ms: 2450,
              success_rate: 100,
              avg_tps: 0,
            },
          ],
        }),
      );
    });
    renderDashboard();
    editRange();
    fireEvent.click(screen.getByRole('button', { name: 'Query' }));
    fireEvent.click(screen.getByRole('tab', { name: '模型耗时' }));
    const slow = await screen.findByRole('row', { name: /slow/ });
    expect(
      within(slow).getByRole('gridcell', { name: '2.45 s' }),
    ).toBeVisible();
    expect(
      within(slow).getByRole('gridcell', { name: '100.0%' }),
    ).toBeVisible();
    expect(within(slow).getByRole('gridcell', { name: '—' })).toBeVisible();
    const fast = screen.getByRole('row', { name: /fast/ });
    expect(
      within(fast).getByRole('gridcell', { name: '810 ms' }),
    ).toBeVisible();
    expect(within(fast).getByRole('gridcell', { name: '98.8%' })).toBeVisible();
    expect(within(fast).getByRole('gridcell', { name: '33.3' })).toBeVisible();
    expect(screen.queryByText('unmeasured')).not.toBeInTheDocument();
    expect(
      screen
        .getAllByRole('gridcell')
        .filter((cell) => ['slow', 'fast'].includes(cell.textContent))
        .map((cell) => cell.textContent),
    ).toEqual(['slow', 'fast']);
  });

  it('keeps the newest latency rows when an older range finishes later', async () => {
    const get = request.getMockImplementation();
    if (!get) throw new Error('The default network implementation is missing');
    let resolveOld: ((reply: RequestReply) => void) | undefined;
    let latencyCalls = 0;
    request.mockImplementation((url, config) => {
      if (!url.endsWith('/perf-metrics/summary')) return get(url, config);
      latencyCalls += 1;
      if (latencyCalls === 1)
        return new Promise<RequestReply>((resolve) => {
          resolveOld = resolve;
        });
      return Promise.resolve(
        response({
          models: [{ model_name: 'current-model', avg_latency_ms: 850 }],
        }),
      );
    });
    renderDashboard();
    fireEvent.click(screen.getByRole('tab', { name: '模型耗时' }));
    await waitFor(() => expect(resolveOld).toBeTypeOf('function'));
    editRange();
    fireEvent.click(screen.getByRole('button', { name: 'Query' }));
    await screen.findByRole('gridcell', { name: 'current-model' });
    await act(async () => {
      if (!resolveOld) throw new Error('The old request has not started');
      resolveOld(
        response({
          models: [{ model_name: 'stale-model', avg_latency_ms: 3000 }],
        }),
      );
      await Promise.resolve();
    });
    expect(
      screen.getByRole('gridcell', { name: 'current-model' }),
    ).toBeVisible();
    expect(screen.queryByText('stale-model')).not.toBeInTheDocument();
  });

  it('clears latency rows on a current business failure and reloads successfully on page refresh', async () => {
    const get = request.getMockImplementation();
    if (!get) throw new Error('The default network implementation is missing');
    let latencyCalls = 0;
    request.mockImplementation((url, config) => {
      if (!url.endsWith('/perf-metrics/summary')) return get(url, config);
      latencyCalls += 1;
      if (latencyCalls === 2)
        return Promise.resolve({
          data: { success: false, message: 'Range unavailable' },
        });
      return get(url, config);
    });
    renderDashboard();
    fireEvent.click(screen.getByRole('tab', { name: '模型耗时' }));
    await screen.findByRole('gridcell', { name: 'model-a' });
    editRange();
    fireEvent.click(screen.getByRole('button', { name: 'Query' }));
    expect(await screen.findByText('暂无模型耗时数据')).toBeVisible();
    expect(screen.queryByText('model-a')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Page refresh' }));
    expect(
      await screen.findByRole('gridcell', { name: 'model-a' }),
    ).toBeVisible();
  });

  it('does not replace the current empty flow with a late response for the previous range', async () => {
    const get = request.getMockImplementation();
    if (!get) throw new Error('The default network implementation is missing');
    let resolveOld: ((reply: RequestReply) => void) | undefined;
    let flowCalls = 0;
    request.mockImplementation((url, config) => {
      if (url !== '/api/data/flow') return get(url, config);
      flowCalls += 1;
      if (flowCalls === 1)
        return new Promise<RequestReply>((resolve) => {
          resolveOld = resolve;
        });
      return Promise.resolve(response([]));
    });
    renderDashboard();
    fireEvent.click(screen.getByRole('tab', { name: '流量分析' }));
    await waitFor(() => expect(callsTo('/api/data/flow')).toHaveLength(1));
    editRange();
    fireEvent.click(screen.getByRole('button', { name: 'Query' }));
    await waitFor(() => expect(callsTo('/api/data/flow')).toHaveLength(2));
    await act(async () => {
      if (!resolveOld) throw new Error('The old request has not started');
      resolveOld(response([flowRow]));
      await Promise.resolve();
    });
    expect(screen.getByText('当前时间范围内暂无调用数据')).toBeVisible();
    expect(
      screen.queryByRole('img', { name: 'sankey' }),
    ).not.toBeInTheDocument();
  });
});
