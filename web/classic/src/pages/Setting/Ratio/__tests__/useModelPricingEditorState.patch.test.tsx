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

import { Toast } from '@douyinfe/semi-ui';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API } from '../../../../helpers';
import i18n from '../../../../i18n/i18n';
import { isObject } from '../../../../services/dto';
import type { PricingSnapshot } from '../../../../types/settings-pricing';
import {
  diffPricingValues,
  useModelPricingEditorState,
} from '../hooks/useModelPricingEditorState';

const baseOptions = {
  ModelPrice: '{}',
  ModelRatio: JSON.stringify({ A: 2, B: 1 }),
  CompletionRatio: JSON.stringify({ A: 4 }),
  CompletionRatioMeta: '{}',
  CacheRatio: '{}',
  CreateCacheRatio: '{}',
  ImageRatio: '{}',
  AudioRatio: '{}',
  AudioCompletionRatio: '{}',
};

const snapshot: PricingSnapshot = {
  entries: [
    {
      model_name: 'A',
      version: 'ver-A',
      configured: {
        ModelRatio: 2,
        CompletionRatio: 4,
        'billing_setting.plugin_billing_expr': { some_plugin: 'p * 1' },
      },
    },
    {
      model_name: 'B',
      version: 'ver-B',
      configured: { ModelRatio: 1 },
    },
  ],
  empty_version: 'empty-ver',
};

const originalAdapter = API.defaults.adapter;
let rejectPatch = false;
let requests: { method: string; url: string; body: unknown }[];

const adapter: AxiosAdapter = (
  config: InternalAxiosRequestConfig<unknown, unknown>,
): Promise<AxiosResponse<unknown, unknown, object, unknown>> => {
  const body: unknown =
    typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
  requests.push({ method: config.method || '', url: config.url || '', body });
  const response = {
    data: { success: true, data: config.method === 'get' ? snapshot : {} },
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  };
  if (config.method === 'patch' && rejectPatch) {
    return Promise.reject(
      new AxiosError<unknown, unknown, unknown>(
        'model pricing changed; reload',
        'ERR_BAD_REQUEST',
        config,
        undefined,
        {
          ...response,
          status: 409,
          data: { success: false, message: 'model pricing changed; reload' },
        },
      ),
    );
  }
  return Promise.resolve(response);
};

function setup() {
  const refresh = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const hook = renderHook(() =>
    useModelPricingEditorState({ options: baseOptions, refresh, t: i18n.t }),
  );
  return { ...hook, refresh };
}

async function selectAndEditInput(
  hook: ReturnType<typeof setup>,
  name: string,
  price: string,
): Promise<void> {
  await waitFor(() =>
    expect(
      requests.some((request) => request.url === '/api/option/model_pricing'),
    ).toBe(true),
  );
  act(() => hook.result.current.setSelectedModelName(name));
  act(() => hook.result.current.handleNumericFieldChange('inputPrice', price));
  act(() => hook.result.current.handleSubmit());
}

describe('useModelPricingEditorState versioned incremental saving', () => {
  beforeEach(async () => {
    requests = [];
    rejectPatch = false;
    API.defaults.adapter = adapter;
    await i18n.changeLanguage('en');
  });

  afterEach(async () => {
    API.defaults.adapter = originalAdapter;
    await act(() =>
      Promise.resolve().then(() => {
        Toast.destroyAll();
      }),
    );
  });

  it('fetches the model pricing snapshot when the editor opens', async () => {
    setup();
    await waitFor(() =>
      expect(requests).toEqual([
        { method: 'get', url: '/api/option/model_pricing', body: undefined },
      ]),
    );
  });

  it('PATCHes only dirty models after confirmation and retains provider overrides', async () => {
    const hook = setup();
    await selectAndEditInput(hook, 'A', '3');
    expect(
      requests.filter((request) => request.method === 'patch'),
    ).toHaveLength(0);
    expect(hook.result.current.priceReview).toHaveLength(1);
    await act(async () => hook.result.current.confirmPriceReview());
    expect(requests.filter((request) => request.method === 'patch')).toEqual([
      {
        method: 'patch',
        url: '/api/option/model_pricing',
        body: {
          changes: [
            {
              model_name: 'A',
              expected_version: 'ver-A',
              pricing: {
                ModelRatio: 1.5,
                CompletionRatio: 5.333333333333,
                'billing_setting.plugin_billing_expr': { some_plugin: 'p * 1' },
              },
            },
          ],
        },
      },
    ]);
    expect(requests.some((request) => request.method === 'put')).toBe(false);
    expect(hook.refresh).toHaveBeenCalledOnce();
  });

  it('does not send a save request for an unchanged draft', async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.models).toHaveLength(2));
    act(() => hook.result.current.handleSubmit());
    expect(requests.some((request) => request.method === 'patch')).toBe(false);
    expect(hook.result.current.priceReview).toBeNull();
  });

  it('uses empty_version when saving a newly configured model', async () => {
    const hook = setup();
    await waitFor(() => expect(hook.result.current.models).toHaveLength(2));
    act(() => {
      hook.result.current.addModel('C');
    });
    act(() => hook.result.current.handleNumericFieldChange('inputPrice', '6'));
    act(() => hook.result.current.handleSubmit());
    await act(async () => hook.result.current.confirmPriceReview());
    const request = requests.find((entry) => entry.method === 'patch');
    expect(request?.body).toEqual({
      changes: [
        {
          model_name: 'C',
          expected_version: 'empty-ver',
          pricing: { ModelRatio: 3 },
        },
      ],
    });
  });

  it('keeps the edited draft and review open after a 409 version conflict', async () => {
    rejectPatch = true;
    const hook = setup();
    await selectAndEditInput(hook, 'A', '3');
    await act(async () => hook.result.current.confirmPriceReview());
    expect(
      (await screen.findAllByText(/model pricing changed; reload/)).length,
    ).toBeGreaterThan(0);
    expect(hook.refresh).not.toHaveBeenCalled();
    expect(
      hook.result.current.models.find((model) => model.name === 'A')
        ?.inputPrice,
    ).toBe('3');
    expect(hook.result.current.priceReview).toHaveLength(1);
  });

  it('distinguishes removed overrides from explicit zero prices in a patch', async () => {
    const hook = setup();
    await selectAndEditInput(hook, 'A', '0');
    act(() =>
      hook.result.current.handleOptionalFieldToggle('completionPrice', false),
    );
    act(() => hook.result.current.handleSubmit());
    await act(async () => hook.result.current.confirmPriceReview());
    const body = requests.find((request) => request.method === 'patch')?.body;
    expect(body).toEqual({
      changes: [
        {
          model_name: 'A',
          expected_version: 'ver-A',
          pricing: {
            ModelRatio: 0,
            'billing_setting.plugin_billing_expr': { some_plugin: 'p * 1' },
          },
        },
      ],
    });
    expect(isObject(body)).toBe(true);
    expect(diffPricingValues({ ModelRatio: 0 }, {})).toEqual(['ModelRatio']);
    expect(diffPricingValues({}, { CacheRatio: null })).toEqual(['CacheRatio']);
  });
});
