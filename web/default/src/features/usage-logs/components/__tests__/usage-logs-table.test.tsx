/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import type { DataTablePageProps } from '@/components/data-table'

import { UsageLogsProvider } from '../usage-logs-provider'
import { UsageLogsTable } from '../usage-logs-table'

const mocks = vi.hoisted(() => ({
  fetchLogsByCategory: vi.fn(),
  navigate: vi.fn(),
  search: {} as Record<string, unknown>,
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    getRouteApi: () => ({
      useSearch: () => mocks.search,
      useNavigate: () => mocks.navigate,
    }),
    useNavigate: () => mocks.navigate,
  }
})

vi.mock('@/features/usage-logs/lib/utils', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/features/usage-logs/lib/utils')>()
  return { ...actual, fetchLogsByCategory: mocks.fetchLogsByCategory }
})

vi.mock('../../lib/columns', () => ({
  useColumnsByCategory: () => [{ accessorKey: 'model_name', header: 'Model' }],
}))

vi.mock('@/components/data-table', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/data-table')>()
  return { ...actual, DataTablePage: TestDataTablePage }
})

function TestDataTablePage(
  props: Pick<
    DataTablePageProps<Record<string, unknown>>,
    'table' | 'renderRow'
  >
) {
  return (
    <table>
      <tbody>
        {props.table
          .getRowModel()
          .rows.map((row) =>
            props.renderRow?.(row, { getCellClassName: () => undefined })
          )}
      </tbody>
    </table>
  )
}

function makeLog(content: string) {
  return {
    id: 42,
    user_id: 7,
    created_at: 1_780_000_000,
    type: 2,
    content,
    username: 'tester',
    token_name: 'test-token',
    model_name: 'test-model',
    quota: 1000,
    prompt_tokens: 12,
    completion_tokens: 8,
    use_time: 1.2,
    is_stream: false,
    channel: 3,
    channel_name: 'test-channel',
    token_id: 4,
    group: 'default',
    ip: '',
    other: '',
    request_id: 'request-42',
    upstream_request_id: '',
  }
}

beforeEach(() => {
  mocks.navigate.mockReset()
  mocks.search = {}
  mocks.fetchLogsByCategory.mockReset()
  mocks.fetchLogsByCategory.mockResolvedValue({
    success: true,
    data: { items: [makeLog('initial request details')], total: 1 },
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

test('expanded log details remain open when a refresh replaces the row object', async () => {
  const user = userEvent.setup()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <UsageLogsProvider>
        <UsageLogsTable logCategory='common' />
      </UsageLogsProvider>
    </QueryClientProvider>
  )

  await user.click(await screen.findByText('test-model'))
  expect(await screen.findByText('initial request details')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
    'aria-expanded',
    'true'
  )

  mocks.fetchLogsByCategory.mockResolvedValueOnce({
    success: true,
    data: { items: [makeLog('refreshed request details')], total: 1 },
  })
  await client.invalidateQueries({ queryKey: ['logs'] })

  expect(await screen.findByText('refreshed request details')).toBeVisible()
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Collapse' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  )
  expect(screen.getByText('request-42')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Collapse' }))
  expect(
    screen.queryByText('refreshed request details')
  ).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Expand' })).toHaveAttribute(
    'aria-expanded',
    'false'
  )
  client.clear()
})
