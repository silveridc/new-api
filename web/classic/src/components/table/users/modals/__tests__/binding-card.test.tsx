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

import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import i18n from '../../../../../i18n/i18n';
import UserBindingManagementModal from '../UserBindingManagementModal';

it('shows a rounded solid card when no accounts are bound', async () => {
  await i18n.changeLanguage('en');
  render(
    <UserBindingManagementModal
      visible
      onCancel={() => {}}
      isMobile={false}
      formApiRef={{ current: null }}
    />,
  );
  const card = screen.getByText(i18n.t('暂无已绑定项')).closest('.semi-card');
  expect(card).toHaveClass('!rounded-2xl', 'border-solid');
  expect(card).not.toHaveClass('border-dashed');
});
