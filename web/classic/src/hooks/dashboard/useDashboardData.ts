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

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import type { Dispatch } from 'react';
import type { UserAction, UserState } from '../../context/User/reducer';
import type { StatusState } from '../../context/Status/reducer';
import type { Profile } from '../../types/auth';
import type { ApiResponse } from '../../types/api';
import type {
  DashboardQuotaRow,
  DashboardUserQuotaRow,
  DashboardUptimeGroup,
  DashboardPieDatum,
  DashboardLineDatum,
  DashboardTrendData,
  DashboardInputs,
} from '../../types/dashboard-hooks';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { API, showError, timestamp2string } from '../../helpers';
import { useAdminCapabilities } from '../common/useAdminCapabilities';
import { getDefaultTime, getInitialTimestamp } from '../../helpers/dashboard';
import { TIME_OPTIONS } from '../../constants/dashboard.constants';
import { useIsMobile } from '../common/useIsMobile';
import { useMinimumLoadingTime } from '../common/useMinimumLoadingTime';

export const useDashboardData = (
  userState: UserState,
  userDispatch: Dispatch<UserAction>,
  statusState: StatusState,
) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const initialized = useRef(false);

  // ========== 基础状态 ==========
  const [loading, setLoading] = useState(false);
  const [greetingVisible, setGreetingVisible] = useState(false);
  const [searchModalVisible, setSearchModalVisible] = useState(false);
  const showLoading = useMinimumLoadingTime(loading);

  // ========== 输入状态 ==========
  const [inputs, setInputs] = useState<DashboardInputs>({
    username: '',
    token_name: '',
    model_name: '',
    start_timestamp: getInitialTimestamp(),
    end_timestamp: timestamp2string(new Date().getTime() / 1000 + 3600),
    channel: '',
    data_export_default_time: '',
  });

  const [dataExportDefaultTime, setDataExportDefaultTime] =
    useState(getDefaultTime());
  // 草稿只在页面查询/刷新时生效；新快照也让相同范围的刷新通知按需挂载的面板。
  const [appliedQuery, setAppliedQuery] = useState(() => ({
    startTimestamp: Date.parse(inputs.start_timestamp) / 1000,
    endTimestamp: Date.parse(inputs.end_timestamp) / 1000,
    defaultTime: dataExportDefaultTime,
    username: inputs.username,
  }));
  const appliedQueryRef = useRef(appliedQuery);

  // ========== 数据状态 ==========
  const [quotaData, setQuotaData] = useState<DashboardQuotaRow[]>([]);
  const [consumeQuota, setConsumeQuota] = useState(0);
  const [consumeTokens, setConsumeTokens] = useState(0);
  const [times, setTimes] = useState(0);
  const [pieData, setPieData] = useState<DashboardPieDatum[]>([
    { type: 'null', value: '0' },
  ]);
  const [lineData, setLineData] = useState<DashboardLineDatum[]>([]);
  const [modelColors, setModelColors] = useState<Record<string, string>>({});

  // ========== 图表状态 ==========
  const [activeChartTab, setActiveChartTab] = useState('1');

  // ========== 趋势数据 ==========
  const [trendData, setTrendData] = useState<DashboardTrendData>({
    balance: [],
    usedQuota: [],
    requestCount: [],
    times: [],
    consumeQuota: [],
    tokens: [],
    rpm: [],
    tpm: [],
  });

  // ========== Uptime 数据 ==========
  const [uptimeData, setUptimeData] = useState<DashboardUptimeGroup[]>([]);
  const [uptimeLoading, setUptimeLoading] = useState(false);
  const [activeUptimeTab, setActiveUptimeTab] = useState('');

  // ========== 常量 ==========
  const { can } = useAdminCapabilities();
  const isAdminUser = can('log', 'read');

  // ========== Panel enable flags ==========
  const apiInfoEnabled = statusState?.status?.api_info_enabled ?? true;
  const announcementsEnabled =
    statusState?.status?.announcements_enabled ?? true;
  const faqEnabled = statusState?.status?.faq_enabled ?? true;
  const uptimeEnabled = statusState?.status?.uptime_kuma_enabled ?? true;

  const hasApiInfoPanel = apiInfoEnabled;
  const hasInfoPanels = announcementsEnabled || faqEnabled || uptimeEnabled;

  // ========== Memoized Values ==========
  const timeOptions = useMemo(
    () =>
      TIME_OPTIONS.map((option) => ({
        ...option,
        label: t(option.label),
      })),
    [t],
  );

  const performanceMetrics = useMemo(() => {
    const timeDiff =
      (appliedQuery.endTimestamp - appliedQuery.startTimestamp) / 60;
    const avgRPM = isNaN(times / timeDiff)
      ? '0'
      : (times / timeDiff).toFixed(3);
    const avgTPM = isNaN(consumeTokens / timeDiff)
      ? '0'
      : (consumeTokens / timeDiff).toFixed(3);

    return { avgRPM, avgTPM, timeDiff };
  }, [
    times,
    consumeTokens,
    appliedQuery.startTimestamp,
    appliedQuery.endTimestamp,
  ]);

  const getGreeting = useMemo(() => {
    const hours = new Date().getHours();
    let greeting = '';

    if (hours >= 5 && hours < 12) {
      greeting = t('早上好');
    } else if (hours >= 12 && hours < 14) {
      greeting = t('中午好');
    } else if (hours >= 14 && hours < 18) {
      greeting = t('下午好');
    } else {
      greeting = t('晚上好');
    }

    const username =
      typeof userState?.user?.username === 'string'
        ? userState.user.username
        : '';
    return `👋${greeting}，${username}`;
  }, [t, userState?.user?.username]);

  // ========== 回调函数 ==========
  const handleInputChange = useCallback(
    (value: string, name: keyof DashboardInputs) => {
      if (name === 'data_export_default_time') {
        setDataExportDefaultTime(value);
        localStorage.setItem('data_export_default_time', value);
        return;
      }
      setInputs((inputs) => ({ ...inputs, [name]: value }));
    },
    [],
  );

  const showSearchModal = useCallback(() => {
    setSearchModalVisible(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSearchModalVisible(false);
  }, []);

  // ========== API 调用函数 ==========
  const loadQuotaData = useCallback(async () => {
    const query = {
      startTimestamp: Date.parse(inputs.start_timestamp) / 1000,
      endTimestamp: Date.parse(inputs.end_timestamp) / 1000,
      defaultTime: dataExportDefaultTime,
      username: inputs.username,
    };
    appliedQueryRef.current = query;
    setAppliedQuery(query);
    setLoading(true);
    try {
      const { startTimestamp, endTimestamp, defaultTime, username } = query;
      const url = isAdminUser
        ? `/api/data/?username=${encodeURIComponent(username)}&start_timestamp=${startTimestamp}&end_timestamp=${endTimestamp}&default_time=${defaultTime}`
        : `/api/data/self/?start_timestamp=${startTimestamp}&end_timestamp=${endTimestamp}&default_time=${defaultTime}`;

      const res = await API.get<ApiResponse<DashboardQuotaRow[]>>(url, {
        disableDuplicate: true,
      });
      if (appliedQueryRef.current !== query) return;
      const { success, message, data } = res.data;
      if (success) {
        setQuotaData(data);
        if (data.length === 0) {
          data.push({
            count: 0,
            model_name: '无数据',
            quota: 0,
            created_at: Date.now() / 1000,
          });
        }
        data.sort((a, b) => a.created_at - b.created_at);
        return data;
      }
      showError(message);
      return [];
    } catch {
      // API 客户端已处理网络错误；旧请求也不能更新图表或弹窗状态。
      return appliedQueryRef.current === query ? [] : undefined;
    } finally {
      if (appliedQueryRef.current === query) setLoading(false);
    }
  }, [inputs, dataExportDefaultTime, isAdminUser]);

  const loadUptimeData = useCallback(async () => {
    setUptimeLoading(true);
    try {
      const res =
        await API.get<ApiResponse<DashboardUptimeGroup[]>>(
          '/api/uptime/status',
        );
      const { success, message, data } = res.data;
      if (success) {
        setUptimeData(data || []);
        if (data && data.length > 0 && !activeUptimeTab) {
          setActiveUptimeTab(data[0].categoryName);
        }
      } else {
        showError(message);
      }
    } catch (err) {
      console.error(
        err instanceof Error ? err.message : 'Dashboard request failed',
      );
    } finally {
      setUptimeLoading(false);
    }
  }, [activeUptimeTab]);

  const loadUserQuotaData = useCallback(async () => {
    if (!isAdminUser) return [];
    const query = appliedQueryRef.current;
    try {
      const url = `/api/data/users?start_timestamp=${query.startTimestamp}&end_timestamp=${query.endTimestamp}`;
      const res = await API.get<ApiResponse<DashboardUserQuotaRow[]>>(url, {
        disableDuplicate: true,
      });
      if (appliedQueryRef.current !== query) return [];
      const { success, message, data } = res.data;
      if (success) {
        return data || [];
      } else {
        showError(message);
        return [];
      }
    } catch (err) {
      console.error(
        err instanceof Error ? err.message : 'Dashboard request failed',
      );
      return [];
    }
  }, [isAdminUser]);

  const getUserData = useCallback(async () => {
    const res = await API.get<ApiResponse<Profile>>('/api/user/self');
    const { success, message, data } = res.data;
    if (success) {
      userDispatch({ type: 'login', payload: data });
    } else {
      showError(message);
    }
  }, [userDispatch]);

  const refresh = useCallback(async () => {
    const request = loadQuotaData();
    const query = appliedQueryRef.current;
    const data = await request;
    if (!data) return;
    await loadUptimeData();
    if (appliedQueryRef.current !== query) return;
    return data;
  }, [loadQuotaData, loadUptimeData]);

  const handleSearchConfirm = useCallback(
    async (updateChartDataCallback?: (data: DashboardQuotaRow[]) => void) => {
      const data = await refresh();
      if (!data) return;
      if (data.length > 0 && updateChartDataCallback) {
        updateChartDataCallback(data);
      }
      setSearchModalVisible(false);
    },
    [refresh],
  );

  // ========== Effects ==========
  useEffect(() => {
    const timer = setTimeout(() => {
      setGreetingVisible(true);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!initialized.current) {
      void getUserData();
      initialized.current = true;
    }
  }, [getUserData]);

  return {
    // 基础状态
    loading: showLoading,
    greetingVisible,
    searchModalVisible,

    // 输入状态
    inputs,
    dataExportDefaultTime,
    appliedQuery,

    // 数据状态
    quotaData,
    consumeQuota,
    setConsumeQuota,
    consumeTokens,
    setConsumeTokens,
    times,
    setTimes,
    pieData,
    setPieData,
    lineData,
    setLineData,
    modelColors,
    setModelColors,

    // 图表状态
    activeChartTab,
    setActiveChartTab,

    // 趋势数据
    trendData,
    setTrendData,

    // Uptime 数据
    uptimeData,
    uptimeLoading,
    activeUptimeTab,
    setActiveUptimeTab,

    // 计算值
    timeOptions,
    performanceMetrics,
    getGreeting,
    isAdminUser,
    hasApiInfoPanel,
    hasInfoPanels,
    apiInfoEnabled,
    announcementsEnabled,
    faqEnabled,
    uptimeEnabled,

    // 函数
    handleInputChange,
    showSearchModal,
    handleCloseModal,
    loadQuotaData,
    loadUserQuotaData,
    loadUptimeData,
    getUserData,
    refresh,
    handleSearchConfirm,

    // 导航和翻译
    navigate,
    t,
    isMobile,
  };
};
