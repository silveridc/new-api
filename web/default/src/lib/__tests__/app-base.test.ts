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
import { afterEach, describe, expect, test, vi } from 'vitest'

import { appUrl } from '../app-base'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('root application URLs', () => {
  test.each([
    ['', '/'],
    ['/', '/'],
    ['wallet?tab=orders#pending', '/wallet?tab=orders#pending'],
    [
      '/sign-in?redirect=%2Fkeys#continue',
      '/sign-in?redirect=%2Fkeys#continue',
    ],
    ['//attacker.example/path', '/attacker.example/path'],
    ['\\attacker.example/path', '/attacker.example/path'],
    [' \t//attacker.example/path', '/attacker.example/path'],
  ])('joins %s to a single local root path', (path, expected) => {
    expect(appUrl(path)).toBe(expected)
  })

  test('keeps application URLs at root when a retired subpath variable is present', async () => {
    vi.stubEnv('VITE_UI_BASE', '/next/')
    vi.resetModules()
    const rootApp = await import('../app-base')

    expect(rootApp.APP_BASE).toBe('/')
    expect(rootApp.appUrl('/wallet')).toBe('/wallet')
  })
})
