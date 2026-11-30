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

import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { API, showError, showSuccess } from '../../helpers';
import { ITEMS_PER_PAGE } from '../../constants';
import { useTableCompactMode } from '../common/useTableCompactMode';
import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type {
  RowSelectionProps,
  OnRow,
} from '@douyinfe/semi-ui/lib/es/table/interface';
import type { Vendor } from '../../services/vendors';
import type {
  BatchDeleteModelsOptions,
  EditingModel,
  ModelMetadataDTO,
  ModelMetadataRow,
  ModelsFilterValues,
  ModelAction,
  UpstreamOverwrite,
  UpstreamOverwriteOptions,
  UpstreamSyncOptions,
} from '../../types/models-tokens';
import {
  readDomainResponse,
  readModelMetadataPage,
  isDomainRecord,
  isVendorDTO,
  readUpstreamPreview,
  readUpstreamSyncResult,
  domainErrorMessage,
} from '../../types/models-tokens';
import { readDomainList } from '../../types/users-payments';

export const useModelsData = () => {
  const { t } = useTranslation();
  const [compactMode, setCompactMode] = useTableCompactMode('models');
  const [models, setModels] = useState<ModelMetadataRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePage, setActivePage] = useState(1);
  const [pageSize, setPageSize] = useState(ITEMS_PER_PAGE);
  const [searching, setSearching] = useState(false);
  const [modelCount, setModelCount] = useState(0);
  const [showEdit, setShowEdit] = useState(false);
  const [editingModel, setEditingModel] = useState<EditingModel>({
    id: undefined,
  });
  const [selectedKeys, setSelectedKeys] = useState<ModelMetadataRow[]>([]);
  const rowSelection: RowSelectionProps<ModelMetadataRow> = {
    getCheckboxProps: (record) => ({ 'aria-label': record.model_name }),
    selectedRowKeys: selectedKeys.map((model) => model.id),
    onChange: (_selectedRowKeys, selectedRows) =>
      setSelectedKeys(selectedRows ?? []),
  };
  const formInitValues: ModelsFilterValues = {
    searchKeyword: '',
    searchVendor: '',
  };
  const [formApi, setFormApi] = useState<FormApi<ModelsFilterValues> | null>(
    null,
  );
  const getFormValues = () => formApi?.getValues() || formInitValues;
  const closeEdit = () => {
    setShowEdit(false);
    setTimeout(() => setEditingModel({ id: undefined }), 500);
  };
  const setModelFormat = (items: ModelMetadataDTO[]) =>
    setModels(items.map((model) => ({ ...model, key: model.id })));
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [vendorCounts, setVendorCounts] = useState<Record<string, number>>({});
  const [activeVendorKey, setActiveVendorKey] = useState('all');
  const [showAddVendor, setShowAddVendor] = useState(false);
  const [showEditVendor, setShowEditVendor] = useState(false);
  const [showVendorManagement, setShowVendorManagement] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Partial<Vendor>>({
    id: undefined,
  });
  const [syncing, setSyncing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const vendorMap = useMemo(() => {
    const map: Record<number, Vendor> = {};
    vendors.forEach((vendor) => {
      map[vendor.id] = vendor;
    });
    return map;
  }, [vendors]);
  const loadVendors = async () => {
    try {
      const res = await API.get('/api/vendors/?page_size=1000');
      const body = readDomainResponse(res.data);
      if (body.success) {
        const data = body.data;
        setVendors(
          readDomainList(isDomainRecord(data) ? data.items : data, isVendorDTO),
        );
      }
    } catch {
      /* Keep the current list when a background vendor refresh fails. */
    }
  };
  const loadModels = async (
    page = 1,
    size = pageSize,
    vendorKey = activeVendorKey,
  ) => {
    setLoading(true);
    try {
      let url = `/api/models/?p=${page}&page_size=${size}`;
      if (vendorKey && vendorKey !== 'all')
        url = `/api/models/search?vendor=${vendorKey}&p=${page}&page_size=${size}`;
      const res = await API.get(url);
      const body = readDomainResponse(res.data);
      if (body.success) {
        const data = readModelMetadataPage(body.data);
        setActivePage(data.page || page);
        setModelCount(data.total || data.items.length);
        setModelFormat(data.items);
        if (data.vendor_counts)
          setVendorCounts({
            ...data.vendor_counts,
            all: Object.values(data.vendor_counts).reduce(
              (sum, count) => sum + count,
              0,
            ),
          });
      } else {
        showError(body.message);
        setModels([]);
      }
    } catch {
      showError(t('获取模型列表失败'));
      setModels([]);
    }
    setLoading(false);
  };
  const refresh = async (page = activePage) => {
    await loadModels(page, pageSize);
  };
  const syncUpstream = async (opts: UpstreamSyncOptions = {}) => {
    setSyncing(true);
    try {
      const res = await API.post(
        '/api/models/sync_upstream',
        opts.locale ? { locale: opts.locale } : {},
      );
      const body = readDomainResponse(res.data);
      if (body.success) {
        const data = readUpstreamSyncResult(body.data);
        showSuccess(
          t(
            `已同步：新增 ${data.created_models} 模型，新增 ${data.created_vendors} 供应商，跳过 ${data.skipped_models.length} 项`,
          ),
        );
        await loadVendors();
        await refresh();
      } else showError(body.message || t('同步失败'));
    } catch {
      showError(t('同步失败'));
    }
    setSyncing(false);
  };
  const previewUpstreamDiff = async (opts: UpstreamSyncOptions = {}) => {
    setPreviewing(true);
    try {
      const res = await API.get(
        `/api/models/sync_upstream/preview${opts.locale ? `?locale=${opts.locale}` : ''}`,
      );
      const body = readDomainResponse(res.data);
      if (body.success) return readUpstreamPreview(body.data);
      showError(body.message || t('预览失败'));
      return { missing: [], conflicts: [] };
    } catch {
      showError(t('预览失败'));
      return { missing: [], conflicts: [] };
    } finally {
      setPreviewing(false);
    }
  };
  const applyUpstreamOverwrite = async (
    payloadOrArray: UpstreamOverwrite[] | UpstreamOverwriteOptions = [],
  ) => {
    const overwrite = Array.isArray(payloadOrArray)
      ? payloadOrArray
      : payloadOrArray.overwrite || [];
    const locale = Array.isArray(payloadOrArray)
      ? undefined
      : payloadOrArray.locale;
    setSyncing(true);
    try {
      const res = await API.post('/api/models/sync_upstream', {
        overwrite,
        ...(locale ? { locale } : {}),
      });
      const body = readDomainResponse(res.data);
      if (body.success) {
        const data = readUpstreamSyncResult(body.data);
        showSuccess(
          t(
            `完成：新增 ${data.created_models} 模型，更新 ${data.updated_models} 模型，新增 ${data.created_vendors} 供应商，跳过 ${data.skipped_models.length} 项`,
          ),
        );
        await loadVendors();
        await refresh();
        return true;
      }
      showError(body.message || t('同步失败'));
      return false;
    } catch {
      showError(t('同步失败'));
      return false;
    } finally {
      setSyncing(false);
    }
  };
  const searchModels = async () => {
    const { searchKeyword = '', searchVendor = '' } = getFormValues();
    if (searchKeyword === '' && searchVendor === '') {
      await loadModels(1, pageSize);
      return;
    }
    setSearching(true);
    try {
      const res = await API.get(
        `/api/models/search?keyword=${searchKeyword}&vendor=${searchVendor}&p=1&page_size=${pageSize}`,
      );
      const body = readDomainResponse(res.data);
      if (body.success) {
        const data = readModelMetadataPage(body.data);
        setActivePage(data.page || 1);
        setModelCount(data.total || data.items.length);
        setModelFormat(data.items);
        if (data.vendor_counts)
          setVendorCounts({
            ...data.vendor_counts,
            all: Object.values(data.vendor_counts).reduce(
              (sum, count) => sum + count,
              0,
            ),
          });
      } else {
        showError(body.message);
        setModels([]);
      }
    } catch {
      showError(t('搜索模型失败'));
      setModels([]);
    }
    setSearching(false);
  };
  const manageModel = async (
    id: number,
    action: ModelAction,
    _record?: ModelMetadataRow,
  ) => {
    let res;
    switch (action) {
      case 'delete':
        res = await API.delete(`/api/models/${id}`);
        break;
      case 'enable':
        res = await API.put('/api/models/?status_only=true', { id, status: 1 });
        break;
      case 'disable':
        res = await API.put('/api/models/?status_only=true', { id, status: 0 });
        break;
    }
    const body = readDomainResponse(res.data);
    if (body.success) {
      showSuccess(t('操作成功完成！'));
      if (action === 'delete') await refresh();
      else
        setModels((prev) =>
          prev.map((model) =>
            model.id === id
              ? { ...model, status: action === 'enable' ? 1 : 0 }
              : model,
          ),
        );
    } else showError(body.message);
  };
  const handlePageChange = (page: number) => {
    setActivePage(page);
    void loadModels(page, pageSize, activeVendorKey);
  };
  useEffect(() => {
    void loadModels(1, pageSize, activeVendorKey);
  }, [activeVendorKey]);
  const handlePageSizeChange = async (size: number) => {
    setPageSize(size);
    setActivePage(1);
    await loadModels(1, size, activeVendorKey);
  };
  const handleRow: OnRow<ModelMetadataRow> = (record) => {
    if (!record) return {};
    return {
      ...(record.status !== 1
        ? { style: { background: 'var(--semi-color-disabled-border)' } }
        : {}),
      onClick: (event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('button, .semi-button')
        )
          return;
        setSelectedKeys(
          selectedKeys.some((item) => item.id === record.id)
            ? selectedKeys.filter((item) => item.id !== record.id)
            : [...selectedKeys, record],
        );
      },
    };
  };
  // POST /api/models/delete: server owns transaction, authorization, and pricing cleanup.
  const batchDeleteModels = async (options: BatchDeleteModelsOptions = {}) => {
    if (selectedKeys.length === 0) {
      showError(t('请至少选择一个模型'));
      return false;
    }
    try {
      const res = await API.post('/api/models/delete', {
        model_ids: selectedKeys.map((model) => model.id),
        remove_from_channels: Boolean(options.removeFromChannels),
        remove_pricing: Boolean(options.removePricing),
      });
      const body = readDomainResponse(res.data);
      if (!body.success) {
        showError(body.message);
        return false;
      }
      const data = body.data;
      showSuccess(
        t('成功删除 {{count}} 个模型', {
          count:
            isDomainRecord(data) && typeof data.deleted_count === 'number'
              ? data.deleted_count
              : selectedKeys.length,
        }),
      );
      setSelectedKeys([]);
      await refresh();
      return true;
    } catch (error) {
      showError(domainErrorMessage(error) || error);
      return false;
    }
  };
  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showSuccess(t('复制成功'));
    } catch {
      showError(t('复制失败'));
    }
  };
  useEffect(() => {
    void loadVendors();
  }, []);
  return {
    models,
    loading,
    searching,
    activePage,
    pageSize,
    modelCount,
    selectedKeys,
    rowSelection,
    handleRow,
    setSelectedKeys,
    showEdit,
    editingModel,
    setEditingModel,
    setShowEdit,
    closeEdit,
    formInitValues,
    setFormApi,
    loadModels,
    searchModels,
    refresh,
    manageModel,
    batchDeleteModels,
    copyText,
    setActivePage,
    handlePageChange,
    handlePageSizeChange,
    compactMode,
    setCompactMode,
    vendors,
    vendorMap,
    vendorCounts,
    activeVendorKey,
    setActiveVendorKey,
    showAddVendor,
    setShowAddVendor,
    showEditVendor,
    setShowEditVendor,
    showVendorManagement,
    setShowVendorManagement,
    editingVendor,
    setEditingVendor,
    loadVendors,
    t,
    syncing,
    previewing,
    syncUpstream,
    previewUpstreamDiff,
    applyUpstreamOverwrite,
  };
};
export type ModelsData = ReturnType<typeof useModelsData>;
