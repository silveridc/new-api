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

import React, { Suspense, lazy } from 'react';
import { Spin } from '@douyinfe/semi-ui';
import type { MarkdownRendererProps } from './MarkdownRenderer';

// Keep the markdown engine outside the synchronous page imports.
const MarkdownRenderer = lazy(() => import('./MarkdownRenderer'));

const LazyMarkdownRenderer = (
  props: MarkdownRendererProps,
): React.ReactElement => (
  <Suspense
    fallback={
      <div className='flex justify-center py-6'>
        <Spin />
      </div>
    }
  >
    <MarkdownRenderer {...props} />
  </Suspense>
);

export default LazyMarkdownRenderer;
