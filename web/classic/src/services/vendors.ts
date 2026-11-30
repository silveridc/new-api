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

import { API } from '../helpers/api-client';
import { translateServerText } from '../helpers';
import {
  isObject,
  isNumber,
  isString,
  optional,
  isList,
  serverMessage,
  serviceText,
} from './dto';

export type VendorAction = 'assign' | 'merge' | 'delete';
export interface Vendor {
  id: number;
  name?: string;
  description?: string;
  icon?: string;
  status?: number;
  model_count?: number;
  version?: string;
  created_time?: number;
  updated_time?: number;
}
export interface VendorOperation {
  action?: VendorAction;
  vendor_ids?: number[];
  model_ids?: number[];
  target_vendor_id?: number;
  expected_version?: string;
}
export interface VendorAssignmentModel {
  id: number;
  model_name?: string;
  name_rule?: number;
  vendor_id?: number;
  vendor_name?: string;
  updated_time?: number;
}
export interface VendorOperationPreview {
  action: string;
  sources: Vendor[];
  target: Vendor | null;
  models: VendorAssignmentModel[];
  version: string;
}
export interface VendorOperationResult {
  updated_models: number[] | null;
  deleted_vendors: number[] | null;
}
export interface VendorSearchQuery {
  keyword?: string;
  association?: string;
  page?: number;
  pageSize?: number;
}
export interface VendorPage {
  items: Vendor[];
  total: number;
}
export class VendorApiError extends Error {
  code = '';
  referenceCounts: Record<string, number> | null = null;
}
export const VENDOR_ACTION: { [K in VendorAction]: K } = {
  assign: 'assign',
  merge: 'merge',
  delete: 'delete',
};
export const VENDOR_CONFLICT = 'VENDOR_CONFLICT';
export const VENDOR_REFERENCED = 'VENDOR_REFERENCED';

function isVendor(value: unknown): value is Vendor {
  return (
    isObject(value) &&
    isNumber(value.id) &&
    ['name', 'description', 'icon', 'version'].every((key) =>
      optional(value[key], isString),
    ) &&
    ['model_count', 'status', 'created_time', 'updated_time'].every((key) =>
      optional(value[key], isNumber),
    )
  );
}
function isAssignment(value: unknown): value is VendorAssignmentModel {
  return (
    isObject(value) &&
    isNumber(value.id) &&
    optional(value.model_name, isString) &&
    optional(value.vendor_name, isString) &&
    ['name_rule', 'vendor_id', 'updated_time'].every((key) =>
      optional(value[key], isNumber),
    )
  );
}
function isPreview(value: unknown): value is VendorOperationPreview {
  return (
    isObject(value) &&
    isString(value.action) &&
    isString(value.version) &&
    isList(value.sources, isVendor) &&
    (value.target === null || isVendor(value.target)) &&
    isList(value.models, isAssignment)
  );
}
function isResult(value: unknown): value is VendorOperationResult {
  return (
    isObject(value) &&
    (value.updated_models === null || isList(value.updated_models, isNumber)) &&
    (value.deleted_vendors === null || isList(value.deleted_vendors, isNumber))
  );
}
function isCounts(value: unknown): value is Record<string, number> {
  return isObject(value) && Object.values(value).every(isNumber);
}

/** Keep 409 conflict codes and reference counts accessible to callers. */
function buildVendorError(payload: unknown): VendorApiError {
  const body = isObject(payload) ? payload : {};
  const error = new VendorApiError(serverMessage(body.message, ''));
  error.code = isString(body.code) ? body.code : '';
  error.referenceCounts = isCounts(body.reference_counts)
    ? body.reference_counts
    : null;
  return error;
}
async function requestVendorOperation(
  url: string,
  operation: VendorOperation,
): Promise<unknown> {
  let response;
  try {
    response = await API.post(url, operation);
  } catch (error) {
    const failure =
      isObject(error) && isObject(error.response) ? error.response : undefined;
    if (failure?.data) throw buildVendorError(failure.data);
    throw error;
  }
  const body = response.data;
  if (!isObject(body) || !body.success) throw buildVendorError(body);
  return body.data;
}
export async function searchVendors({
  keyword = '',
  association = '',
  page = 1,
  pageSize = 20,
}: VendorSearchQuery = {}): Promise<VendorPage> {
  const params: {
    p: number;
    page_size: number;
    keyword?: string;
    association?: string;
  } = { p: page, page_size: pageSize };
  if (keyword) params.keyword = keyword;
  if (association) params.association = association;
  let response;
  try {
    response = await API.get('/api/vendors/search', { params });
  } catch (error) {
    const failure =
      isObject(error) && isObject(error.response) ? error.response : undefined;
    if (failure?.data) throw buildVendorError(failure.data);
    throw error;
  }
  const body = response.data;
  if (!isObject(body) || !body.success) throw buildVendorError(body);
  const data = isObject(body.data) ? body.data : {};
  const items: unknown = data.items || [];
  const total: unknown = data.total || 0;
  if (!isList(items, isVendor) || !isNumber(total))
    throw buildVendorError(body);
  return { items, total };
}
export async function previewVendorOperation(
  operation: VendorOperation,
): Promise<VendorOperationPreview> {
  const data = await requestVendorOperation(
    '/api/vendors/operations/preview',
    operation,
  );
  if (!isPreview(data)) throw buildVendorError(undefined);
  return data;
}
export async function applyVendorOperation(
  operation: VendorOperation,
): Promise<VendorOperationResult> {
  const data = await requestVendorOperation(
    '/api/vendors/operations',
    operation,
  );
  if (!isResult(data)) throw buildVendorError(undefined);
  return data;
}
export function getVendorErrorText(
  error: unknown,
  t: (key: string, params?: { count: number }) => string,
): string {
  const failure = isObject(error) ? error : {};
  if (failure.code === VENDOR_REFERENCED) {
    const counts = isCounts(failure.referenceCounts)
      ? failure.referenceCounts
      : {};
    const count = Object.values(counts).reduce((sum, value) => sum + value, 0);
    return t('所选供应商仍关联 {{count}} 个模型，请先转移或解除关联。', {
      count,
    });
  }
  if (failure.code === VENDOR_CONFLICT)
    return t('供应商数据已变更，请重新预览后再执行。');
  if (failure.message)
    return translateServerText(serviceText(failure.message)) || t('操作失败');
  return t('操作失败');
}
