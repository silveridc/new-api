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
import { expect, test, vi } from 'vitest'

import { EmptyState } from '../empty-state'
import { Empty, EmptyTitle } from '../ui/empty'

test('bordered empty cards have solid borders and keep their action usable', async () => {
  const action = vi.fn()
  const view = render(
    <EmptyState
      bordered
      title='No records'
      action={
        <button type='button' onClick={action}>
          Create record
        </button>
      }
    />
  )
  const card = screen.getByText('No records').closest('[data-slot="empty"]')
  expect(card).toHaveClass('rounded-xl', 'border', 'border-solid')
  expect(card).not.toHaveClass('border-dashed')
  screen.getByRole('button', { name: 'Create record' }).click()
  expect(action).toHaveBeenCalledOnce()
  view.rerender(<EmptyState title='No records' />)
  expect(
    screen.getByText('No records').closest('[data-slot="empty"]')
  ).not.toHaveClass('border')
})

test('the shared empty primitive keeps rounded solid borders when given a border', () => {
  render(
    <Empty className='border'>
      <EmptyTitle>No groups</EmptyTitle>
    </Empty>
  )
  expect(
    screen.getByText('No groups').closest('[data-slot="empty"]')
  ).toHaveClass('rounded-xl', 'border-solid')
})
