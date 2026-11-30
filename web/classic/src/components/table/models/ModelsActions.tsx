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

import React, { useState } from 'react';
import MissingModelsModal from './modals/MissingModelsModal';
import PrefillGroupManagement from './modals/PrefillGroupManagement';
import EditPrefillGroupModal from './modals/EditPrefillGroupModal';
import { Button, Checkbox, Modal, Popover } from '@douyinfe/semi-ui';
import { showSuccess, showError, copy, isRoot } from '../../../helpers';
import CompactModeToggle from '../../common/ui/CompactModeToggle';
import SelectionNotification from './components/SelectionNotification';
import UpstreamConflictModal from './modals/UpstreamConflictModal';
import VendorOperationModal from './modals/VendorOperationModal';
import { VENDOR_ACTION } from '../../../services/vendors';
import SyncWizardModal from './modals/SyncWizardModal';
import type { ModelsData } from '../../../hooks/models/useModelsData';
import type {
  EditingPrefillGroup,
  UpstreamConflict,
} from '../../../types/models-tokens';
import type { VendorOperation } from '../../../services/vendors';
type ModelsActionsProps = Pick<
  ModelsData,
  | 'selectedKeys'
  | 'setSelectedKeys'
  | 'setEditingModel'
  | 'setShowEdit'
  | 'batchDeleteModels'
  | 'vendors'
  | 'syncing'
  | 'previewing'
  | 'syncUpstream'
  | 'previewUpstreamDiff'
  | 'applyUpstreamOverwrite'
  | 'compactMode'
  | 'setCompactMode'
  | 't'
> & { refreshData: () => void | Promise<void> };

