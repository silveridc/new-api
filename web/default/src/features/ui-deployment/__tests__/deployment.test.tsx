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
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { InternalAxiosRequestConfig } from 'axios'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { UIDeployment } from '..'

const originalAdapter = api.defaults.adapter
const nginxConfig = 'server { root /var/www/new-api/web/default/dist; }\n'
let settings = {
  default_ui_variant: 'classic',
  saved_ui_variant: 'classic',
  next_ui_available: true,
  use_nginx: false,
}
let requests: InternalAxiosRequestConfig[]
let saveSuccess: boolean
let configText: string
let client: QueryClient
const assign = vi.fn()
const createObjectURL = vi.fn((_blob: Blob) => 'blob:nginx-config')

function renderDeployment() {
  return render(
    <QueryClientProvider client={client}>
      <UIDeployment />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  settings = {
    default_ui_variant: 'classic',
    saved_ui_variant: 'classic',
    next_ui_available: true,
    use_nginx: false,
  }
  requests = []
  saveSuccess = true
  configText = nginxConfig
  assign.mockReset()
  createObjectURL.mockClear()
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  api.defaults.adapter = async (config) => {
    requests.push(config)
    let data: unknown
    if (config.url === '/api/ui-deployment/nginx-config') {
      data = configText
    } else if (config.method === 'put') {
      const variant = JSON.parse(config.data).default_ui_variant
      data = {
        success: saveSuccess,
        message: saveSuccess
          ? ''
          : 'The new interface is not bundled in this build',
        data: {
          ...settings,
          default_ui_variant: variant,
          saved_ui_variant: variant,
        },
      }
    } else {
      data = { success: true, data: settings }
    }
    return { data, status: 200, statusText: 'OK', headers: {}, config }
  }
  const location = { ...window.location, assign }
  vi.stubGlobal(
    'window',
    new Proxy(window, {
      get: (target, key) =>
        key === 'location' ? location : Reflect.get(target, key),
    })
  )
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL,
      revokeObjectURL: vi.fn(),
    })
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  client.clear()
  api.defaults.adapter = originalAdapter
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('saving a Go-served interface reloads the whole application at the root', async () => {
  const user = userEvent.setup()
  renderDeployment()
  await user.click(await screen.findByRole('radio', { name: 'New interface' }))
  expect(requests.filter((request) => request.method === 'put')).toHaveLength(0)
  await user.click(
    screen.getByRole('button', { name: 'Save default interface' })
  )
  await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
  const save = requests.find((request) => request.method === 'put')
  expect(save?.url).toBe('/api/ui-deployment')
  expect(JSON.parse(save?.data)).toEqual({ default_ui_variant: 'next' })
})

it('a refused save leaves the current application in place and keeps the draft', async () => {
  saveSuccess = false
  const errorToast = vi.spyOn(toast, 'error')
  const user = userEvent.setup()
  renderDeployment()
  await user.click(await screen.findByRole('radio', { name: 'New interface' }))
  await user.click(
    screen.getByRole('button', { name: 'Save default interface' })
  )
  await waitFor(() => expect(errorToast).toHaveBeenCalled())
  expect(assign).not.toHaveBeenCalled()
  expect(screen.getByRole('radio', { name: 'New interface' })).toBeChecked()
  expect(
    screen.getByRole('button', { name: 'Save default interface' })
  ).toBeEnabled()
})

it.each(['classic', 'next'])(
  'nginx target %s downloads a template without saving, including an unbundled new interface',
  async (target) => {
    settings.use_nginx = true
    settings.next_ui_available = false
    settings.saved_ui_variant = target === 'classic' ? 'next' : 'classic'
    const user = userEvent.setup()
    renderDeployment()
    const targetRadio = await screen.findByRole('radio', {
      name: target === 'classic' ? 'Classic interface' : 'New interface',
    })
    expect(targetRadio).not.toHaveAttribute('aria-disabled', 'true')
    await user.click(targetRadio)
    expect(targetRadio).toBeChecked()
    const save = screen.getByRole('button', { name: 'Save default interface' })
    expect(save).toBeDisabled()
    await user.click(save)
    await user.click(
      screen.getByRole('button', { name: 'Download nginx configuration' })
    )
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1))
    expect(requests.filter((request) => request.method === 'put')).toHaveLength(
      0
    )
    expect(
      requests.find((request) => request.url?.endsWith('/nginx-config'))?.params
    ).toEqual({ variant: target })
    expect(assign).not.toHaveBeenCalled()
    const file = createObjectURL.mock.calls[0][0]
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.addEventListener('load', () => resolve(String(reader.result)), {
        once: true,
      })
      reader.readAsText(file)
    })
    expect(text).toBe(nginxConfig)
    expect(
      screen.getByText(/apply the downloaded configuration and reload nginx/)
    ).toBeVisible()
    expect(
      screen.queryByText(/only the classic interface can be served/)
    ).not.toBeInTheDocument()
  }
)

it('a Go build without the new bundle disables that option and rejects saving it', async () => {
  settings.next_ui_available = false
  settings.saved_ui_variant = 'next'
  const user = userEvent.setup()
  renderDeployment()
  expect(
    await screen.findByRole('radio', { name: 'New interface' })
  ).toHaveAttribute('aria-disabled', 'true')
  const save = screen.getByRole('button', { name: 'Save default interface' })
  expect(save).toBeDisabled()
  await user.click(save)
  expect(requests.filter((request) => request.method === 'put')).toHaveLength(0)
  expect(
    screen.getByText(/This binary does not bundle web\/default\/dist/)
  ).toBeVisible()
})

it('an empty nginx response reports failure without producing a configuration file', async () => {
  configText = ''
  const errorToast = vi.spyOn(toast, 'error')
  const user = userEvent.setup()
  renderDeployment()
  await screen.findByRole('radio', { name: 'Classic interface' })
  await user.click(
    screen.getByRole('button', { name: 'Download nginx configuration' })
  )
  await waitFor(() => expect(errorToast).toHaveBeenCalled())
  expect(createObjectURL).not.toHaveBeenCalled()
})
