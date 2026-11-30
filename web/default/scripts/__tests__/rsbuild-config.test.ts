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

import createConfig from '../../rsbuild.config'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('independent root frontend build', () => {
  test.each(['development', 'production'])(
    'builds %s assets at root despite a retired subpath variable',
    (envMode) => {
      vi.stubEnv('VITE_UI_BASE', '/next/')
      vi.stubEnv('UI_DIST_DIR', undefined)

      const config = createConfig({ env: envMode, envMode, command: 'build' })

      expect(config.output?.assetPrefix).toBe('/')
      expect(config.output?.distPath).toEqual({ root: 'dist' })
    }
  )

  test('isolates verification output without changing public asset URLs', () => {
    vi.stubEnv('UI_DIST_DIR', 'dist-root-verification')

    const config = createConfig({
      env: 'production',
      envMode: 'production',
      command: 'build',
    })

    expect(config.output?.assetPrefix).toBe('/')
    expect(config.output?.distPath).toEqual({ root: 'dist-root-verification' })
  })
})
