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

import type {
  PricingModelDTO,
  PricingCurrency,
  PricingTokenUnit,
} from './model-pricing';

export interface CalculateModelPriceOptions {
  record: PricingModelDTO;
  selectedGroup: string;
  groupRatio: Record<string, number>;
  tokenUnit: PricingTokenUnit;
  displayPrice: (value: number) => string;
  currency: PricingCurrency;
  quotaDisplayType?: string;
  precision?: number;
}

/** Display-only calculation: absent fields remain absent on the original branch. */
export interface CalculatedModelPrice {
  usedGroup: string;
  usedGroupRatio: number;
  isDynamicPricing?: boolean;
  billingExpr?: string;
  isPerToken?: boolean;
  isTokensDisplay?: boolean;
  unitLabel?: 'K' | 'M';
  price?: string;
  inputRatio?: number | null;
  completionRatio?: number | null;
  cacheRatio?: number | null;
  createCacheRatio?: number | null;
  imageRatio?: number | null;
  audioInputRatio?: number | null;
  audioOutputRatio?: number | null;
  inputPrice?: string;
  completionPrice?: string;
  cachePrice?: string | null;
  createCachePrice?: string | null;
  imagePrice?: string | null;
  audioInputPrice?: string | null;
  audioOutputPrice?: string | null;
}

export interface ModelPriceItem {
  key: string;
  label: string;
  value: string | number | null | undefined;
  suffix: string;
  isDynamic?: boolean;
}

export type BillingDisplayMode = 'price' | 'ratio';
export type BillingOutputMode = 'text' | 'segments';

export interface BillingSummarySegment {
  tone: 'primary' | 'secondary';
  text: string;
}

export type BillingPricingField =
  | 'inputPrice'
  | 'outputPrice'
  | 'cacheReadPrice'
  | 'cacheCreatePrice'
  | 'cacheCreate1hPrice'
  | 'imagePrice'
  | 'imageOutputPrice'
  | 'audioInputPrice'
  | 'audioOutputPrice';

export type BillingPricingVariable =
  'p' | 'c' | 'cr' | 'cc' | 'cc1h' | 'img' | 'img_o' | 'ai' | 'ao';

export type BillingConditionVariable = 'p' | 'c' | 'len';
export type BillingConditionOperator = '<' | '<=' | '>' | '>=';

export interface BillingTierCondition {
  var: BillingConditionVariable;
  op: BillingConditionOperator;
  value: number;
}

export type BillingTierPrices = Record<BillingPricingField, number>;

export interface BillingTier extends BillingTierPrices {
  label: string;
  conditions: BillingTierCondition[];
}

/** Optional log fields retain the existing absent-field display semantics. */
export interface ModelPriceOptions {
  prompt_tokens?: number;
  completion_tokens?: number;
  model_ratio?: number;
  model_price?: number;
  completion_ratio?: number;
  group_ratio?: number;
  user_group_ratio?: number;
  cache_tokens?: number;
  cache_ratio?: number;
  cache_creation_tokens?: number;
  cache_creation_ratio?: number;
  cache_creation_tokens_5m?: number;
  cache_creation_ratio_5m?: number;
  cache_creation_tokens_1h?: number;
  cache_creation_ratio_1h?: number;
  image?: boolean;
  image_ratio?: number;
  image_output?: number;
  web_search?: boolean;
  web_search_call_count?: number;
  web_search_price?: number;
  file_search?: boolean;
  file_search_call_count?: number;
  file_search_price?: number;
  audio_input_seperate_price?: boolean;
  audio_input_token_count?: number;
  audio_input_price?: number;
  image_generation_call?: boolean;
  image_generation_call_price?: number;
  audio_input?: number;
  audio_output?: number;
  audio_ratio?: number | string;
  audio_completion_ratio?: number;
  is_system_prompt_overwritten?: boolean;
  provider?: 'openai' | 'claude';
  displayMode?: BillingDisplayMode;
  outputMode?: BillingOutputMode;
}

export interface TieredModelPriceOptions extends ModelPriceOptions {
  expr_b64?: string;
  matched_tier?: string;
}

export interface CurrencyDisplayConfig {
  symbol: string;
  rate: number;
  type: string;
}
