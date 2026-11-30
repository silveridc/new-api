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

import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { TFunction } from 'i18next';
import type { ColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import type { ModelPricingData } from '../hooks/model-pricing/useModelPricingData';
import type {
  BillingPluginVariant,
  UsageExample,
  UsageSchema,
} from '../services/usageSchema';
import { isUsageExample, isUsageSchema } from '../services/usageSchema';
import {
  isList,
  isNumber,
  isObject,
  isString,
  isStringMap,
  optional,
} from '../services/dto';

/** Public /api/pricing fields, distinct from editable model metadata. */
export interface PricingModelDTO {
  model_name: string;
  quota_type: number;
  model_ratio: number;
  model_price: number;
  completion_ratio: number;
  enable_groups: string[];
  supported_endpoint_types?: string[] | null;
  owner_by?: string;
  description?: string;
  icon?: string;
  tags?: string;
  vendor_id?: number;
  cache_ratio?: number;
  create_cache_ratio?: number;
  image_ratio?: number;
  audio_ratio?: number;
  audio_completion_ratio?: number;
  billing_mode?: string;
  billing_expr?: string;
  billing_usage_schema?: UsageSchema | null;
  billing_usage_examples?: UsageExample[] | null;
  billing_plugin_variants?: BillingPluginVariant[] | null;
  pricing_version?: string;
  ordinary_pricing?: boolean;
}

export interface PricingVendorDTO {
  id: number;
  name: string;
  icon?: string;
  description?: string;
}

export type PricingVendorMap = Record<string, PricingVendorDTO>;
export type PricingGroupRatios = Record<string, number>;
export type PricingUsableGroups = Record<string, string>;
export interface PricingEndpointInfo {
  path?: string;
  method?: string;
}
export type PricingEndpointMap = Record<string, PricingEndpointInfo>;

/** View rows add React identity and the vendor fields resolved from vendors. */
export interface PricingModelRow extends PricingModelDTO {
  key: string;
  group_ratio?: number;
  vendor_name?: string;
  vendor_icon?: string;
  vendor_description?: string;
  /** Legacy view-only aliases; never supplied by /api/pricing. */
  id?: number;
  modelName?: string;
}

export interface PricingResponseDTO {
  success: true;
  data: PricingModelDTO[];
  vendors?: PricingVendorDTO[] | null;
  group_ratio: PricingGroupRatios;
  usable_group: PricingUsableGroups;
  supported_endpoint?: PricingEndpointMap | null;
  auto_groups?: string[] | null;
}

export type PricingQuotaFilter = 'all' | number;
export type PricingCurrency = 'USD' | 'CNY' | 'CUSTOM';
export type PricingTokenUnit = 'K' | 'M';
export type PricingViewMode = 'table' | 'card';
export type PricingSetter<Value> = Dispatch<SetStateAction<Value>>;
export type PricingRowSelection = {
  selectedRowKeys: (string | number)[];
  onChange: (
    keys?: (string | number)[],
    rows?: PricingModelRow[] | null,
  ) => void;
};

export interface PricingDisplaySettingsProps {
  showWithRecharge: boolean;
  setShowWithRecharge: (value: boolean) => void;
  currency: PricingCurrency;
  setCurrency: (value: PricingCurrency) => void;
  siteDisplayType?: string;
  showRatio: boolean;
  setShowRatio: (value: boolean) => void;
  viewMode: PricingViewMode;
  setViewMode: (value: PricingViewMode) => void;
  tokenUnit: PricingTokenUnit;
  setTokenUnit: (value: PricingTokenUnit) => void;
  loading?: boolean;
  t: TFunction;
}

export type PricingPageProps = ModelPricingData & {
  showRatio: boolean;
  setShowRatio: PricingSetter<boolean>;
  viewMode: PricingViewMode;
  setViewMode: PricingSetter<PricingViewMode>;
};

export type PricingContentProps = PricingPageProps & {
  isMobile: boolean;
  sidebarProps: PricingPageProps;
};

export type PricingSearchActionsProps = Pick<
  ModelPricingData,
  | 'selectedRowKeys'
  | 'copyText'
  | 'handleChange'
  | 'handleCompositionStart'
  | 'handleCompositionEnd'
  | 'searchValue'
> &
  Omit<PricingDisplaySettingsProps, 'loading'> & {
    isMobile?: boolean;
    setShowFilterModal?: (visible: boolean) => void;
  };

export type PricingVendorIntroProps = PricingSearchActionsProps & {
  filterVendor: string;
  models?: PricingModelRow[];
  allModels?: PricingModelRow[];
  loading?: boolean;
};

export type PricingViewProps = Pick<
  PricingPageProps,
  | 'filteredModels'
  | 'loading'
  | 'rowSelection'
  | 'pageSize'
  | 'setPageSize'
  | 'currentPage'
  | 'setCurrentPage'
  | 'selectedGroup'
  | 'groupRatio'
  | 'copyText'
  | 'setModalImageUrl'
  | 'setIsModalOpenurl'
  | 'currency'
  | 'siteDisplayType'
  | 'tokenUnit'
  | 'displayPrice'
  | 'showRatio'
  | 't'
  | 'selectedRowKeys'
  | 'setSelectedRowKeys'
  | 'openModelDetail'
  | 'searchValue'
> & { compactMode?: boolean };

export type PricingColumnOptions = Pick<
  PricingViewProps,
  | 't'
  | 'selectedGroup'
  | 'groupRatio'
  | 'copyText'
  | 'setModalImageUrl'
  | 'setIsModalOpenurl'
  | 'currency'
  | 'siteDisplayType'
  | 'tokenUnit'
  | 'displayPrice'
  | 'showRatio'
>;

export interface PricingFilterBaseProps {
  models?: PricingModelRow[];
  allModels?: PricingModelRow[];
  loading?: boolean;
  t: TFunction;
}

export interface PricingModelDetailProps {
  modelData: PricingModelRow | null;
  vendorsMap?: PricingVendorMap;
  t: TFunction;
}

export interface PricingFilterOption<Value extends string | number = string> {
  value: Value;
  label: string;
  icon?: ReactNode;
  tagCount?: number | string;
}

export interface PricingVendorSummary {
  name: string;
  icon?: string | null;
  description?: string;
  count: number;
}

export type PricingModelPriceTableProps = Pick<
  PricingPageProps,
  | 'groupRatio'
  | 'currency'
  | 'siteDisplayType'
  | 'tokenUnit'
  | 'displayPrice'
  | 'showRatio'
  | 'usableGroup'
  | 'autoGroups'
  | 't'
> & { modelData: PricingModelRow };

export type PricingDetailSideSheetProps = Omit<
  PricingModelPriceTableProps,
  'modelData'
> & {
  modelData: PricingModelRow | null;
  visible: boolean;
  onClose: () => void;
  vendorsMap: PricingVendorMap;
  endpointMap: PricingEndpointMap;
};

export interface PricingFilterCountsOptions {
  models?: PricingModelRow[];
  filterGroup?: string;
  filterQuotaType?: PricingQuotaFilter;
  filterEndpointType?: string;
  filterVendor?: string;
  filterTag?: string;
  searchValue?: string;
}

export type PricingFilterCounts = Record<
  | 'quotaTypeModels'
  | 'endpointTypeModels'
  | 'vendorModels'
  | 'tagModels'
  | 'groupCountModels',
  PricingModelRow[]
>;

export type PricingEndpointFilterProps = PricingFilterBaseProps & {
  filterEndpointType: string;
  setFilterEndpointType: (value: string) => void;
};
export type PricingGroupFilterProps = PricingFilterBaseProps & {
  filterGroup: string;
  setFilterGroup: (value: string) => void;
  usableGroup?: PricingUsableGroups;
  groupRatio?: PricingGroupRatios;
};
export type PricingQuotaFilterProps = PricingFilterBaseProps & {
  filterQuotaType: PricingQuotaFilter;
  setFilterQuotaType: (value: PricingQuotaFilter) => void;
};
export type PricingTagFilterProps = PricingFilterBaseProps & {
  filterTag: string;
  setFilterTag: (value: string) => void;
};
export type PricingVendorFilterProps = PricingFilterBaseProps & {
  filterVendor: string;
  setFilterVendor: (value: string) => void;
};
export interface PricingFilterModalContentProps {
  sidebarProps: PricingPageProps;
  t: TFunction;
}
export type PricingFilterModalProps = PricingFilterModalContentProps & {
  visible: boolean;
  onClose: () => void;
};
export interface PricingFilterModalFooterProps {
  onReset: () => void;
  onConfirm: () => void;
  t: TFunction;
}

/** Semi's text argument is untyped; callers instead read the typed row. */
export type PricingColumn<Row extends object> = Omit<
  ColumnProps<Row>,
  'render' | 'onFilter'
> & {
  render?: (value: unknown, record: Row, index: number) => ReactNode;
  onFilter?: (value?: unknown, record?: Row) => boolean;
};

function isPricingPluginVariant(value: unknown): value is BillingPluginVariant {
  return (
    isObject(value) &&
    [
      'plugin_key',
      'plugin_name',
      'icon',
      'billing_mode',
      'billing_expr',
      'configured',
      'effective',
    ].every((key) => optional(value[key], isString)) &&
    optional(
      value.compatible,
      (flag): flag is boolean => typeof flag === 'boolean',
    ) &&
    (value.billing_usage_schema == null ||
      isUsageSchema(value.billing_usage_schema)) &&
    (value.billing_usage_examples == null ||
      isList(value.billing_usage_examples, isUsageExample))
  );
}

export function isPricingModelDTO(value: unknown): value is PricingModelDTO {
  return (
    isObject(value) &&
    isString(value.model_name) &&
    ['quota_type', 'model_ratio', 'model_price', 'completion_ratio'].every(
      (key) => isNumber(value[key]),
    ) &&
    isList(value.enable_groups, isString) &&
    (value.supported_endpoint_types == null ||
      isList(value.supported_endpoint_types, isString)) &&
    [
      'owner_by',
      'description',
      'icon',
      'tags',
      'billing_mode',
      'billing_expr',
      'pricing_version',
    ].every((key) => optional(value[key], isString)) &&
    [
      'vendor_id',
      'cache_ratio',
      'create_cache_ratio',
      'image_ratio',
      'audio_ratio',
      'audio_completion_ratio',
    ].every((key) => optional(value[key], isNumber)) &&
    optional(
      value.ordinary_pricing,
      (flag): flag is boolean => typeof flag === 'boolean',
    ) &&
    (value.billing_usage_schema == null ||
      isUsageSchema(value.billing_usage_schema)) &&
    (value.billing_usage_examples == null ||
      isList(value.billing_usage_examples, isUsageExample)) &&
    (value.billing_plugin_variants == null ||
      isList(value.billing_plugin_variants, isPricingPluginVariant))
  );
}

export function isPricingResponseDTO(
  value: unknown,
): value is PricingResponseDTO {
  return (
    isObject(value) &&
    value.success === true &&
    isList(value.data, isPricingModelDTO) &&
    isObject(value.group_ratio) &&
    Object.values(value.group_ratio).every(isNumber) &&
    isStringMap(value.usable_group) &&
    (value.vendors == null ||
      isList(
        value.vendors,
        (vendor): vendor is PricingVendorDTO =>
          isObject(vendor) &&
          isNumber(vendor.id) &&
          isString(vendor.name) &&
          optional(vendor.icon, isString) &&
          optional(vendor.description, isString),
      )) &&
    (value.auto_groups == null || isList(value.auto_groups, isString)) &&
    (value.supported_endpoint == null ||
      (isObject(value.supported_endpoint) &&
        Object.values(value.supported_endpoint).every(
          (info) =>
            isObject(info) &&
            optional(info.path, isString) &&
            optional(info.method, isString),
        )))
  );
}
