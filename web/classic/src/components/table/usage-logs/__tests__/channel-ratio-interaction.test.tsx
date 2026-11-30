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

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, expect, test, vi } from 'vitest';
import { createInstance } from 'i18next';
import { getLogsColumns } from '../UsageLogsColumnDefs';
import type { UsageLogRow } from '../../../../types/logs';

const i18n = createInstance();
beforeAll(async () => {
  await i18n.init({ lng: 'en', fallbackLng: 'en', resources: {} });
});

function renderChannel({
  isAdminUser = true,
  type = 2,
  ratio = 0.5,
}: { isAdminUser?: boolean; type?: number; ratio?: number | null } = {}) {
  const onRowClick = vi.fn<() => void>();
  const column = getLogsColumns({
    t: i18n.t,
    COLUMN_KEYS: {
      TIME: 'time',
      CHANNEL: 'channel',
      USERNAME: 'username',
      TOKEN: 'token',
      GROUP: 'group',
      TYPE: 'type',
      MODEL: 'model',
      USE_TIME: 'use_time',
      PROMPT: 'prompt',
      COMPLETION: 'completion',
      COST: 'cost',
      RETRY: 'retry',
      IP: 'ip',
      UA: 'ua',
      DETAILS: 'details',
    },
    isAdminUser,
  }).find((column) => column.key === 'channel');
  if (!column?.render) throw new Error('Channel column must render');
  const record: UsageLogRow = {
    id: 1,
    key: 1,
    user_id: 7,
    created_at: 1794701000,
    timestamp2string: '',
    username: 'alice',
    token_name: 'test',
    token_id: 1,
    model_name: 'test',
    quota: 5000,
    prompt_tokens: 10,
    completion_tokens: 1,
    use_time: 1,
    is_stream: false,
    group: 'default',
    ip: '',
    content: '',
    channel: 42,
    channel_name: 'Recorded provider',
    type,
    other: {
      admin_info: {
        channel_ratio: ratio,
        is_multi_key: true,
        multi_key_index: 3,
        channel_affinity: { rule_name: 'Session affinity' },
      },
    },
  };
  render(
    <table>
      <tbody>
        <tr onClick={onRowClick}>
          <td>{column.render('42', record, 0)}</td>
        </tr>
      </tbody>
    </table>,
  );
  return { onRowClick };
}

test('clicking the channel ID opens its recorded ratio without expanding the row or adding a channel-name button', async () => {
  const user = userEvent.setup();
  const { onRowClick } = renderChannel();
  const trigger = screen.getByRole('button', {
    name: 'Channel ratio (recorded): #42',
  });

  expect(trigger).toHaveTextContent(/^42$/);
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(screen.queryByText('Recorded provider')).not.toBeInTheDocument();
  expect(screen.getByText('3')).toBeInTheDocument();

  await user.click(trigger);

  expect(await screen.findByText('0.5×')).toBeVisible();
  expect(screen.getByText('Recorded provider')).toBeVisible();
  expect(onRowClick).not.toHaveBeenCalled();
});

test.each(['{Enter}', ' '])(
  'activating the focused channel ID with %s opens the missing-ratio fallback without expanding the row',
  async (key) => {
    const user = userEvent.setup();
    const { onRowClick } = renderChannel({ ratio: null });
    const trigger = screen.getByRole('button', {
      name: 'Channel ratio (recorded): #42',
    });

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard(key);

    expect(await screen.findByText('Not recorded')).toBeVisible();
    expect(onRowClick).not.toHaveBeenCalled();
  },
);

test.each([{ isAdminUser: false }, { type: 1 }])(
  'does not expose a channel trigger for %j',
  (options) => {
    renderChannel(options);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('42')).not.toBeInTheDocument();
  },
);
