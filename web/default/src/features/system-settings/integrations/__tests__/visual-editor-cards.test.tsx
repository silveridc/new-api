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

import { AmountDiscountVisualEditor } from '../amount-discount-visual-editor'
import { AmountOptionsVisualEditor } from '../amount-options-visual-editor'
import { CreemProductsVisualEditor } from '../creem-products-visual-editor'
import { PaymentMethodsVisualEditor } from '../payment-methods-visual-editor'

test.each([
  {
    Editor: AmountDiscountVisualEditor,
    value: '{}',
    message:
      'No discount tiers configured. Click "Add discount tier" to get started.',
  },
  {
    Editor: AmountOptionsVisualEditor,
    value: '[]',
    message: 'No amount options configured. Add amounts below to get started.',
  },
  {
    Editor: CreemProductsVisualEditor,
    value: '[]',
    message: 'No products configured. Click "Add product" to get started.',
  },
  {
    Editor: PaymentMethodsVisualEditor,
    value: '[]',
    message:
      'No payment methods configured. Click "Add method" or use templates to get started.',
  },
])(
  'uses a solid rounded empty card in $Editor.name',
  ({ Editor, value, message }) => {
    const onChange = vi.fn()
    render(<Editor value={value} onChange={onChange} />)
    expect(screen.getByText(message)).toHaveClass('border-solid', 'rounded-xl')
    expect(screen.getByText(message)).not.toHaveClass('border-dashed')
    expect(onChange).not.toHaveBeenCalled()
  }
)
