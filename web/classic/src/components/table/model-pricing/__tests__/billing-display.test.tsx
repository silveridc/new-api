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
  beforeAll,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
} from 'vitest';
import { render } from '@testing-library/react';
import i18next from 'i18next';
import {
  parseTiersFromExpr,
  renderAudioModelPrice,
  renderClaudeModelPrice,
  renderModelPrice,
  renderModelPriceSimple,
  renderQuota,
  renderTieredModelPriceSimple,
} from '../../../../helpers/render';
import { calculateModelPrice } from '../../../../helpers/utils';
import type {
  BillingSummarySegment,
  ModelPriceOptions,
} from '../../../../types/pricing-display';
import type { PricingModelDTO } from '../../../../types/model-pricing';

beforeAll(async () => {
  await i18next.init({ lng: 'zh', fallbackLng: false, resources: {} });
});

beforeEach(() => {
  localStorage.setItem('quota_display_type', 'USD');
  localStorage.setItem('quota_per_unit', '500000');
});

describe('billing display contracts', () => {
  it('returns distinct text and segment contracts while preserving explicit free pricing', () => {
    const options: ModelPriceOptions = { model_price: 0, group_ratio: 0 };
    const text = renderModelPriceSimple({ ...options, outputMode: 'text' });
    const segments = renderModelPriceSimple({
      ...options,
      outputMode: 'segments',
    });

    expectTypeOf(text).toEqualTypeOf<string>();
    expectTypeOf(segments).toEqualTypeOf<BillingSummarySegment[]>();
    expect(text).toBe('模型价格：$0.000000，分组倍率 0x');
    expect(segments).toEqual([
      { tone: 'primary', text: '分组倍率 0x' },
      { tone: 'secondary', text: '模型价格 $0' },
    ]);
  });

  it('uses an explicit zero personal multiplier and keeps split cache writes separate', () => {
    const segments = renderModelPriceSimple({
      model_ratio: 1,
      group_ratio: 2,
      user_group_ratio: 0,
      cache_creation_tokens: 999,
      cache_creation_ratio: 9,
      cache_creation_tokens_5m: 20,
      cache_creation_ratio_5m: 1.25,
      cache_creation_tokens_1h: 10,
      cache_creation_ratio_1h: 2,
      provider: 'claude',
      outputMode: 'segments',
    });

    expect(segments.map((segment) => segment.text)).toEqual([
      '专属倍率 0x',
      '输入 $2 / 1M tokens',
      '5m缓存创建 $2.5 / 1M tokens',
      '1h缓存创建 $4 / 1M tokens',
    ]);
  });

  it('retains the different included-cache and separate-cache provider totals', () => {
    const options: ModelPriceOptions = {
      prompt_tokens: 1000,
      completion_tokens: 500,
      model_ratio: 1,
      completion_ratio: 4,
      group_ratio: 2,
      cache_tokens: 200,
      cache_ratio: 0.25,
    };
    const openai = render(<>{renderModelPrice(options)}</>);
    expect(openai.container.textContent).toContain('= $0.011400');
    openai.unmount();

    const claude = render(<>{renderClaudeModelPrice(options)}</>);
    expect(claude.container.textContent).toContain('= $0.012200');
  });

  it('rounds the audio multiplier before calculating the existing audio charge', () => {
    const view = render(
      <>
        {renderAudioModelPrice({
          model_ratio: 1,
          group_ratio: 1,
          audio_input: 1000000,
          audio_ratio: '0.33333349',
        })}
      </>,
    );

    expect(view.container.textContent).toContain(
      '音频输入价格：$0.666666 / 1M tokens',
    );
    expect(view.container.textContent).toContain('= $0.666666');
  });

  it('keeps missing ratios absent instead of confusing them with explicit zero prices', () => {
    const record: PricingModelDTO = {
      model_name: 'free-cache',
      quota_type: 0,
      model_ratio: 1,
      completion_ratio: 2,
      model_price: -1,
      enable_groups: ['standard', 'free'],
      cache_ratio: 0,
    };
    const price = calculateModelPrice({
      record,
      selectedGroup: 'all',
      groupRatio: { standard: 2, free: 0 },
      tokenUnit: 'M',
      displayPrice: (value) => `$${value.toFixed(3)}`,
      currency: 'USD',
    });

    expect(price.usedGroup).toBe('free');
    expect(price.usedGroupRatio).toBe(0);
    expect(price.inputPrice).toBe('$0.0000');
    expect(price.cachePrice).toBe('$0.0000');
    expect(price.createCachePrice).toBeNull();
  });

  it('parses context conditions without replacing len and preserves tiered text mode as an empty list', () => {
    const expression =
      'v1:len <= 200000 ? tier("short", p * 3 + c * 15 + cr * 0.3) : tier("long", p * 6 + c * 22.5)';
    const tiers = parseTiersFromExpr(expression);
    expect(
      tiers.map((tier) => [tier.label, tier.inputPrice, tier.outputPrice]),
    ).toEqual([
      ['short', 3, 15],
      ['long', 6, 22.5],
    ]);
    expect(tiers[0].conditions).toEqual([
      { var: 'len', op: '<=', value: 200000 },
    ]);
    expect(
      renderTieredModelPriceSimple({
        expr_b64: btoa(expression),
        matched_tier: 'short',
        group_ratio: 1,
        outputMode: 'text',
      }),
    ).toEqual([]);
  });

  it('retains the minimum-positive quota rounding and custom exchange conversion', () => {
    expect(renderQuota(1, 2)).toBe('$0.01');
    expect(renderQuota(0, 2)).toBe('$0.00');
    localStorage.setItem('quota_display_type', 'CUSTOM');
    localStorage.setItem(
      'status',
      JSON.stringify({
        custom_currency_symbol: '¤',
        custom_currency_exchange_rate: 3,
      }),
    );
    expect(renderQuota(500000, 4)).toBe('¤3.0000');
  });
});
