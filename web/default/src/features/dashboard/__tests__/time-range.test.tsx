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
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosAdapter } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import { Dashboard } from '@/features/dashboard'
import { api } from '@/lib/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))
vi.mock('@visactor/vchart', () => ({
  ThemeManager: { setCurrentTheme: vi.fn() },
}))

const originalAdapter = api.defaults.adapter
const animationsDescriptor = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'getAnimations'
)
const adapter = vi.fn<AxiosAdapter>()
const initialRange = {
  start_timestamp: 1795342272,
  end_timestamp: 1795428672,
}
const sevenDayRange = {
  start_timestamp: 1794823872,
  end_timestamp: 1795428672,
}
let client: QueryClient
let latencyMs: number
let holdResponses: boolean
let releaseResponses: Array<() => void>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-23T10:11:12.789Z'))
  localStorage.clear()
  useAuthStore.getState().auth.reset()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
  // Chart color resolution uses canvas, which jsdom does not implement.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  latencyMs = 1000
  holdResponses = false
  releaseResponses = []
  adapter.mockReset()
  adapter.mockImplementation(async (config) => {
    const summary = {
      success_rate: 99.01,
      avg_latency_ms: latencyMs,
      avg_tps: 5,
    }
    const response = {
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
      data: {
        success: true,
        data:
          config.url === '/api/data/perf-metrics/summary'
            ? {
                summary,
                models: [{ model_name: 'range-regression-model', ...summary }],
              }
            : [],
      },
    }
    if (holdResponses) {
      await new Promise<void>((resolve) => releaseResponses.push(resolve))
    }
    return response
  })
  api.defaults.adapter = adapter
})

afterEach(async () => {
  cleanup()
  client.clear()
  await act(async () => {
    releaseResponses.forEach((release) => release())
  })
  api.defaults.adapter = originalAdapter
  if (animationsDescriptor) {
    Object.defineProperty(
      Element.prototype,
      'getAnimations',
      animationsDescriptor
    )
  } else {
    Reflect.deleteProperty(Element.prototype, 'getAnimations')
  }
  useAuthStore.getState().auth.reset()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

async function renderDashboard(section = 'models', role: number = ROLE.ADMIN) {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'viewer', role })
  const root = createRootRoute()
  const authenticated = createRoute({
    getParentRoute: () => root,
    id: '_authenticated',
  })
  const dashboard = createRoute({
    getParentRoute: () => authenticated,
    path: '/dashboard/$section',
    component: Dashboard,
  })
  const router = createRouter({
    routeTree: root.addChildren([authenticated.addChildren([dashboard])]),
    history: createMemoryHistory({ initialEntries: [`/dashboard/${section}`] }),
  })
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>
  )
  if (section === 'flow') {
    await screen.findByText('No flow data available')
  } else {
    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: 'Total Count' })
      ).toHaveAttribute('aria-busy', 'false')
    )
    if (role >= ROLE.ADMIN) await screen.findByText('1.00s')
  }
}

