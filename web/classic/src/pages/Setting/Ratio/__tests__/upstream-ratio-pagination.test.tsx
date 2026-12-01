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

import { LocaleProvider } from '@douyinfe/semi-ui';
import enUS from '@douyinfe/semi-ui/lib/es/locale/source/en_US';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { AxiosHeaders } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { API } from '../../../../helpers';
import i18n from '../../../../i18n/i18n';
import UpstreamRatioSync from '../UpstreamRatioSync';

const originalAdapter = API.defaults.adapter;
const channel = {
  id: 1,
  name: 'Upstream fixture',
  base_url: 'https://upstream.invalid',
  type: 1,
  status: 1,
};
const differences = Object.fromEntries(
  Array.from({ length: 41 }, (_, index) => [
    `fixture-model-${String(index + 1).padStart(2, '0')}`,
    { model_ratio: { current: 1, upstreams: { [channel.name]: 2 } } },
  ]),
);

const adapter: AxiosAdapter = (config) => {
  let data: unknown;
  if (config.url === '/api/ratio_sync/channels' && config.method === 'get') {
    data = { success: true, data: [channel] };
  } else if (
    config.url === '/api/ratio_sync/fetch' &&
    config.method === 'post'
  ) {
    data = { success: true, data: { differences, test_results: [] } };
  } else {
    throw new Error(`Unexpected ratio sync request: ${config.url}`);
  }
  return Promise.resolve({
    data,
    status: 200,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  });
};

beforeEach(async () => {
  await i18n.changeLanguage('en');
  API.defaults.adapter = adapter;
});

afterEach(() => {
  API.defaults.adapter = originalAdapter;
});

test('fetched upstream differences keep Semi default page sizes and changing to 40 displays forty models', async () => {
  const view = render(
    <LocaleProvider locale={enUS}>
      <UpstreamRatioSync options={{}} />
    </LocaleProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: i18n.t('选择同步渠道') }));
  const dialog = await screen.findByRole('dialog');
  const channelRow = await within(dialog).findByRole('row', {
    name: /Upstream fixture/,
  });
  fireEvent.click(within(channelRow).getByRole('checkbox'));
  fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('确认') }));
  await screen.findByText('fixture-model-01');
  expect(screen.queryByText('fixture-model-11')).not.toBeInTheDocument();

  const results = within(view.container);
  fireEvent.click(results.getByText('Items per page: 10'));
  const listbox = await screen.findByRole('listbox');
  expect(
    within(listbox)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual([
    'Items per page: 10',
    'Items per page: 20',
    'Items per page: 40',
    'Items per page: 100',
  ]);
  fireEvent.click(
    within(listbox).getByRole('option', { name: /Items per page: 40$/ }),
  );

  // Semi commits the selection after the popover's exit animation. JSDOM
  // doesn't run CSS animations; React uses the WebKit event without AnimationEvent.
  const popover = listbox.closest('[role=dialog]');
  if (!popover) throw new Error('Missing page-size popover');
  const end =
    'AnimationEvent' in window ? 'animationend' : 'webkitAnimationEnd';
  fireEvent(popover, new Event(end, { bubbles: true }));
  expect(await results.findByText('Items per page: 40')).toBeInTheDocument();
  expect(await screen.findByText('fixture-model-40')).toBeInTheDocument();
  expect(screen.queryByText('fixture-model-41')).not.toBeInTheDocument();
  fireEvent.click(results.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('fixture-model-41')).toBeInTheDocument();
  expect(screen.queryByText('fixture-model-01')).not.toBeInTheDocument();
});
