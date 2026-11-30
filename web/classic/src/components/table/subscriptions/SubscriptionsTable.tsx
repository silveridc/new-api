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

import React, { useMemo } from 'react';
import CardTable from '../../common/ui/CardTable';
import { getSubscriptionsColumns } from './SubscriptionsColumnDefs';

import type { SubscriptionsData } from '../../../hooks/subscriptions/useSubscriptionsData';
import type { SubscriptionColumnOptions } from './SubscriptionsColumnDefs';

const SubscriptionsTable = (
  subscriptionsData: SubscriptionsData & SubscriptionColumnOptions,
) => {
  const {
    plans,
    loading,
    compactMode,
    openEdit,
    setPlanEnabled,
    openReset,
    t,
    enableEpay,
    complianceConfirmed,
  } = subscriptionsData;

  const columns = useMemo(() => {
    return getSubscriptionsColumns({
      t,
      openEdit,
      setPlanEnabled,
      openReset,
      enableEpay,
      complianceConfirmed,
    });
  }, [t, openEdit, setPlanEnabled, openReset, enableEpay, complianceConfirmed]);

  const tableColumns = useMemo(() => {
    return compactMode
      ? columns.map((col) => {
          if (col.dataIndex === 'operate') {
            const { fixed: _fixed, ...rest } = col;
            return rest;
          }
          return col;
        })
      : columns;
  }, [compactMode, columns]);

  return (
    <CardTable
      columns={tableColumns}
      dataSource={plans}
      scroll={compactMode ? undefined : { x: 'max-content' }}
      pagination={false}
      hidePagination={true}
      loading={loading}
      rowKey={(row) => String(row?.plan.id ?? '')}
      className='overflow-hidden'
      size='middle'
    />
  );
};

export default SubscriptionsTable;