describe('dashboard applied time range', () => {
  it('keeps filter edits as drafts and sends identical exact seconds to quota, performance and the subsequently opened flow section', async () => {
    await renderDashboard()
    const user = userEvent.setup()
    expect(adapter).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Model Analytics Filters',
    })

    await user.click(within(dialog).getByRole('button', { name: '7 Days' }))
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Username' }),
      '  alice  '
    )

    expect(adapter).toHaveBeenCalledTimes(2)
    expect(screen.getByText('1.00s')).toBeInTheDocument()
    latencyMs = 2340
    await user.click(
      within(dialog).getByRole('button', { name: 'Apply Filters' })
    )

    expect(await screen.findByText('2.34s')).toBeVisible()
    expect(adapter).toHaveBeenCalledTimes(4)
    expect(adapter).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/data',
        params: { ...sevenDayRange, default_time: 'day', username: 'alice' },
      })
    )
    expect(adapter).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/data/perf-metrics/summary',
        params: sevenDayRange,
      })
    )
    expect(
      adapter.mock.calls.some(([config]) => config.url?.includes('/flow'))
    ).toBe(false)
    adapter.mockClear()

    await user.click(screen.getByRole('tab', { name: 'Flow' }))

    expect(await screen.findByText('No flow data available')).toBeVisible()
    expect(screen.queryByText('Performance health')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('group', { name: 'Total Count' })
    ).not.toBeInTheDocument()
    expect(adapter).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        url: '/api/data/flow',
        params: { ...sevenDayRange, default_time: 'day', username: 'alice' },
      })
    )
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    const flowDialog = await screen.findByRole('dialog', {
      name: 'Flow Filters',
    })
    expect(
      within(flowDialog).getByRole('textbox', { name: 'Username' })
    ).toHaveValue('alice')
    await user.click(
      within(flowDialog).getByRole('button', { name: 'Apply Filters' })
    )
    await waitFor(() => expect(adapter).toHaveBeenCalledTimes(2))
    expect(
      adapter.mock.calls.map(([config]) => ({
        url: config.url,
        params: config.params,
      }))
    ).toEqual([
      {
        url: '/api/data/flow',
        params: { ...sevenDayRange, default_time: 'day', username: 'alice' },
      },
      {
        url: '/api/data/flow',
        params: { ...sevenDayRange, default_time: 'day', username: 'alice' },
      },
    ])
  })

  it.each(['models', 'flow'])(
    'reapplying an unchanged range in %s starts fresh network requests even while the previous apply is pending',
    async (section) => {
      await renderDashboard(section)
      const user = userEvent.setup()
      const requestsPerApply = section === 'models' ? 2 : 1
      adapter.mockClear()
      holdResponses = true
      latencyMs = 2340
      await user.click(screen.getByRole('button', { name: 'Filter' }))
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Apply Filters',
        })
      )
      await waitFor(() =>
        expect(adapter).toHaveBeenCalledTimes(requestsPerApply)
      )

      latencyMs = 3450
      await user.click(screen.getByRole('button', { name: 'Filter' }))
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Apply Filters',
        })
      )

      await waitFor(() =>
        expect(adapter).toHaveBeenCalledTimes(requestsPerApply * 2)
      )
      const expectedUrls =
        section === 'models'
          ? ['/api/data', '/api/data/perf-metrics/summary']
          : ['/api/data/flow']
      for (const url of expectedUrls) {
        const requests = adapter.mock.calls.filter(
          ([config]) => config.url === url
        )
        expect(requests).toHaveLength(2)
        expect(requests.map(([config]) => config.params)).toEqual([
          url === '/api/data/perf-metrics/summary'
            ? initialRange
            : { ...initialRange, default_time: 'hour' },
          url === '/api/data/perf-metrics/summary'
            ? initialRange
            : { ...initialRange, default_time: 'hour' },
        ])
      }
      await act(async () => {
        releaseResponses
          .splice(requestsPerApply)
          .forEach((release) => release())
      })
      if (section === 'models') {
        expect(await screen.findByText('3.45s')).toBeVisible()
      } else {
        expect(await screen.findByText('No flow data available')).toBeVisible()
      }
      await act(async () => {
        releaseResponses.forEach((release) => release())
      })
      if (section === 'models') {
        expect(screen.getByText('3.45s')).toBeVisible()
        expect(screen.queryByText('2.34s')).not.toBeInTheDocument()
      }
    }
  )

  it('resolves cleared bounds once at apply time and reuses that range when flow is opened later', async () => {
    await renderDashboard()
    const user = userEvent.setup()
    adapter.mockClear()
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Model Analytics Filters',
    })
    await user.click(
      within(dialog).getAllByRole('button', { name: 'Clear' })[0]
    )
    await user.click(within(dialog).getByRole('button', { name: 'Clear' }))
    await user.click(
      within(dialog).getByRole('button', { name: 'Apply Filters' })
    )
    await waitFor(() => expect(adapter).toHaveBeenCalledTimes(2))
    const appliedRange = {
      start_timestamp: 1795345872,
      end_timestamp: 1795432272,
    }
    expect(adapter).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/data',
        params: { ...appliedRange, default_time: 'hour' },
      })
    )
    expect(adapter).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/data/perf-metrics/summary',
        params: appliedRange,
      })
    )
    adapter.mockClear()

    vi.setSystemTime(new Date('2026-11-23T12:11:12.789Z'))
    await user.click(screen.getByRole('tab', { name: 'Flow' }))

    expect(await screen.findByText('No flow data available')).toBeVisible()
    expect(adapter).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        url: '/api/data/flow',
        params: { ...appliedRange, default_time: 'hour' },
      })
    )
  })

  it('uses self endpoints for ordinary users without mounting performance or requesting hidden sections', async () => {
    await renderDashboard('models', ROLE.USER)
    const user = userEvent.setup()
    expect(
      screen.queryByRole('tab', { name: 'User Analytics' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Performance health')).not.toBeInTheDocument()
    expect(adapter).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        url: '/api/data/self',
        params: { ...initialRange, default_time: 'hour' },
      })
    )
    await user.click(screen.getByRole('button', { name: 'Filter' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Model Analytics Filters',
    })
    expect(
      within(dialog).queryByRole('textbox', { name: 'Username' })
    ).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '7 Days' }))
    expect(adapter).toHaveBeenCalledTimes(1)
    await user.click(
      within(dialog).getByRole('button', { name: 'Apply Filters' })
    )
    await waitFor(() => expect(adapter).toHaveBeenCalledTimes(2))
    adapter.mockClear()

    await user.click(screen.getByRole('tab', { name: 'Flow' }))

    expect(await screen.findByText('No flow data available')).toBeVisible()
    expect(adapter).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        url: '/api/data/flow/self',
        params: { ...sevenDayRange, default_time: 'day' },
      })
    )
    expect(screen.queryByText('Performance health')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('group', { name: 'Total Count' })
    ).not.toBeInTheDocument()
  })
})
