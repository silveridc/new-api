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

import { AdvancedCustomEditorDialog } from '../dialogs/advanced-custom-editor-dialog'

test.each(['Model List', 'Balance Query'])(
  'unconfigured %s routes use a solid rounded card',
  async (tab) => {
    render(
      <AdvancedCustomEditorDialog
        open
        value=''
        onOpenChange={vi.fn()}
        onSave={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('tab', { name: new RegExp(tab) }))
    const button = screen.getByRole('button', { name: 'Add management route' })
    expect(button.parentElement).toHaveClass('rounded-xl', 'border-solid')
    expect(button.parentElement).not.toHaveClass('border-dashed')
    await userEvent.click(button)
    expect(
      screen.queryByRole('button', { name: 'Add management route' })
    ).not.toBeInTheDocument()
  }
)
