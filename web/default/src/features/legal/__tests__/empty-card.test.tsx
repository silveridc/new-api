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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { LegalDocument } from '../legal-document'

let client: QueryClient | undefined

afterEach(() => {
  cleanup()
  client?.clear()
  vi.restoreAllMocks()
  localStorage.clear()
})

test('an unconfigured legal document uses the normal solid card', async () => {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: { success: true, data: url === '/api/notice' ? '' : {} },
  }))
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterContextProvider router={router}>
        <LegalDocument
          title='Terms fixture'
          queryKey='legal-card-fixture'
          fetchDocument={async () => ({ success: true, data: '' })}
          emptyMessage='Terms are not configured'
        />
      </RouterContextProvider>
    </QueryClientProvider>
  )
  const card = (await screen.findByText('Terms are not configured')).closest(
    '[data-slot="card"]'
  )
  expect(card).toHaveClass('rounded-xl')
  expect(card).not.toHaveClass('border-dashed')
})
