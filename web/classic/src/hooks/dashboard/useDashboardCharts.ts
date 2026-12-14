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

import { useCallback, useMemo, useState } from 'react';
import {
  processRawData,
  calculateTrendData,
  aggregateDataByTimeAndModel,
  generateChartTimePoints,
  updateMapValue,
  initializeMaps,
  processUserData,
} from '../../helpers/dashboard';
import type {
  DashboardQuotaRow,
  DashboardUserQuotaRow,
} from '../../types/dashboard-hooks';
import type { useDashboardData } from './useDashboardData';
import type { ModelChartData } from './chart-options';
import { buildDashboardOption } from './chart-options';

export function useDashboardCharts(
  dashboard: ReturnType<typeof useDashboardData>,
) {
  const {
    dataExportDefaultTime,
    setTrendData,
    setConsumeQuota,
    setTimes,
    setConsumeTokens,
    activeChartTab,
    isAdminUser,
    isMobile,
    t,
  } = dashboard;
  const [models, setModels] = useState<ModelChartData>();
  const [users, setUsers] = useState<ReturnType<typeof processUserData>>();

  const updateChartData = useCallback(
    (data: DashboardQuotaRow[]) => {
      const summary = processRawData(
        data,
        dataExportDefaultTime,
        initializeMaps,
        updateMapValue,
      );
      setTrendData(
        calculateTrendData(
          summary.timePoints,
          summary.timeQuotaMap,
          summary.timeTokensMap,
          summary.timeCountMap,
          dataExportDefaultTime,
        ),
      );
      setConsumeQuota(summary.totalQuota);
      setTimes(summary.totalTimes);
      setConsumeTokens(summary.totalTokens);
      const values = aggregateDataByTimeAndModel(data, dataExportDefaultTime);
      setModels({
        names: Array.from(summary.uniqueModels),
        times: data.length
          ? generateChartTimePoints(values, data, dataExportDefaultTime).sort()
          : [],
        values,
        quota: summary.totalQuota,
        count: summary.totalTimes,
      });
    },
    [
      dataExportDefaultTime,
      setTrendData,
      setConsumeQuota,
      setTimes,
      setConsumeTokens,
    ],
  );

  const updateUserChartData = useCallback(
    (data: DashboardUserQuotaRow[]) => {
      setUsers(processUserData(data, dataExportDefaultTime, 10));
    },
    [dataExportDefaultTime],
  );

  const chart = useMemo(
    () =>
      buildDashboardOption(
        activeChartTab,
        models,
        isAdminUser ? users : undefined,
        isMobile,
        t,
      ),
    [activeChartTab, models, users, isAdminUser, isMobile, t],
  );
  return { chart, updateChartData, updateUserChartData };
}
