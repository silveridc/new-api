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
import type { Key, ReactNode } from 'react';
import type { TableProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import { useTranslation } from 'react-i18next';
import {
  Table,
  Card,
  Skeleton,
  Pagination,
  Button,
  Collapsible,
} from '@douyinfe/semi-ui';
import { IconChevronDown, IconChevronUp } from '@douyinfe/semi-icons';
import EmptyState from '../EmptyState';
import { useIsMobile } from '../../../hooks/common/useIsMobile';
import { useMinimumLoadingTime } from '../../../hooks/common/useMinimumLoadingTime';

/**
 * CardTable 响应式表格组件
 *
 * 在桌面端渲染 Semi-UI 的 Table 组件，在移动端则将每一行数据渲染成 Card 形式。
 * 该组件与 Table 组件的大部分 API 保持一致，只需将原 Table 换成 CardTable 即可。
 */
export interface CardTableProps<Row extends object> extends TableProps<Row> {
  rowKey?:
    Extract<keyof Row, string> | Exclude<TableProps<Row>['rowKey'], string>;
  hidePagination?: boolean;
  visibleColumns?: Record<string, boolean>;
}

function renderCellContent(value: unknown): ReactNode {
  if (
    value == null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean' ||
    React.isValidElement(value)
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    const children: unknown[] = value;
    return children.map(renderCellContent);
  }
  if (typeof value === 'object' && 'children' in value) {
    return renderCellContent(value.children);
  }
  return null;
}

const CardTable = <Row extends object>({
  columns = [],
  dataSource = [],
  loading = false,
  rowKey,
  hidePagination = false,
  empty = <EmptyState />,
  ...tableProps
}: CardTableProps<Row>): ReactNode => {
  const isMobile = useIsMobile();
  const { t } = useTranslation();

  const showSkeleton = useMinimumLoadingTime(loading);

  const getRowKey = (record: Row, index: number): Key => {
    if (typeof rowKey === 'function') return rowKey(record);
    const key: unknown = Reflect.get(record, rowKey ?? 'key');
    return typeof key === 'string' ||
      typeof key === 'number' ||
      typeof key === 'bigint'
      ? key
      : index;
  };

  if (!isMobile) {
    const finalTableProps: TableProps<Row> = hidePagination
      ? { ...tableProps, pagination: false }
      : tableProps;

    return (
      <Table
        columns={columns}
        dataSource={dataSource}
        loading={loading}
        rowKey={rowKey}
        empty={empty}
        {...finalTableProps}
      />
    );
  }

  if (showSkeleton) {
    const visibleCols = columns.filter((col) => {
      if (tableProps?.visibleColumns && col.key) {
        return tableProps.visibleColumns[String(col.key)];
      }
      return true;
    });

    const renderSkeletonCard = (key: Key): ReactNode => {
      const placeholder = (
        <div className='p-2'>
          {visibleCols.map((col, idx) => {
            if (!col.title) {
              return (
                <div key={idx} className='mt-2 flex justify-end'>
                  <Skeleton.Title style={{ width: 100, height: 24 }} />
                </div>
              );
            }

            return (
              <div
                key={idx}
                className='flex justify-between items-center py-1 border-b last:border-b-0 border-solid'
                style={{ borderColor: 'var(--semi-color-border)' }}
              >
                <Skeleton.Title style={{ width: 80, height: 14 }} />
                <Skeleton.Title
                  style={{
                    width: `${50 + (idx % 3) * 10}%`,
                    maxWidth: 180,
                    height: 14,
                  }}
                />
              </div>
            );
          })}
        </div>
      );

      return (
        <Card key={key} className='!rounded-2xl shadow-sm'>
          <Skeleton loading={true} active placeholder={placeholder}></Skeleton>
        </Card>
      );
    };

    return (
      <div className='flex flex-col gap-2'>
        {[1, 2, 3].map((i) => renderSkeletonCard(i))}
      </div>
    );
  }

  const isEmpty = !showSkeleton && (!dataSource || dataSource.length === 0);

  const MobileRowCard = ({ record, index }: { record: Row; index: number }) => {
    const [showDetails, setShowDetails] = useState(false);
    const rowKeyVal = getRowKey(record, index);

    const hasDetails =
      tableProps.expandedRowRender &&
      (!tableProps.rowExpandable || tableProps.rowExpandable(record));

    return (
      <Card key={rowKeyVal} className='!rounded-2xl shadow-sm'>
        {columns.map((col, colIdx) => {
          if (
            tableProps?.visibleColumns &&
            !tableProps.visibleColumns[String(col.key)]
          ) {
            return null;
          }

          const title = col.title;
          const text: unknown =
            col.dataIndex === undefined
              ? undefined
              : Reflect.get(record, col.dataIndex);
          const cellContent = col.render
            ? col.render(text, record, index)
            : renderCellContent(text);
          // Semi cell-span descriptors carry their content in children. Other
          // render results (including portals) remain ordinary React nodes.
          let content: ReactNode;
          if (
            cellContent !== null &&
            typeof cellContent === 'object' &&
            !React.isValidElement(cellContent) &&
            'props' in cellContent &&
            'children' in cellContent
          ) {
            content = cellContent.children;
          } else {
            content = cellContent;
          }

          if (!title) {
            return (
              <div key={col.key || colIdx} className='mt-2 flex justify-end'>
                {content}
              </div>
            );
          }

          return (
            <div
              key={col.key || colIdx}
              className='flex justify-between items-start py-1 border-b last:border-b-0 border-solid'
              style={{ borderColor: 'var(--semi-color-border)' }}
            >
              <span className='font-medium text-gray-600 mr-2 whitespace-nowrap select-none'>
                {typeof title === 'function' ? title() : title}
              </span>
              <div className='flex-1 break-all flex justify-end items-center gap-1'>
                {content !== undefined && content !== null ? content : '-'}
              </div>
            </div>
          );
        })}

        {hasDetails && (
          <>
            <Button
              theme='borderless'
              size='small'
              className='w-full flex justify-center mt-2'
              icon={showDetails ? <IconChevronUp /> : <IconChevronDown />}
              onClick={(e) => {
                e.stopPropagation();
                setShowDetails(!showDetails);
              }}
            >
              {showDetails ? t('收起') : t('详情')}
            </Button>
            <Collapsible isOpen={showDetails} keepDOM>
              <div className='pt-2'>
                {tableProps.expandedRowRender?.(record, index)}
              </div>
            </Collapsible>
          </>
        )}
      </Card>
    );
  };

  if (isEmpty) {
    return empty;
  }

  return (
    <div className='flex flex-col gap-2'>
      {dataSource.map((record, index) => (
        <MobileRowCard
          key={getRowKey(record, index)}
          record={record}
          index={index}
        />
      ))}
      {!hidePagination && tableProps.pagination && dataSource.length > 0 && (
        <div className='mt-2 flex justify-center'>
          <Pagination
            {...(typeof tableProps.pagination === 'object'
              ? tableProps.pagination
              : {})}
          />
        </div>
      )}
    </div>
  );
};

export default CardTable;
