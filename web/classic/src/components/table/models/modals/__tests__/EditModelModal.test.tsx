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

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { API, showError } from '../../../../../helpers';
import i18n from '../../../../../i18n/i18n';
import EditModelModal from '../EditModelModal';

const originalRangeRect = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getBoundingClientRect',
);

beforeAll(() => {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

afterAll(() => {
  if (originalRangeRect) {
    Object.defineProperty(
      Range.prototype,
      'getBoundingClientRect',
      originalRangeRect,
    );
  } else {
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  }
});

afterEach(() => vi.unstubAllGlobals());

import { transport, calls } from '../../../../../services/__tests__/http';
import type {
  EditingModel,
  ModelMetadataDTO,
} from '../../../../../types/models-tokens';
import * as helpers from '../../../../../helpers';

const storedModel: ModelMetadataDTO = {
  id: 42,
  model_name: 'gpt-4o',
  status: 1,
  sync_official: 1,
  name_rule: 0,
  tags: 'chat,text',
  request_policy: {
    user_agent_mode: 'denylist',
    user_agent_keywords: ['Desktop'],
    blocked_protocols: ['messages'],
    pseudo_non_stream: true,
  },
};

const success = (data?: unknown) => ({ data: { success: true, data } });
const keywords = () =>
  screen.getByRole('textbox', { name: 'User-Agent keywords (one per line)' });
const mode = () =>
  screen.getByRole('combobox', { name: 'User-Agent matching mode' });
const pseudoNonStream = () =>
  screen.getByRole('switch', { name: 'Pseudo non-streaming' });
const submit = () => screen.getByRole('button', { name: i18n.t('提交') });
const choose = async (combobox: HTMLElement, label: string) => {
  fireEvent.click(combobox);
  expect(combobox).toHaveAttribute('aria-expanded', 'true');
  const listbox = await screen.findByRole('listbox');
  const option = await within(listbox).findByText(label, { exact: true });
  fireEvent.click(option);
  await waitFor(() => expect(combobox).toHaveTextContent(label));
};

const modal = (model: EditingModel = storedModel, visible = true) => (
  <EditModelModal
    editingModel={model}
    visiable={visible}
    handleClose={vi.fn()}
    refresh={vi.fn()}
  />
);

describe('Classic 模型请求限制', () => {
  beforeEach(async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    await i18n.changeLanguage('en');
    vi.spyOn(helpers, 'showError');
    transport.get.mockImplementation((config) =>
      Promise.resolve(
        success(config.url === '/api/models/42' ? storedModel : []),
      ),
    );
    transport.put.mockResolvedValue(success());
    transport.post.mockResolvedValue(success());
  });

  it('仅修改目录字段时回填限制但不替换已保存的策略', async () => {
    render(modal());
    await waitFor(() => expect(keywords()).toHaveValue('Desktop'));
    expect(pseudoNonStream()).toBeChecked();
    fireEvent.click(pseudoNonStream());
    fireEvent.click(pseudoNonStream());
    expect(
      screen.getByRole('combobox', { name: 'Blocked request protocols' }),
    ).toHaveTextContent('Messages');
    await waitFor(() => expect(submit()).toBeEnabled());
    fireEvent.change(screen.getByRole('textbox', { name: i18n.t('描述') }), {
      target: { value: 'Updated description' },
    });
    fireEvent.click(submit());

    await waitFor(() => expect(API.put).toHaveBeenCalledOnce());
    const [url, payload] = vi.mocked(calls.put).mock.calls[0];
    expect(url).toBe('/api/models/');
    expect(payload).toMatchObject({
      id: 42,
      description: 'Updated description',
      tags: 'chat,text',
      status: 1,
    });
    expect(payload).not.toHaveProperty('request_policy');
  });

  it('仅关闭伪非流时保留原有 UA 和协议限制', async () => {
    render(modal());
    await waitFor(() => expect(submit()).toBeEnabled());
    fireEvent.click(pseudoNonStream());
    expect(pseudoNonStream()).not.toBeChecked();
    fireEvent.click(submit());
    await waitFor(() => expect(API.put).toHaveBeenCalledOnce());
    expect(vi.mocked(calls.put).mock.calls[0][1]).toHaveProperty(
      'request_policy',
      {
        user_agent_mode: 'denylist',
        user_agent_keywords: ['Desktop'],
        blocked_protocols: ['messages'],
      },
    );
  });

  it('清除旧策略时显式提交空对象', async () => {
    render(modal());
    await waitFor(() => expect(submit()).toBeEnabled());
    fireEvent.click(
      screen.getByRole('button', { name: 'Clear model request limits' }),
    );
    expect(pseudoNonStream()).not.toBeChecked();
    expect(keywords()).toBeDisabled();
    fireEvent.click(submit());

    await waitFor(() =>
      expect(API.put).toHaveBeenCalledWith(
        '/api/models/',
        expect.objectContaining({ request_policy: {} }),
      ),
    );
  });

  it('新建时拒绝空白名单，修剪关键词并只阻止所选协议', async () => {
    render(modal({ model_name: 'new-model' }));
    await waitFor(() => expect(submit()).toBeEnabled());
    expect(keywords()).toBeDisabled();
    expect(pseudoNonStream()).not.toBeChecked();
    fireEvent.click(pseudoNonStream());
    await choose(mode(), i18n.t('白名单'));
    fireEvent.change(keywords(), { target: { value: '  \n  ' } });
    fireEvent.click(submit());
    expect(
      await screen.findByText('Enter at least one User-Agent keyword'),
    ).toBeVisible();
    expect(keywords()).toHaveAttribute('aria-invalid', 'true');
    expect(API.post).not.toHaveBeenCalled();

    fireEvent.change(keywords(), {
      target: { value: ' Desktop \n\n Mobile ' },
    });
    await choose(
      screen.getByRole('combobox', { name: 'Blocked request protocols' }),
      'Messages',
    );
    fireEvent.click(submit());

    await waitFor(() => expect(API.post).toHaveBeenCalledOnce());
    const [url, payload] = vi.mocked(calls.post).mock.calls[0];
    expect(url).toBe('/api/models/');
    expect(
      payload && typeof payload === 'object' && 'request_policy' in payload
        ? payload.request_policy
        : undefined,
    ).toEqual({
      user_agent_mode: 'allowlist',
      user_agent_keywords: ['Desktop', 'Mobile'],
      blocked_protocols: ['messages'],
      pseudo_non_stream: true,
    });
    expect(payload).not.toHaveProperty('request_policy_mode');
    expect(payload).not.toHaveProperty('request_policy_keywords');
    expect(payload).not.toHaveProperty('request_policy_blocked_protocols');
    expect(payload).not.toHaveProperty('request_policy_pseudo_non_stream');
  });

  it('切换模型后重置旧策略，并忽略迟到的模型响应', async () => {
    let resolveSlow: ((value: { data: unknown }) => void) | undefined;
    transport.get.mockImplementation((config) => {
      const url = config.url;
      if (url === '/api/models/42')
        return new Promise((resolve) => {
          resolveSlow = resolve;
        });
      if (url === '/api/models/43')
        return Promise.resolve(
          success({ ...storedModel, id: 43, request_policy: null }),
        );
      return Promise.resolve(success([]));
    });
    const { rerender } = render(modal());
    expect(submit()).toBeDisabled();
    rerender(modal({ id: 43 }));
    await waitFor(() => expect(submit()).toBeEnabled());
    await act(async () => {
      await Promise.resolve(resolveSlow?.(success(storedModel)));
    });
    expect(keywords()).toBeDisabled();
    expect(keywords()).toHaveValue('');
    expect(pseudoNonStream()).not.toBeChecked();
    fireEvent.click(submit());
    await waitFor(() => expect(API.put).toHaveBeenCalledOnce());
    expect(vi.mocked(calls.put).mock.calls[0][1]).toHaveProperty('id', 43);
    expect(vi.mocked(calls.put).mock.calls[0][1]).not.toHaveProperty(
      'request_policy',
    );
  });

  it('保存失败后保留编辑内容以便重试', async () => {
    transport.put.mockResolvedValueOnce({
      data: { success: false, message: 'Save failed' },
    });
    render(modal());
    await waitFor(() => expect(submit()).toBeEnabled());
    fireEvent.change(keywords(), { target: { value: 'Replacement' } });
    fireEvent.click(submit());
    await waitFor(() => expect(showError).toHaveBeenCalledWith('Save failed'));
    expect(keywords()).toHaveValue('Replacement');
  });
});
