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

import { useMemo, useState } from 'react';
import type { useDeploymentsData } from '../../../hooks/model-deployments/useDeploymentsData';
import type {
  DeploymentDto,
  DeploymentOperation,
} from '../../../types/model-deployments';
import CardTable from '../../common/ui/CardTable';
import { getDeploymentsColumns } from './DeploymentsColumnDefs';
type Props = ReturnType<typeof useDeploymentsData> & {
  batchOperationsEnabled?: boolean;
};

// Import all the new modals
import ConfirmationDialog from './modals/ConfirmationDialog';
import ExtendDurationModal from './modals/ExtendDurationModal';
import UpdateConfigModal from './modals/UpdateConfigModal';
import ViewDetailsModal from './modals/ViewDetailsModal';
import ViewLogsModal from './modals/ViewLogsModal';

const DeploymentsTable = (deploymentsData: Props) => {
  const {
    deployments,
    loading,
    searching,
    activePage,
    pageSize,
    deploymentCount,
    compactMode,
    visibleColumns,
    rowSelection,
    batchOperationsEnabled = true,
    handlePageChange,
    handlePageSizeChange,
    handleRow,
    t,
    COLUMN_KEYS,
    // Column functions and data
    startDeployment,
    restartDeployment,
    deleteDeployment,
    syncDeploymentToChannel,
    setEditingDeployment,
    setShowEdit,
    refresh,
  } = deploymentsData;

  // Modal states
  const [selectedDeployment, setSelectedDeployment] =
    useState<DeploymentDto | null>(null);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [showExtendModal, setShowExtendModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [confirmOperation, setConfirmOperation] =
    useState<DeploymentOperation>('delete');

  // Enhanced modal handlers
  const handleViewLogs = (deployment: DeploymentDto) => {
    setSelectedDeployment(deployment);
    setShowLogsModal(true);
  };

  const handleExtendDuration = (deployment: DeploymentDto) => {
    setSelectedDeployment(deployment);
    setShowExtendModal(true);
  };

  const handleViewDetails = (deployment: DeploymentDto) => {
    setSelectedDeployment(deployment);
    setShowDetailsModal(true);
  };

  const handleUpdateConfig = (
    deployment: DeploymentDto,
    operation: DeploymentOperation = 'update',
  ) => {
    setSelectedDeployment(deployment);
    if (operation === 'delete' || operation === 'destroy') {
      setConfirmOperation(operation);
      setShowConfirmDialog(true);
    } else {
      setShowConfigModal(true);
    }
  };

  const handleConfirmAction = () => {
    if (
      selectedDeployment &&
      (confirmOperation === 'delete' || confirmOperation === 'destroy')
    ) {
      void deleteDeployment(selectedDeployment.id);
    }
    setShowConfirmDialog(false);
    setSelectedDeployment(null);
  };

  const handleModalSuccess = () => {
    // Refresh the deployments list
    void refresh?.();
  };

  // Get all columns
  const allColumns = useMemo(() => {
    return getDeploymentsColumns({
      t,
      COLUMN_KEYS,
      startDeployment,
      restartDeployment,
      deleteDeployment,
      setEditingDeployment,
      setShowEdit,
      refresh,
      activePage,
      deployments,
      // Enhanced handlers
      onViewLogs: handleViewLogs,
      onExtendDuration: handleExtendDuration,
      onViewDetails: handleViewDetails,
      onUpdateConfig: handleUpdateConfig,
      onSyncToChannel: (deployment) => {
        void syncDeploymentToChannel(deployment);
      },
    });
  }, [
    t,
    COLUMN_KEYS,
    startDeployment,
    restartDeployment,
    deleteDeployment,
    syncDeploymentToChannel,
    setEditingDeployment,
    setShowEdit,
    refresh,
    activePage,
    deployments,
  ]);

  // Filter columns based on visibility settings
  const getVisibleColumns = () => {
    return allColumns.filter((column) => visibleColumns[String(column.key)]);
  };

  const visibleColumnsList = useMemo(() => {
    return getVisibleColumns();
  }, [visibleColumns, allColumns]);

  const tableColumns = useMemo(() => {
    if (compactMode) {
      // In compact mode, remove fixed columns and adjust widths
      return visibleColumnsList.map(({ fixed: _fixed, width, ...rest }) => ({
        ...rest,
        width: typeof width === 'number' ? Math.max(width * 0.8, 80) : width, // Reduce width by 20% but keep minimum
      }));
    }
    return visibleColumnsList;
  }, [compactMode, visibleColumnsList]);

  return (
    <>
      <CardTable
        columns={tableColumns}
        dataSource={deployments}
        scroll={compactMode ? { x: 800 } : { x: 1200 }}
        pagination={{
          currentPage: activePage,
          pageSize: pageSize,
          total: deploymentCount,
          pageSizeOpts: [10, 20, 50, 100],
          showSizeChanger: true,
          onPageSizeChange: handlePageSizeChange,
          onPageChange: handlePageChange,
        }}
        hidePagination={true}
        expandAllRows={false}
        onRow={handleRow}
        rowSelection={batchOperationsEnabled ? rowSelection : undefined}
        className='rounded-xl overflow-hidden'
        size='middle'
        loading={loading || searching}
      />

      {/* Enhanced Modals */}
      <ViewLogsModal
        visible={showLogsModal}
        onCancel={() => setShowLogsModal(false)}
        deployment={selectedDeployment}
        t={t}
      />

      <ExtendDurationModal
        visible={showExtendModal}
        onCancel={() => setShowExtendModal(false)}
        deployment={selectedDeployment}
        onSuccess={handleModalSuccess}
        t={t}
      />

      <ViewDetailsModal
        visible={showDetailsModal}
        onCancel={() => setShowDetailsModal(false)}
        deployment={selectedDeployment}
        t={t}
      />

      <UpdateConfigModal
        visible={showConfigModal}
        onCancel={() => setShowConfigModal(false)}
        deployment={selectedDeployment}
        onSuccess={handleModalSuccess}
        t={t}
      />

      <ConfirmationDialog
        visible={showConfirmDialog}
        onCancel={() => setShowConfirmDialog(false)}
        onConfirm={handleConfirmAction}
        title={t('确认操作')}
        type='danger'
        deployment={selectedDeployment}
        operation={confirmOperation}
        t={t}
      />
    </>
  );
};

export default DeploymentsTable;
