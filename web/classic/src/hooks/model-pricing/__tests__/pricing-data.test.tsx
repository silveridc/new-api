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

import { beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosHeaders } from 'axios';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { ReactElement, ReactNode } from 'react';
import { API } from '../../../helpers/api-client';
import { StatusContext } from '../../../context/Status';
import type {
  PricingModelRow,
  PricingResponseDTO,
} from '../../../types/model-pricing';
import { isPricingResponseDTO } from '../../../types/model-pricing';
import { useModelPricingData } from '../useModelPricingData';
import { usePricingFilterCounts } from '../usePricingFilterCounts';

beforeAll(async () => {
  await i18next
    .use(initReactI18next)
    .init({ lng: 'zh', fallbackLng: false, resources: {} });
});

function pricingFixture(): PricingResponseDTO {
  return {
    success: true,
    data: [
      {
        model_name: 'gpt-free-cache',
        quota_type: 0,
        model_ratio: 1,
        model_price: -1,
        completion_ratio: 2,
        cache_ratio: 0,
        enable_groups: ['standard'],
        supported_endpoint_types: ['openai'],
        vendor_id: 1,
      },
    ],
    vendors: [{ id: 1, name: 'OpenAI', description: 'provider' }],
    group_ratio: { standard: 1 },
    usable_group: { standard: 'Standard' },
    supported_endpoint: {
      openai: { path: '/v1/chat/completions', method: 'POST' },
    },
  };
}

function StatusWrapper({ children }: { children: ReactNode }): ReactElement {
  return (
    <StatusContext.Provider
      value={[
        {
          status: {
            price: 2,
            usd_exchange_rate: 8,
            custom_currency_exchange_rate: 3,
            custom_currency_symbol: '¤',
            quota_display_type: 'USD',
          },
        },
        () => undefined,
      ]}
    >
      {children}
    </StatusContext.Provider>
  );
}

describe('public pricing data and filters', () => {
  it('narrows wire metadata independently of table identities and rejects malformed dynamic schema', () => {
    const response = pricingFixture();
    expect(isPricingResponseDTO(response)).toBe(true);
    expect(isPricingResponseDTO({ ...response, vendors: null })).toBe(true);
    expect(
      isPricingResponseDTO({
        ...response,
        data: [
          {
            ...response.data[0],
            billing_usage_schema: { seconds: { enum: [false] } },
          },
        ],
      }),
    ).toBe(false);
  });

  it('loads vendor and endpoint metadata and preserves recharge and currency display calculations', async () => {
    const adapter = API.defaults.adapter;
    API.defaults.adapter = (config) =>
      Promise.resolve({
        data: pricingFixture(),
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      });
    try {
      const { result } = renderHook(() => useModelPricingData(), {
        wrapper: StatusWrapper,
      });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.models[0]).toMatchObject({
        key: 'gpt-free-cache',
        vendor_name: 'OpenAI',
        vendor_description: 'provider',
        cache_ratio: 0,
      });
      expect(result.current.endpointMap.openai?.path).toBe(
        '/v1/chat/completions',
      );
      expect(result.current.displayPrice(4)).toBe('$4.000');

      act(() => result.current.setShowWithRecharge(true));
      expect(result.current.displayPrice(4)).toBe('$1.000');
      act(() => result.current.setCurrency('CNY'));
      expect(result.current.displayPrice(4)).toBe('¥8.000');
      act(() => result.current.setCurrency('CUSTOM'));
      expect(result.current.displayPrice(4)).toBe('¤3.000');
    } finally {
      API.defaults.adapter = adapter;
    }
  });

  it('excludes only the current filter dimension from each cross-filter count', () => {
    const base = pricingFixture().data[0];
    const models: PricingModelRow[] = [
      {
        ...base,
        key: 'first',
        model_name: 'first',
        vendor_name: 'OpenAI',
        tags: 'Vision; Audio',
      },
      {
        ...base,
        key: 'second',
        model_name: 'second',
        vendor_name: 'Other',
        quota_type: 0,
        tags: 'vision',
      },
    ];
    const { result } = renderHook(() =>
      usePricingFilterCounts({
        models,
        filterVendor: 'OpenAI',
        filterTag: 'vision',
        filterQuotaType: 0,
      }),
    );

    expect(result.current.vendorModels.map((model) => model.key)).toEqual([
      'first',
      'second',
    ]);
    expect(result.current.quotaTypeModels.map((model) => model.key)).toEqual([
      'first',
    ]);
    expect(result.current.tagModels.map((model) => model.key)).toEqual([
      'first',
    ]);
  });
});
