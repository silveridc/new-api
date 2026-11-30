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
import { render, screen, fireEvent } from '@testing-library/react';
import { createPortal } from 'react-dom';
import type { ColumnProps } from '@douyinfe/semi-ui/lib/es/table/interface';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const boundary = vi.hoisted(() => {
  const canvas = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'getContext',
  );
  const resize = globalThis.ResizeObserver;
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: () => ({
      fillRect() {},
      measureText: () => ({ width: 0 }),
    }),
  });
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return { mobile: false, canvas, resize };
});

afterAll(() => {
  if (boundary.canvas)
    Object.defineProperty(
      HTMLCanvasElement.prototype,
      'getContext',
      boundary.canvas,
    );
  globalThis.ResizeObserver = boundary.resize;
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../../../hooks/common/useIsMobile', () => ({
  useIsMobile: () => boundary.mobile,
}));

import CardTable from '../CardTable';
import { EMPTY_STATE_TIPS } from '../../EmptyState';

const columns = [{ key: 'username', dataIndex: 'username', title: 'Username' }];

describe('CardTable shared empty state', () => {
  beforeEach(() => {
    boundary.mobile = false;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  it.each([false, true])(
    'uses the shared translated tip with mobile=%s',
    (mobile) => {
      boundary.mobile = mobile;
      render(<CardTable columns={columns} dataSource={[]} loading={false} />);
      expect(screen.getByText(EMPTY_STATE_TIPS[5])).toBeInTheDocument();
      expect(screen.queryByText('搜索无结果')).not.toBeInTheDocument();
    },
  );

  it('preserves an explicit contextual empty message', () => {
    render(
      <CardTable
        columns={columns}
        dataSource={[]}
        empty={<div>No providers configured</div>}
      />,
    );
    expect(screen.getByText('No providers configured')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_STATE_TIPS[5])).not.toBeInTheDocument();
  });

  it('renders mobile raw primitives and elements without rendering unknown objects', () => {
    boundary.mobile = true;
    render(
      <CardTable
        rowKey='id'
        dataSource={[
          {
            id: 7,
            username: 'alice',
            requests: 12,
            content: <strong>Active</strong>,
            metadata: { provider: 'private' },
          },
        ]}
        columns={[
          ...columns,
          { key: 'requests', dataIndex: 'requests', title: 'Requests' },
          { key: 'content', dataIndex: 'content', title: 'Content' },
          { key: 'metadata', dataIndex: 'metadata', title: 'Metadata' },
        ]}
      />,
    );
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('Active').tagName).toBe('STRONG');
    expect(screen.getByText('-')).toBeInTheDocument();
  });

  it('preserves mobile custom cell children, portals and typed expanded rows', () => {
    boundary.mobile = true;
    interface Row {
      id: number;
      username: string;
    }
    const customColumns: ColumnProps<Row>[] = [
      {
        key: 'username',
        title: 'Username',
        render: (_text: unknown, row) => ({
          children: <strong>{row.username}</strong>,
          props: { colSpan: 1 },
        }),
      },
      {
        key: 'actions',
        render: (_text: unknown, row) =>
          createPortal(<span>Action for {row.username}</span>, document.body),
      },
    ];
    render(
      <CardTable<Row>
        rowKey={(row) => String(row?.id)}
        columns={customColumns}
        dataSource={[{ id: 7, username: 'alice' }]}
        expandedRowRender={(row) => <div>Details for {row?.username}</div>}
      />,
    );
    expect(screen.getByText('alice').tagName).toBe('STRONG');
    expect(screen.getByText('Action for alice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /详情$/ }));
    expect(screen.getByRole('button', { name: /收起$/ })).toBeInTheDocument();
    expect(screen.getByText('Details for alice')).toBeInTheDocument();
  });

  it('renders populated rows without an empty-state tip', () => {
    render(
      <CardTable
        rowKey='id'
        columns={columns}
        dataSource={[{ id: 1, username: 'alice' }]}
      />,
    );
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_STATE_TIPS[5])).not.toBeInTheDocument();
  });
});
