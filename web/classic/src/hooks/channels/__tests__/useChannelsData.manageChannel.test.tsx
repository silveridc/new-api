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

import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { calls, transport } from '../../../services/__tests__/http';
import { isObject } from '../../../services/dto';
import type { ChannelRow } from '../../../types/channels';
import { useChannelsData } from '../useChannelsData';

function channel(id: number, status: number, multiKey = false): ChannelRow {
  return {
    id,
    status,
    key: String(id),
    type: 1,
    name: `channel-${id}`,
    models: 'gpt-4o',
    group: 'default',
    used_quota: 0,
    response_time: 0,
    channel_info: { is_multi_key: multiKey },
  };
}
function response(data: unknown): { data: unknown } {
  return { data: { success: true, data } };
}
function setup() {
  return renderHook(() => useChannelsData());
}
async function loaded(result: { current: ReturnType<typeof useChannelsData> }) {
  await waitFor(() => expect(result.current.loading).toBe(false));
  for (const request of [calls.get, calls.post, calls.put, calls.delete])
    vi.mocked(request).mockClear();
}

describe('useChannelsData.manageChannel 与新版后端契约', () => {
  beforeEach(() => {
    transport.get.mockImplementation((config) => {
      const url = config.url || '';
      if (url.startsWith('/api/channel/?'))
        return Promise.resolve(
          response({ items: [], total: 0, type_counts: {} }),
        );
      if (url.startsWith('/api/group/'))
        return Promise.resolve(response(['default']));
      if (url === '/api/models') return Promise.resolve(response({}));
      return Promise.resolve(response([]));
    });
    transport.post.mockResolvedValue(response(null));
    transport.put.mockResolvedValue(response({ id: 9, status: 1 }));
  });

  it('启用渠道走 POST /api/channel/:id/status，状态取自请求动作而非响应', async () => {
    const { result } = setup();
    await loaded(result);
    transport.post.mockResolvedValue(response(false));
    const record = channel(5, 2);
    await act(async () => {
      await result.current.manageChannel(5, 'enable', record);
    });
    expect(calls.post).toHaveBeenCalledWith('/api/channel/5/status', {
      status: 1,
    });
    expect(calls.put).not.toHaveBeenCalled();
    expect(record.status).toBe(1);
    expect(document.querySelector('.semi-toast-content')).toHaveTextContent(
      '操作成功完成！',
    );
  });

  it('禁用渠道走 POST /api/channel/:id/status', async () => {
    const { result } = setup();
    await loaded(result);
    transport.post.mockResolvedValue(response(false));
    const record = channel(6, 1);
    await act(async () => {
      await result.current.manageChannel(6, 'disable', record);
    });
    expect(calls.post).toHaveBeenCalledWith('/api/channel/6/status', {
      status: 2,
    });
    expect(calls.put).not.toHaveBeenCalled();
    expect(record.status).toBe(2);
  });

  it('多密钥全部启用走 POST /api/channel/multi_key/manage 并刷新列表', async () => {
    const { result } = setup();
    await loaded(result);
    const record = channel(7, 2, true);
    await act(async () => {
      await result.current.manageChannel(7, 'enable_all', record);
    });
    expect(calls.post).toHaveBeenCalledWith('/api/channel/multi_key/manage', {
      channel_id: 7,
      action: 'enable_all_keys',
    });
    expect(calls.put).not.toHaveBeenCalled();
    expect(
      vi
        .mocked(calls.get)
        .mock.calls.some(([url]) => url.startsWith('/api/channel/?')),
    ).toBe(true);
  });

  it('失败时不改状态并展示错误', async () => {
    const { result } = setup();
    await loaded(result);
    transport.post.mockResolvedValue({
      data: { success: false, message: 'boom' },
    });
    const record = channel(8, 2);
    await act(async () => {
      await result.current.manageChannel(8, 'enable', record);
    });
    expect(record.status).toBe(2);
    expect(document.body).toHaveTextContent('boom');
  });

  it('priority/weight 仍走 PUT /api/channel/（回归保护）', async () => {
    const { result } = setup();
    await loaded(result);
    const record = channel(9, 1);
    await act(async () => {
      await result.current.manageChannel(9, 'priority', record, '3');
    });
    expect(calls.put).toHaveBeenCalledWith('/api/channel/', {
      id: 9,
      priority: 3,
    });
    expect(record.status).toBe(1);
    const config = transport.put.mock.calls[0]?.[0];
    const requestBody: unknown =
      typeof config?.data === 'string' ? JSON.parse(config.data) : config?.data;
    expect(isObject(requestBody) && requestBody.priority).toBe(3);
  });
});
