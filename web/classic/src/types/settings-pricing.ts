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

import type { TFunction } from 'i18next';
import type {
  RuleConditionInput,
  RuleGroup,
} from '../pages/Setting/Ratio/components/requestRuleExpr';
import type { JsonValue } from './channels';
import type { SettingsPageProps } from './settings-pages';

export type NumericPriceKey =
  | 'ModelPrice'
  | 'ModelRatio'
  | 'CompletionRatio'
  | 'CacheRatio'
  | 'CreateCacheRatio'
  | 'ImageRatio'
  | 'AudioRatio'
  | 'AudioCompletionRatio';
export type PricingKey =
  | NumericPriceKey
  | 'billing_setting.billing_mode'
  | 'billing_setting.billing_expr';
/** Missing is inherited, null deletes an override, and zero is a configured free price. */
export type PricingValues = Partial<Record<PricingKey, number | string | null>>;
export type PricingConfiguration = Record<string, JsonValue | undefined>;
export interface PricingSnapshotEntry {
  model_name: string;
  version: string;
  configured: PricingConfiguration;
}
export interface PricingSnapshot {
  entries?: PricingSnapshotEntry[];
  empty_version?: string;
}
export interface PricingChange {
  model_name: string;
  expected_version: string;
  pricing: PricingConfiguration;
}
export interface PricingReview {
  name: string;
  lines: { key: PricingKey; before: string; after: string }[];
  change: PricingChange;
}
export interface ModelPricingSourceMaps {
  ModelPrice: Record<string, unknown>;
  ModelRatio: Record<string, unknown>;
  CompletionRatio: Record<string, unknown>;
  CompletionRatioMeta: Record<string, unknown>;
  CacheRatio: Record<string, unknown>;
  CreateCacheRatio: Record<string, unknown>;
  ImageRatio: Record<string, unknown>;
  AudioRatio: Record<string, unknown>;
  AudioCompletionRatio: Record<string, unknown>;
  ModelBillingMode: Record<string, unknown>;
  ModelBillingExpr: Record<string, unknown>;
}
export type ModelBillingMode = 'per-token' | 'per-request' | 'tiered_expr';
export interface PricingEditorModel {
  name: string;
  billingMode: ModelBillingMode;
  fixedPrice: string;
  inputPrice: string;
  completionPrice: string;
  lockedCompletionRatio: string;
  completionRatioLocked: boolean;
  cachePrice: string;
  createCachePrice: string;
  imagePrice: string;
  audioInputPrice: string;
  audioOutputPrice: string;
  billingExpr: string;
  requestRuleExpr: string;
  rawRatios: {
    modelRatio: string;
    completionRatio: string;
    cacheRatio: string;
    createCacheRatio: string;
    imageRatio: string;
    audioRatio: string;
    audioCompletionRatio: string;
  };
  hasConflict: boolean;
}
export type OptionalPriceField =
  | 'completionPrice'
  | 'cachePrice'
  | 'createCachePrice'
  | 'imagePrice'
  | 'audioInputPrice'
  | 'audioOutputPrice';
export type NumericPriceField =
  OptionalPriceField | 'fixedPrice' | 'inputPrice';
export type OptionalPriceToggles = Partial<Record<OptionalPriceField, boolean>>;
export interface PricingEditorProps extends SettingsPageProps {
  candidateModelNames?: string[];
  filterMode?: 'all' | 'unset';
  allowAddModel?: boolean;
  allowDeleteModel?: boolean;
  showConflictFilter?: boolean;
  listDescription?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}
export interface PricingEditorHookProps extends SettingsPageProps {
  candidateModelNames?: string[];
  filterMode?: 'all' | 'unset';
  t: TFunction;
}
export interface VisualCondition {
  var: string;
  op: string;
  value: number | string;
}
export type VisualPriceField =
  | 'input_unit_cost'
  | 'output_unit_cost'
  | 'cache_read_unit_cost'
  | 'cache_create_unit_cost'
  | 'cache_create_1h_unit_cost'
  | 'image_unit_cost'
  | 'image_output_unit_cost'
  | 'audio_input_unit_cost'
  | 'audio_output_unit_cost';
export type VisualTier = Partial<Record<VisualPriceField, number | string>> & {
  conditions: VisualCondition[];
  label?: string;
  cache_mode?: string;
};
export interface VisualPricingConfig {
  tiers: VisualTier[];
}
export interface VisualTierUpdater {
  <Key extends keyof VisualTier>(
    index: number,
    field: Key,
    value: VisualTier[Key],
  ): void;
  (index: number, patch: Partial<VisualTier>): void;
}
export interface PricingPreset {
  key: string;
  label: string;
  expr: string;
  requestRules?: { conditions: RuleConditionInput[]; multiplier: string }[];
}
export interface TieredEditorProps {
  model: Pick<PricingEditorModel, 'name' | 'billingExpr'>;
  onExprChange: (value: string) => void;
  requestRuleExpr?: string;
  onRequestRuleExprChange: (value: string) => void;
  t: TFunction;
}
export interface ExtraTokenValues {
  cacheReadTokens?: number;
  cacheCreateTokens?: number;
  cacheCreate1hTokens?: number;
  imageTokens?: number;
  imageCacheTokens?: number;
  imageOutputTokens?: number;
  audioInputTokens?: number;
  audioOutputTokens?: number;
}
export interface RatioSyncChannel {
  id: number;
  name: string;
  base_url?: string;
  type?: number;
  status?: number;
}
export interface RatioSyncChannelOption {
  key: number;
  label: string;
  value: number;
  disabled: boolean;
  _originalData: RatioSyncChannel;
}
export type RatioSyncValue = number | string | null | undefined;
export interface RatioDifference {
  current?: RatioSyncValue;
  upstreams?: Record<string, RatioSyncValue>;
  confidence?: Record<string, boolean>;
}
export type RatioDifferences = Record<string, Record<string, RatioDifference>>;
export type RatioResolutions = Record<string, Record<string, RatioSyncValue>>;
export type RatioSyncMaps = Record<string, Record<string, RatioSyncValue>>;
export interface RatioSyncRow {
  key: string;
  model: string;
  ratioTypes: Record<string, RatioDifference>;
  billingConflict: boolean;
}
export interface RatioSyncConflict {
  channel: string;
  model: string;
  current: string;
  newVal: string;
}
export interface RatioSyncResult {
  differences?: RatioDifferences;
  test_results?: { name: string; status: string; error?: string }[];
}

export interface GroupTableRow {
  _id: string;
  name: string;
  ratio: number | string;
  selectable: boolean;
  description: string;
}
export interface AutoGroupItem {
  _id: string;
  name: string;
}
export interface GroupRatioRule {
  _id: string;
  userGroup: string;
  usingGroup: string;
  ratio: number | string;
}
export interface GroupUsableRule {
  _id: string;
  userGroup: string;
  op: string;
  targetGroup: string;
  description: string;
}
export interface GroupRulesProps {
  value?: string | number | boolean;
  groupNames?: string[];
  onChange?: (value: string) => void;
}
export interface RequestRulesEditorProps {
  groups: RuleGroup[];
}
