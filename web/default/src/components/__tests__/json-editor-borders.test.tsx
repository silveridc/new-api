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
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'

import { JsonEditor } from '../json-editor'

test('empty JSON editors use a solid card without disabling row creation', async () => {
  render(
    <JsonEditor value='' onChange={vi.fn()} emptyMessage='No mappings yet' />
  )
  const card = screen.getByText('No mappings yet')
  expect(card).toHaveClass('border-solid', 'rounded-xl')
  expect(card).not.toHaveClass('border-dashed')
  await userEvent.click(screen.getByRole('button', { name: 'Add Row' }))
  expect(screen.queryByText('No mappings yet')).not.toBeInTheDocument()
  expect(screen.getByPlaceholderText('Key')).toBeVisible()
})
