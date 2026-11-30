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
import i18n from '../../../../i18n/i18n';
import ModelEndpoints from '../modal/components/ModelEndpoints';

it('separates model endpoints with solid lines while preserving paths and methods', () => {
  render(
    <ModelEndpoints
      t={i18n.t}
      modelData={{
        key: 'model-1',
        model_name: 'test-model',
        quota_type: 0,
        model_ratio: 1,
        model_price: 0,
        completion_ratio: 1,
        enable_groups: ['default'],
        supported_endpoint_types: ['openai', 'gemini'],
      }}
      endpointMap={{
        openai: { path: '/v1/chat/completions', method: 'POST' },
        gemini: { path: '/models/{model}:generateContent', method: 'POST' },
      }}
    />,
  );
  for (const path of [
    '/v1/chat/completions',
    '/models/test-model:generateContent',
  ]) {
    const row = screen.getByText(path).closest('.border-b');
    expect(row).toHaveClass('border-solid');
    expect(row).not.toHaveClass('border-dashed');
  }
  expect(screen.getAllByText('POST')).toHaveLength(2);
});
