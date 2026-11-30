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

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { transport as API, calls } from '../../../services/__tests__/http';
import * as helpers from '../../../helpers';
import i18n from '../../../i18n/i18n';
import type { ModelsData } from '../useModelsData';
import type { ModelMetadataRow } from '../../../types/models-tokens';

import { useModelsData } from '../useModelsData';

const rows: ModelMetadataRow[] = [
  { id: 3, key: 3, model_name: 'gpt-4o', name_rule: 0 },
  { id: 7, key: 7, model_name: 'claude-3-5-sonnet', name_rule: 1 },
];

const resp = (payload: unknown) =>
  Promise.resolve({ data: { success: true, data: payload } });

const modelsListCalls = () =>
  vi
    .mocked(calls.get)
    .mock.calls.filter(([url]) => String(url).startsWith('/api/models/?'))
    .length;

const setup = () => {
  API.get.mockImplementation((config) => {
    const url = config.url;
    if (String(url).startsWith('/api/models/')) {
      return Promise.resolve({
        data: {
          success: true,
          data: { items: rows, total: rows.length, page: 1 },
        },
      });
    }
    return Promise.resolve({ data: { success: true, data: { items: [] } } });
  });
  return renderHook(() => useModelsData());
};

const selectRows = (result: { current: ModelsData }, items = rows) => {
  act(() => {
    result.current.setSelectedKeys(items);
  });
};

describe('useModelsData.batchDeleteModels 与专用批量删除端点契约', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('zh');
    vi.spyOn(helpers, 'showError');
    vi.spyOn(helpers, 'showSuccess');
    API.delete.mockClear();
    API.post.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('改走 POST /api/models/delete 单事务端点，不再逐个 DELETE', async () => {
    const { result } = setup();
    await act(async () => {});
    API.post.mockReturnValue(resp({ deleted_count: 2, updated_channels: 1 }));
    selectRows(result);

    let success;
    await act(async () => {
      success = await result.current.batchDeleteModels({
        removeFromChannels: true,
        removePricing: true,
      });
    });

    expect(success).toBe(true);
    expect(calls.post).toHaveBeenCalledWith('/api/models/delete', {
      model_ids: [3, 7],
      remove_from_channels: true,
      remove_pricing: true,
    });
    expect(calls.delete).not.toHaveBeenCalled();
    expect(helpers.showSuccess).toHaveBeenCalledWith(
      i18n.t('成功删除 {{count}} 个模型', { count: 2 }),
    );
    expect(result.current.selectedKeys).toEqual([]);
  });

  it('删除成功后刷新列表，删除数取自后端 deleted_count 而非选中数', async () => {
    const { result } = setup();
    await act(async () => {});
    const before = modelsListCalls();
    API.post.mockReturnValue(resp({ deleted_count: 1, updated_channels: 0 }));
    selectRows(result);

    await act(async () => {
      await result.current.batchDeleteModels({});
    });

    expect(modelsListCalls()).toBeGreaterThan(before);
    expect(helpers.showSuccess).toHaveBeenCalledWith(
      i18n.t('成功删除 {{count}} 个模型', { count: 1 }),
    );
  });

  it('未勾选清理项时两个开关都发 false', async () => {
    const { result } = setup();
    await act(async () => {});
    API.post.mockReturnValue(resp({ deleted_count: 1 }));
    selectRows(result, [rows[0]]);

    await act(async () => {
      await result.current.batchDeleteModels();
    });

    expect(calls.post).toHaveBeenCalledWith('/api/models/delete', {
      model_ids: [3],
      remove_from_channels: false,
      remove_pricing: false,
    });
  });

  it('后端拒绝时不清空选择、不提示成功', async () => {
    const { result } = setup();
    await act(async () => {});
    const before = modelsListCalls();
    API.post.mockReturnValue(
      Promise.resolve({
        data: {
          success: false,
          message: 'only exact-match models can be removed from channels',
        },
      }),
    );
    selectRows(result);

    let success;
    await act(async () => {
      success = await result.current.batchDeleteModels({
        removeFromChannels: true,
      });
    });

    expect(success).toBe(false);
    expect(helpers.showError).toHaveBeenCalledWith(
      'only exact-match models can be removed from channels',
    );
    expect(helpers.showSuccess).not.toHaveBeenCalled();
    expect(result.current.selectedKeys).toHaveLength(2);
    expect(modelsListCalls()).toBe(before);
  });

  it('HTTP 错误（如非 Root 移除定价的 403）展示后端 message', async () => {
    const { result } = setup();
    await act(async () => {});
    API.post.mockRejectedValue({
      name: 'AxiosError',
      message: 'Request failed with status code 403',
      response: {
        status: 403,
        data: {
          success: false,
          message: 'Model pricing is managed by a super administrator.',
        },
      },
    });
    selectRows(result);

    let success;
    await act(async () => {
      success = await result.current.batchDeleteModels({ removePricing: true });
    });

    expect(success).toBe(false);
    expect(helpers.showError).toHaveBeenCalledWith(
      'Model pricing is managed by a super administrator.',
    );
    expect(helpers.showSuccess).not.toHaveBeenCalled();
  });

  it('未选择模型时不发请求', async () => {
    const { result } = setup();
    await act(async () => {});

    let success;
    await act(async () => {
      success = await result.current.batchDeleteModels({});
    });

    expect(success).toBe(false);
    expect(calls.post).not.toHaveBeenCalled();
    expect(helpers.showError).toHaveBeenCalledWith('请至少选择一个模型');
  });
});
