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
  isObject,
  isString,
  isStringMap,
  isList,
  optional,
  serviceText,
} from './dto';

export type LocalizedText = string | Record<string, string>;
export type UsageFact = number | boolean | string;
export interface UsageFieldSchema {
  type?: string;
  unit?: string;
  unitLabel?: LocalizedText;
  enum?: string[];
  description?: LocalizedText;
  enumLabels?: Record<string, LocalizedText>;
}
export type UsageSchema = Record<string, UsageFieldSchema>;
export interface UsageExample {
  label: LocalizedText;
  facts: Record<string, UsageFact>;
}
export interface UsageProfile {
  models: string[];
  schema: UsageSchema;
  examples?: UsageExample[];
}
export interface BillingPluginVariant {
  plugin_key?: string;
  plugin_name?: string;
  icon?: string;
  compatible?: boolean;
  configured?: string;
  effective?: string;
  billing_mode?: string;
  billing_expr?: string;
  billing_usage_schema?: UsageSchema | null;
  billing_usage_examples?: UsageExample[] | null;
}
export interface ModelUsageData {
  model_name?: string;
  billing_mode?: string;
  billing_usage_schema?: UsageSchema | null;
  billing_usage_examples?: UsageExample[] | null;
  billing_plugin_variants?: BillingPluginVariant[] | null;
}
export interface UsageSchemaRow {
  key: string;
  field: string;
  type: string;
  unit: string;
  description: string;
  enum_values: { value: string; label: string }[];
}
export interface UsageDisplayExample {
  label: LocalizedText;
  facts: Record<string, UsageFact>;
}
export interface UsageSection {
  key: string;
  title: string;
  rows: UsageSchemaRow[];
  examples: UsageDisplayExample[];
}
export function isLocalizedText(value: unknown): value is LocalizedText {
  return isString(value) || isStringMap(value);
}
export function isUsageSchema(value: unknown): value is UsageSchema {
  return (
    isObject(value) &&
    Object.values(value).every(
      (field) =>
        isObject(field) &&
        optional(field.type, isString) &&
        optional(field.unit, isString) &&
        optional(field.unitLabel, isLocalizedText) &&
        optional(field.description, isLocalizedText) &&
        (field.enum === undefined || isList(field.enum, isString)) &&
        (field.enumLabels === undefined ||
          (isObject(field.enumLabels) &&
            Object.values(field.enumLabels).every(isLocalizedText))),
    )
  );
}
export function isUsageExample(value: unknown): value is UsageExample {
  return (
    isObject(value) &&
    isLocalizedText(value.label) &&
    isObject(value.facts) &&
    Object.values(value.facts).every(
      (fact) =>
        typeof fact === 'number' ||
        typeof fact === 'boolean' ||
        typeof fact === 'string',
    )
  );
}
export function isUsageProfile(value: unknown): value is UsageProfile {
  return (
    isObject(value) &&
    isList(value.models, isString) &&
    isUsageSchema(value.schema) &&
    (value.examples === undefined || isList(value.examples, isUsageExample))
  );
}

/**
 * 计费用量 Schema（usage schema）展示层服务。契约来源：
 * - 新版前端 web/src/features/pricing/types.ts billing_usage_schema
 *   与 web/src/features/model-pricing/api.ts ModelPricingPluginVariant
 * - 后端 /api/pricing 响应（controller/pricing.go GetPricing）：
 *   Pricing.BillingUsageSchema / Pricing.BillingUsageExamples /
 *   Pricing.BillingPluginVariants[].BillingUsageSchema
 * - 后端 pkg/jsplugin/registry.go:51 LocalizedText（对象 { lang: text }）、
 *   :172 UsageExample { label, facts }、:189 UsageFieldSchema
 *   { type, unit, unitLabel, enum, description, enumLabels }。
 */

/**
 * LocalizedText 可能是对象（{ zh: '…', en: '…' }）或旧版字符串。
 * 依次尝试请求语言 → 中文 → 英文 → 任意首个值。
 */
export function pickLocalizedText(value: unknown, lang?: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (isObject(value)) {
    const candidates = [lang, lang?.split('-')[0], 'zh', 'zh-CN', 'en'];
    for (const key of candidates) {
      if (key && typeof value[key] === 'string' && value[key])
        return value[key];
    }
    const first = Object.values(value).find(
      (v) => typeof v === 'string' && v.length > 0,
    );
    return typeof first === 'string' ? first : '';
  }
  return serviceText(value);
}

/**
 * 把 UsageFieldSchema map 展平为表格行（保持字段名字母序，稳定渲染）。
 */
export function buildUsageSchemaRows(
  schema: UsageSchema | null | undefined,
  lang = 'zh',
): UsageSchemaRow[] {
  if (!schema || typeof schema !== 'object') return [];
  return Object.entries(schema)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([field, def]) => {
      const d = def || {};
      return {
        key: field,
        field,
        type: d.type || '-',
        unit:
          pickLocalizedText(d.unitLabel, lang) ||
          pickLocalizedText(d.unit, lang) ||
          '-',
        description: pickLocalizedText(d.description, lang) || '-',
        enum_values: Array.isArray(d.enum)
          ? d.enum.map((value) => ({
              value,
              label: pickLocalizedText(d.enumLabels?.[value], lang) || value,
            }))
          : [],
      };
    });
}

/**
 * 计费插件变体（billing_plugin_variants）展示行。
 */
export function buildPluginVariantRows(
  variants: BillingPluginVariant[] | null | undefined,
  lang = 'zh',
) {
  if (!Array.isArray(variants)) return [];
  return variants.map((variant) => ({
    key: variant?.plugin_key || variant?.plugin_name || '-',
    plugin_key: variant?.plugin_key || '-',
    plugin_name: variant?.plugin_name || '-',
    icon: variant?.icon || '',
    compatible: variant?.compatible !== false,
    configured: variant?.configured || '',
    effective: variant?.effective || '',
    schema_rows: buildUsageSchemaRows(variant?.billing_usage_schema, lang),
    examples: Array.isArray(variant?.billing_usage_examples)
      ? variant.billing_usage_examples.map((example) => ({
          label:
            pickLocalizedText(example?.label, lang) || example?.label || '-',
          facts: example?.facts || {},
        }))
      : [],
  }));
}

/**
 * 汇总一个模型上所有需要展示的 usage schema（主 schema + 各插件变体）。
 */
export function collectModelUsageSchemas(
  modelData: ModelUsageData | null | undefined,
  lang = 'zh',
): UsageSection[] {
  if (!modelData || typeof modelData !== 'object') return [];
  const sections: UsageSection[] = [];
  const mainRows = buildUsageSchemaRows(modelData.billing_usage_schema, lang);
  if (mainRows.length > 0) {
    sections.push({
      key: 'main',
      title: modelData.billing_mode === 'tiered_expr' ? '动态计费' : '计费用量',
      rows: mainRows,
      examples: Array.isArray(modelData.billing_usage_examples)
        ? modelData.billing_usage_examples.map((example) => ({
            label:
              pickLocalizedText(example?.label, lang) || example?.label || '-',
            facts: example?.facts || {},
          }))
        : [],
    });
  }
  for (const variant of buildPluginVariantRows(
    modelData.billing_plugin_variants,
    lang,
  )) {
    if (variant.schema_rows.length === 0) continue;
    sections.push({
      key: `plugin-${variant.plugin_key}`,
      title: variant.plugin_name,
      rows: variant.schema_rows,
      examples: variant.examples,
    });
  }
  return sections;
}
