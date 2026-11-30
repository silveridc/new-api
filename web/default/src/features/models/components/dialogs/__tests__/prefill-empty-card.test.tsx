/*
Copyright (C) 2023-2026 QuantumNous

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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { PrefillGroupManagementDialog } from '../prefill-group-management-dialog'

let client: QueryClient | undefined

afterEach(() => {
  cleanup()
  client?.clear()
  vi.restoreAllMocks()
})

test('an empty prefill list uses a solid card and keeps group creation available', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <PrefillGroupManagementDialog
        open
        onOpenChange={vi.fn()}
        onCreateGroup={vi.fn()}
        onEditGroup={vi.fn()}
      />
    </QueryClientProvider>
  )
  const card = (await screen.findByText('No prefill groups yet')).closest(
    '[data-slot="empty"]'
  )
  expect(card).toHaveClass('border-solid', 'rounded-xl')
  expect(card).not.toHaveClass('border-dashed')
  expect(screen.getByRole('button', { name: 'New Group' })).toBeEnabled()
})
