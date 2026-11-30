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
import { render, screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, test } from 'vitest'

import type { CustomOAuthFormValues } from '../../types'
import { PresetSelector } from '../preset-selector'

function PresetHarness() {
  const form = useForm<CustomOAuthFormValues>()
  return <PresetSelector form={form} />
}

test('preset quick setup uses the normal rounded settings card', () => {
  render(<PresetHarness />)
  const card = screen
    .getByText('Quick Setup from Preset')
    .closest('[data-settings-form-span="full"]')
  expect(card).toHaveClass('border', 'rounded-xl')
  expect(card).not.toHaveClass('border-dashed')
  expect(screen.getByRole('combobox', { name: 'Select preset' })).toBeEnabled()
})
