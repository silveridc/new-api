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

import React from 'react';
import { Modal, Form } from '@douyinfe/semi-ui';
import type { TFunction } from 'i18next';
import type { DashboardInputs } from '../../../types/dashboard-hooks';

interface SearchModalProps {
  searchModalVisible: boolean;
  handleSearchConfirm: () => void | Promise<void>;
  handleCloseModal: () => void;
  isMobile: boolean;
  isAdminUser: boolean;
  inputs: DashboardInputs;
  dataExportDefaultTime: string;
  timeOptions: { label: string; value: string }[];
  handleInputChange: (value: string, name: keyof DashboardInputs) => void;
  t: TFunction;
}

const SearchModal = ({
  searchModalVisible,
  handleSearchConfirm,
  handleCloseModal,
  isMobile,
  isAdminUser,
  inputs,
  dataExportDefaultTime,
  timeOptions,
  handleInputChange,
  t,
}: SearchModalProps) => {
  const FORM_FIELD_PROPS = {
    className: 'w-full mb-2 !rounded-lg',
  };

  const { start_timestamp, end_timestamp } = inputs;

  return (
    <Modal
      title={t('搜索条件')}
      visible={searchModalVisible}
      onOk={handleSearchConfirm}
      onCancel={handleCloseModal}
      closeOnEsc={true}
      size={isMobile ? 'full-width' : 'small'}
      centered
    >
      <Form<
        Pick<
          DashboardInputs,
          | 'start_timestamp'
          | 'end_timestamp'
          | 'username'
          | 'data_export_default_time'
        >
      >
        layout='vertical'
        className='w-full'
      >
        <Form.DatePicker
          {...FORM_FIELD_PROPS}
          field='start_timestamp'
          label={t('起始时间')}
          initValue={start_timestamp}
          type='dateTime'
          name='start_timestamp'
          onChange={(value) =>
            handleInputChange(
              typeof value === 'string' ? value : String(value ?? ''),
              'start_timestamp',
            )
          }
        />
        <Form.DatePicker
          {...FORM_FIELD_PROPS}
          field='end_timestamp'
          label={t('结束时间')}
          initValue={end_timestamp}
          type='dateTime'
          name='end_timestamp'
          onChange={(value) =>
            handleInputChange(
              typeof value === 'string' ? value : String(value ?? ''),
              'end_timestamp',
            )
          }
        />
        <Form.Select
          {...FORM_FIELD_PROPS}
          field='data_export_default_time'
          label={t('时间粒度')}
          initValue={dataExportDefaultTime}
          placeholder={t('时间粒度')}
          name='data_export_default_time'
          optionList={timeOptions}
          onChange={(value) => {
            if (typeof value === 'string')
              handleInputChange(value, 'data_export_default_time');
          }}
        />
        {isAdminUser && (
          <Form.Input
            {...FORM_FIELD_PROPS}
            field='username'
            label={t('用户名称')}
            placeholder={t('可选值')}
            name='username'
            onChange={(value) => handleInputChange(value, 'username')}
          />
        )}
      </Form>
    </Modal>
  );
};

export default SearchModal;