const ModelsActions = ({
  selectedKeys,
  setSelectedKeys,
  setEditingModel,
  setShowEdit,
  batchDeleteModels,
  vendors,
  refreshData,
  syncing,
  previewing,
  syncUpstream,
  previewUpstreamDiff,
  applyUpstreamOverwrite,
  compactMode,
  setCompactMode,
  t,
}: ModelsActionsProps) => {
  // Modal states
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [removeFromChannels, setRemoveFromChannels] = useState(false);
  const [removePricing, setRemovePricing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showMissingModal, setShowMissingModal] = useState(false);
  const [showGroupManagement, setShowGroupManagement] = useState(false);
  const [showAddPrefill, setShowAddPrefill] = useState(false);
  const [prefillInit, setPrefillInit] = useState<EditingPrefillGroup>({
    id: undefined,
  });
  const [showConflict, setShowConflict] = useState(false);
  const [conflicts, setConflicts] = useState<UpstreamConflict[]>([]);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncLocale, setSyncLocale] = useState('zh');
  const [vendorOperation, setVendorOperation] =
    useState<VendorOperation | null>(null);

  const handleSyncUpstream = async (locale: string) => {
    // 先预览
    const data = await previewUpstreamDiff?.({ locale });
    const conflictItems = data?.conflicts || [];
    if (conflictItems.length > 0) {
      setConflicts(conflictItems);
      setShowConflict(true);
      return;
    }
    // 无冲突，直接同步缺失
    await syncUpstream?.({ locale });
  };

  // 渠道清理要求整批都是精确匹配，后端 DeleteModelMetadata 否则整体拒绝
  const canEditPricing = isRoot();
  const supportsChannelRemoval = selectedKeys.every(
    (model) => (model.name_rule ?? 0) === 0,
  );

  const resetDeleteOptions = () => {
    setRemoveFromChannels(false);
    setRemovePricing(false);
    setDeleting(false);
  };

  // Handle delete selected models with confirmation
  const handleDeleteSelectedModels = () => {
    resetDeleteOptions();
    setShowDeleteModal(true);
  };

  const handleCancelDelete = () => {
    if (deleting) return;
    resetDeleteOptions();
    setShowDeleteModal(false);
  };

  // Handle delete confirmation
  const handleConfirmDelete = async () => {
    setDeleting(true);
    const success = await batchDeleteModels({
      removeFromChannels: removeFromChannels && supportsChannelRemoval,
      removePricing: removePricing && canEditPricing,
    });
    if (success) {
      resetDeleteOptions();
      setShowDeleteModal(false);
    } else {
      setDeleting(false);
    }
  };

  // Handle clear selection
  const handleClearSelected = () => {
    setSelectedKeys([]);
  };

  // Handle add selected models to prefill group
  const handleCopyNames = async () => {
    const text = selectedKeys.map((m) => m.model_name).join(',');
    if (!text) return;
    const ok = await copy(text);
    if (ok) {
      showSuccess(t('已复制模型名称'));
    } else {
      showError(t('复制失败'));
    }
  };

  const handleAddToPrefill = () => {
    // Prepare initial data
    const items = selectedKeys.map((m) => m.model_name);
    setPrefillInit({ id: undefined, type: 'model', items });
    setShowAddPrefill(true);
  };

  // 批量变更供应商归属：只登记选择，预览与执行都在 VendorOperationModal 里完成
  const handleAssignVendor = () => {
    setVendorOperation({
      action: VENDOR_ACTION.assign,
      model_ids: selectedKeys.map((model) => model.id),
    });
  };

  return (
    <>
      <div className='flex flex-wrap gap-2 w-full md:w-auto order-2 md:order-1'>
        <Button
          type='primary'
          className='flex-1 md:flex-initial'
          onClick={() => {
            setEditingModel({
              id: undefined,
            });
            setShowEdit(true);
          }}
          size='small'
        >
          {t('添加模型')}
        </Button>

        <Button
          type='secondary'
          className='flex-1 md:flex-initial'
          size='small'
          onClick={() => setShowMissingModal(true)}
        >
          {t('未配置模型')}
        </Button>

        <Popover
          position='bottom'
          trigger='hover'
          content={
            <div className='p-2 max-w-[360px]'>
              <div className='text-[var(--semi-color-text-2)] text-sm'>
                {t(
                  '模型社区需要大家的共同维护，如发现数据有误或想贡献新的模型数据，请访问：',
                )}
              </div>
              <a
                href='https://github.com/basellm/llm-metadata'
                target='_blank'
                rel='noreferrer'
                className='text-blue-600 underline'
              >
                https://github.com/basellm/llm-metadata
              </a>
            </div>
          }
        >
          <Button
            type='secondary'
            className='flex-1 md:flex-initial'
            size='small'
            loading={syncing || previewing}
            onClick={() => {
              setSyncLocale('zh');
              setShowSyncModal(true);
            }}
          >
            {t('同步')}
          </Button>
        </Popover>

        <Button
          type='secondary'
          className='flex-1 md:flex-initial'
          size='small'
          onClick={() => setShowGroupManagement(true)}
        >
          {t('预填组管理')}
        </Button>

        <CompactModeToggle
          compactMode={compactMode}
          setCompactMode={setCompactMode}
          t={t}
        />
      </div>

      <SelectionNotification
        selectedKeys={selectedKeys}
        t={t}
        onDelete={handleDeleteSelectedModels}
        onAddPrefill={handleAddToPrefill}
        onAssignVendor={handleAssignVendor}
        onClear={handleClearSelected}
        onCopy={handleCopyNames}
      />

      <Modal
        title={t('批量删除模型')}
        visible={showDeleteModal}
        onCancel={handleCancelDelete}
        onOk={handleConfirmDelete}
        okText={t('确认删除')}
        cancelText={t('取消')}
        okButtonProps={{ type: 'danger', theme: 'solid' }}
        confirmLoading={deleting}
        maskClosable={false}
      >
        <div className='space-y-3'>
          <div>
            {t('确定要删除所选的 {{count}} 个模型吗？', {
              count: selectedKeys.length,
            })}
          </div>
          <div>
            <Checkbox
              checked={removeFromChannels && supportsChannelRemoval}
              disabled={deleting || !supportsChannelRemoval}
              onChange={(event) =>
                setRemoveFromChannels(Boolean(event.target.checked))
              }
            >
              {t('同时从所有渠道移除所选模型')}
            </Checkbox>
            {!supportsChannelRemoval && (
              <div className='text-[var(--semi-color-text-2)] text-sm'>
                {t('仅精确匹配的模型支持从渠道移除')}
              </div>
            )}
          </div>
          <div>
            <Checkbox
              checked={removePricing}
              disabled={deleting || !canEditPricing}
              onChange={(event) =>
                setRemovePricing(Boolean(event.target.checked))
              }
            >
              {t('同时移除模型定价配置')}
            </Checkbox>
            {(removePricing || !canEditPricing) && (
              <div className='text-[var(--semi-color-text-2)] text-sm'>
                {canEditPricing
                  ? t('移除后内置定价可能重新生效')
                  : t('模型定价由超级管理员管理')}
              </div>
            )}
          </div>
        </div>
      </Modal>

      <SyncWizardModal
        visible={showSyncModal}
        onClose={() => setShowSyncModal(false)}
        loading={syncing || previewing}
        t={t}
        onConfirm={async ({ option, locale }) => {
          setSyncLocale(locale);
          if (option === 'official') {
            await handleSyncUpstream(locale);
          }
          setShowSyncModal(false);
        }}
      />

      <MissingModelsModal
        visible={showMissingModal}
        onClose={() => setShowMissingModal(false)}
        onConfigureModel={(name) => {
          setEditingModel({ id: undefined, model_name: name });
          setShowEdit(true);
          setShowMissingModal(false);
        }}
        t={t}
      />

      <PrefillGroupManagement
        visible={showGroupManagement}
        onClose={() => setShowGroupManagement(false)}
      />

      <EditPrefillGroupModal
        visible={showAddPrefill}
        onClose={() => setShowAddPrefill(false)}
        editingGroup={prefillInit}
        onSuccess={() => setShowAddPrefill(false)}
      />

      <UpstreamConflictModal
        visible={showConflict}
        onClose={() => setShowConflict(false)}
        conflicts={conflicts}
        onSubmit={async (payload) => {
          return await applyUpstreamOverwrite?.({
            overwrite: payload,
            locale: syncLocale,
          });
        }}
        t={t}
        loading={syncing}
      />

      <VendorOperationModal
        visible={Boolean(vendorOperation)}
        operation={vendorOperation}
        vendors={vendors}
        onClose={() => setVendorOperation(null)}
        onSuccess={() => {
          setSelectedKeys([]);
          void refreshData?.();
        }}
      />
    </>
  );
};

export default ModelsActions;
