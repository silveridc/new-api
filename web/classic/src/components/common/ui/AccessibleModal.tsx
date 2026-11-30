/*
Copyright (C) 2025 QuantumNous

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

import { cloneElement, isValidElement, useId } from 'react';
import { Modal } from '@douyinfe/semi-ui';
import type { ModalReactProps } from '@douyinfe/semi-ui/lib/es/modal/Modal';

// Semi uses the same title/body IDs in every modal. Unique names keep stacked
// role editors and security verification dialogs distinguishable to assistive tools.
export default function AccessibleModal(
  props: Omit<ModalReactProps, 'modalRender'>,
) {
  const titleId = useId();
  return (
    <Modal
      {...props}
      title={<span id={titleId}>{props.title}</span>}
      modalRender={(node) => {
        if (
          !isValidElement<{
            'aria-label'?: string;
            'aria-labelledby'?: string;
            'aria-describedby'?: string;
          }>(node)
        )
          return node;
        return cloneElement(node, {
          'aria-labelledby': titleId,
          'aria-describedby': undefined,
        });
      }}
    />
  );
}
