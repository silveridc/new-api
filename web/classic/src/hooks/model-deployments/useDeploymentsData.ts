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

import type { FormApi } from '@douyinfe/semi-ui/lib/es/form';
import type { TableProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ITEMS_PER_PAGE } from '../../constants';
import { API, showError, showSuccess } from '../../helpers';
import { isBoolean, isObject } from '../../services/dto';
import type {
  DeploymentColumnKeys,
  DeploymentDto,
  DeploymentPageDto,
  DeploymentRow,
  DeploymentSearchValues,
  DeploymentVisibleColumns,
  EditingDeployment,
} from '../../types/model-deployments';
import {
  deploymentResponse,
  isDeploymentContainers,
  isDeploymentPage,
} from '../../types/model-deployments';
import { useTableCompactMode } from '../common/useTableCompactMode';

export const useDeploymentsData = () => {
  const { t } = useTranslation();
  const [compactMode, setCompactMode] = useTableCompactMode('deployments');
  const requestSeq = useRef(0);

  // State management
  const [deployments, setDeployments] = useState<DeploymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activePage, setActivePage] = useState(1);
  const [pageSize, setPageSize] = useState(ITEMS_PER_PAGE);
  const [searching, setSearching] = useState(false);
  const [deploymentCount, setDeploymentCount] = useState(0);
  const [query, setQuery] = useState({ keyword: '', status: '' });

  // Modal states
  const [showEdit, setShowEdit] = useState(false);
  const [editingDeployment, setEditingDeployment] = useState<EditingDeployment>(
    {
      id: undefined,
    },
  );

  // Row selection
  const [selectedKeys, setSelectedKeys] = useState<DeploymentRow[]>([]);
  const rowSelection: TableProps<DeploymentRow>['rowSelection'] = {
    getCheckboxProps: (_record) => ({
      disabled: false,
    }),
    selectedRowKeys: selectedKeys.map((deployment) => deployment.id),
    onChange: (selectedRowKeys, selectedRows) => {
      setSelectedKeys(selectedRows ?? []);
    },
  };

  // Form initial values
  const formInitValues = {
    searchKeyword: '',
    searchStatus: '',
  };

  // ---------- helpers ----------
  // Safely extract array items from API payload
  const extractItems = (
    payload: DeploymentPageDto | DeploymentDto[] | undefined,
  ): DeploymentDto[] => {
    const items =
      (Array.isArray(payload) ? payload : payload?.items) || payload || [];
    return Array.isArray(items) ? items : [];
  };

  // Form API reference
  const [formApi, setFormApi] =
    useState<FormApi<DeploymentSearchValues> | null>(null);

  // Get form values helper function
  const getFormValues = () => formApi?.getValues() || formInitValues;

  // Close edit modal
  const closeEdit = () => {
    setShowEdit(false);
    setTimeout(() => {
      setEditingDeployment({ id: undefined });
    }, 500);
  };

  const normalizeQuery = (terms: DeploymentSearchValues) => {
    const keyword = (terms?.searchKeyword ?? '').trim();
    const status = (terms?.searchStatus ?? '').trim();
    return { keyword, status };
  };

  // Column visibility
  const COLUMN_KEYS = useMemo<DeploymentColumnKeys>(
    () => ({
      id: 'id',
      status: 'status',
      provider: 'provider',
      container_name: 'container_name',
      time_remaining: 'time_remaining',
      hardware_info: 'hardware_info',
      created_at: 'created_at',
      actions: 'actions',
      // Legacy keys for compatibility
      deployment_name: 'deployment_name',
      model_name: 'model_name',
      instance_count: 'instance_count',
      resource_config: 'resource_config',
      updated_at: 'updated_at',
    }),
    [],
  );

  const ensureRequiredColumns = (
    columns: DeploymentVisibleColumns = {},
  ): DeploymentVisibleColumns => {
    const normalized: DeploymentVisibleColumns = {
      ...columns,
      [COLUMN_KEYS.container_name]: true,
      [COLUMN_KEYS.actions]: true,
    };

    if (normalized[COLUMN_KEYS.provider] === undefined) {
      normalized[COLUMN_KEYS.provider] = true;
    }

    return normalized;
  };

  const [visibleColumns, setVisibleColumnsState] = useState(() => {
    const saved = localStorage.getItem('deployments_visible_columns');
    if (saved) {
      try {
        const parsed: unknown = JSON.parse(saved);
        return ensureRequiredColumns(
          isObject(parsed)
            ? Object.fromEntries(
                Object.entries(parsed).filter(
                  (pair): pair is [string, boolean] => isBoolean(pair[1]),
                ),
              )
            : {},
        );
      } catch (e) {
        console.error('Failed to parse saved column visibility:', e);
      }
    }
    return ensureRequiredColumns({
      [COLUMN_KEYS.container_name]: true,
      [COLUMN_KEYS.status]: true,
      [COLUMN_KEYS.provider]: true,
      [COLUMN_KEYS.time_remaining]: true,
      [COLUMN_KEYS.hardware_info]: true,
      [COLUMN_KEYS.created_at]: true,
      [COLUMN_KEYS.actions]: true,
      // Legacy columns (hidden by default)
      [COLUMN_KEYS.deployment_name]: false,
      [COLUMN_KEYS.model_name]: false,
      [COLUMN_KEYS.instance_count]: false,
      [COLUMN_KEYS.resource_config]: false,
      [COLUMN_KEYS.updated_at]: false,
    });
  });

  // Column selector modal
  const [showColumnSelector, setShowColumnSelector] = useState(false);

  // Save column visibility to localStorage
  const saveColumnVisibility = (
    newVisibleColumns: DeploymentVisibleColumns,
  ) => {
    const normalized = ensureRequiredColumns(newVisibleColumns);
    localStorage.setItem(
      'deployments_visible_columns',
      JSON.stringify(normalized),
    );
    setVisibleColumnsState(normalized);
  };

  const applyDeploymentsData = ({
    data,
    page,
  }: {
    data: DeploymentPageDto | DeploymentDto[];
    page: number;
  }) => {
    const items = extractItems(data);
    setActivePage((!Array.isArray(data) ? data?.page : undefined) ?? page);
    setDeploymentCount(
      (!Array.isArray(data) ? data?.total : undefined) ?? items.length,
    );
    setSelectedKeys([]);
    setDeployments(
      items.map((deployment) => ({ ...deployment, key: deployment.id })),
    );
  };

  const fetchDeployments = async ({
    page,
    size,
    keyword,
    status,
  }: {
    page: number;
    size: number;
    keyword: string;
    status: string;
  }) => {
    const seq = ++requestSeq.current;
    const isSearchMode = Boolean(keyword) || Boolean(status);

    if (isSearchMode) {
      setSearching(true);
    } else {
      setLoading(true);
    }

    try {
      let url;
      if (isSearchMode) {
        const params = new URLSearchParams({
          p: String(page),
          page_size: String(size),
        });

        if (keyword) params.append('keyword', keyword);
        if (status) params.append('status', status);

        url = `/api/deployments/search?${params.toString()}`;
      } else {
        url = `/api/deployments/?p=${page}&page_size=${size}`;
      }

      const raw = await API.get(url);
      const res = { data: deploymentResponse(raw.data, isDeploymentPage) };
      if (seq !== requestSeq.current) return;

      const { success, message, data } = res.data;
      if (!success) {
        showError(message);
        setDeployments([]);
        setDeploymentCount(0);
        return;
      }

      applyDeploymentsData({ data, page });
    } catch (error) {
      if (seq !== requestSeq.current) return;
      console.error(error);
      showError(isSearchMode ? t('搜索失败') : t('获取部署列表失败'));
      setDeployments([]);
      setDeploymentCount(0);
    } finally {
      if (seq !== requestSeq.current) return;
      setLoading(false);
      setSearching(false);
    }
  };

  // Refresh data
  const refresh = async (page = activePage) => {
    await fetchDeployments({
      page,
      size: pageSize,
      keyword: query.keyword,
      status: query.status,
    });
  };

  // Handle page change
  const handlePageChange = (page: number) => {
    setActivePage(page);
    void fetchDeployments({
      page,
      size: pageSize,
      keyword: query.keyword,
      status: query.status,
    });
  };

  // Handle page size change
  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setActivePage(1);
    void fetchDeployments({
      page: 1,
      size,
      keyword: query.keyword,
      status: query.status,
    });
  };

  const loadDeployments = async (page = 1, size = pageSize) => {
    await fetchDeployments({
      page,
      size,
      keyword: query.keyword,
      status: query.status,
    });
  };

  // Search deployments (also supports pagination)
  const searchDeployments = async (searchTerms: DeploymentSearchValues) => {
    const nextQuery = normalizeQuery(searchTerms);
    setQuery(nextQuery);
    setActivePage(1);
    await fetchDeployments({
      page: 1,
      size: pageSize,
      keyword: nextQuery.keyword,
      status: nextQuery.status,
    });
  };

  // Deployment operations
  const startDeployment = async (deploymentId: string) => {
    try {
      const resRaw = await API.post(`/api/deployments/${deploymentId}/start`);
      const res = {
        data: deploymentResponse(
          resRaw.data,
          (_value): _value is unknown => true,
        ),
      };
      if (res.data.success) {
        showSuccess(t('部署启动成功'));
        await refresh();
      } else {
        showError(res.data.message);
      }
    } catch (error) {
      console.error(error);
      showError(t('启动部署失败'));
    }
  };

  const restartDeployment = async (deploymentId: string) => {
    try {
      const resRaw = await API.post(`/api/deployments/${deploymentId}/restart`);
      const res = {
        data: deploymentResponse(
          resRaw.data,
          (_value): _value is unknown => true,
        ),
      };
      if (res.data.success) {
        showSuccess(t('部署重启成功'));
        await refresh();
      } else {
        showError(res.data.message);
      }
    } catch (error) {
      console.error(error);
      showError(t('重启部署失败'));
    }
  };

  const deleteDeployment = async (deploymentId: string) => {
    try {
      const resRaw = await API.delete(`/api/deployments/${deploymentId}`);
      const res = {
        data: deploymentResponse(
          resRaw.data,
          (_value): _value is unknown => true,
        ),
      };
      if (res.data.success) {
        showSuccess(t('部署删除成功'));
        await refresh();
      } else {
        showError(res.data.message);
      }
    } catch (error) {
      console.error(error);
      showError(t('删除部署失败'));
    }
  };

  const syncDeploymentToChannel = async (deployment: DeploymentDto) => {
    if (!deployment?.id) {
      showError(t('同步渠道失败：缺少部署信息'));
      return;
    }

    try {
      const containersRaw = await API.get(
        `/api/deployments/${deployment.id}/containers`,
      );
      const containersResp = {
        data: deploymentResponse(containersRaw.data, isDeploymentContainers),
      };
      if (!containersResp.data?.success) {
        showError(containersResp.data?.message || t('获取容器信息失败'));
        return;
      }

      const containers = containersResp.data?.data?.containers || [];
      const activeContainer = containers.find((ctr) => ctr?.public_url);

      if (!activeContainer?.public_url) {
        showError(t('未找到可用的容器访问地址'));
        return;
      }

      const rawUrl = String(activeContainer.public_url).trim();
      const baseUrl = rawUrl.replace(/\/+$/, '');
      if (!baseUrl) {
        showError(t('容器访问地址无效'));
        return;
      }

      const baseName =
        deployment.container_name ||
        deployment.deployment_name ||
        deployment.name ||
        deployment.id;
      const safeName = String(baseName || 'ionet').slice(0, 60);
      const channelName = `[IO.NET] ${safeName}`;

      let randomKey;
      try {
        randomKey =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? `ionet-${crypto.randomUUID().replace(/-/g, '')}`
            : null;
      } catch (_err) {
        randomKey = null;
      }
      if (!randomKey) {
        randomKey = `ionet-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
      }

      const otherInfo = {
        source: 'ionet',
        deployment_id: deployment.id,
        deployment_name: safeName,
        container_id: activeContainer.container_id || null,
        public_url: baseUrl,
      };

      const payload = {
        mode: 'single',
        channel: {
          name: channelName,
          type: 4,
          key: randomKey,
          base_url: baseUrl,
          group: 'default',
          tag: 'ionet',
          remark: `[IO.NET] Auto-synced from deployment ${deployment.id}`,
          other_info: JSON.stringify(otherInfo),
        },
      };

      const createRespRaw = await API.post('/api/channel/', payload);
      const createResp = {
        data: deploymentResponse(
          createRespRaw.data,
          (_value): _value is unknown => true,
        ),
      };
      if (createResp.data?.success) {
        showSuccess(t('已同步到渠道'));
      } else {
        showError(createResp.data?.message || t('同步渠道失败'));
      }
    } catch (error) {
      console.error(error);
      showError(t('同步渠道失败'));
    }
  };

  const updateDeploymentName = async (
    deploymentId: string,
    newName: string,
  ) => {
    try {
      const resRaw = await API.put(`/api/deployments/${deploymentId}/name`, {
        name: newName,
      });
      const res = {
        data: deploymentResponse(
          resRaw.data,
          (_value): _value is unknown => true,
        ),
      };
      if (res.data.success) {
        showSuccess(t('部署名称更新成功'));
        await refresh();
        return true;
      } else {
        showError(res.data.message);
        return false;
      }
    } catch (error) {
      console.error(error);
      showError(t('更新部署名称失败'));
      return false;
    }
  };

  // Batch operations
  const batchDeleteDeployments = async () => {
    if (selectedKeys.length === 0) return;

    try {
      const ids = selectedKeys.map((deployment) => deployment.id);
      const resRaw = await API.post('/api/deployments/batch_delete', { ids });
      const res = {
        data: deploymentResponse(
          resRaw.data,
          (_value): _value is unknown => true,
        ),
      };
      if (res.data.success) {
        showSuccess(t('批量删除成功'));
        setSelectedKeys([]);
        await refresh();
      } else {
        showError(res.data.message);
      }
    } catch (error) {
      console.error(error);
      showError(t('批量删除失败'));
    }
  };

  // Table row click handler
  const handleRow: NonNullable<TableProps<DeploymentRow>['onRow']> = (
    _record,
  ) => ({
    onClick: () => {
      // Handle row click if needed
    },
  });

  // Initial load
  useEffect(() => {
    void loadDeployments();
  }, []);

  return {
    // Data
    deployments,
    loading,
    searching,
    activePage,
    pageSize,
    deploymentCount,
    compactMode,
    setCompactMode,

    // Selection
    selectedKeys,
    setSelectedKeys,
    rowSelection,

    // Modals
    showEdit,
    setShowEdit,
    editingDeployment,
    setEditingDeployment,
    closeEdit,

    // Column visibility
    visibleColumns,
    setVisibleColumns: saveColumnVisibility,
    showColumnSelector,
    setShowColumnSelector,
    COLUMN_KEYS,

    // Form
    formInitValues,
    formApi,
    setFormApi,
    getFormValues,

    // Operations
    loadDeployments,
    searchDeployments,
    refresh,
    handlePageChange,
    handlePageSizeChange,
    handleRow,

    // Deployment operations
    startDeployment,
    restartDeployment,
    deleteDeployment,
    updateDeploymentName,
    syncDeploymentToChannel,

    // Batch operations
    batchDeleteDeployments,

    // Translation
    t,
  };
};
