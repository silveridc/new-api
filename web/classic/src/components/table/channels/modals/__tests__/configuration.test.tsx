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
  within,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { transport, calls } from '../../../../../services/__tests__/http';
import { isObject } from '../../../../../services/dto';
import { UserContext } from '../../../../../context/User';
import type { Profile } from '../../../../../types/auth';
import type { ChannelDto } from '../../../../../types/channels';
import EditChannelModal from '../EditChannelModal';
import ParamOverrideEditorModal from '../ParamOverrideEditorModal';
import { openChannelQuotaModal } from '../ChannelQuotaModal';

const i18n = createInstance();
beforeAll(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'zh',
    fallbackLng: 'zh',
    resources: { zh: { translation: {} } },
    interpolation: { escapeValue: false },
  });
});

const storedChannel: ChannelDto = {
  id: 12,
  type: 1,
  name: 'typed-channel',
  key: '',
  status: 1,
  models: 'gpt-4o',
  group: 'default',
  used_quota: 0,
  response_time: 0,
  base_url: 'https://provider.example',
  openai_organization: null,
  test_model: null,
  remark: null,
  weight: 0,
  priority: null,
  max_input_tokens: 0,
  auto_ban: 1,
  model_mapping: '',
  param_override: '{"temperature":0,"metadata":{"unset":null,"enabled":false}}',
  status_code_mapping: '',
  setting: JSON.stringify({
    future_setting: { enabled: false },
    pass_through_body_enabled: true,
  }),
  settings: JSON.stringify({
    model_groups: { 'gpt-4o': ['vip'] },
    future_setting: { zero: 0, missing: null },
    quota: { enabled: true, daily_limit: 10, daily_used: 4, total_limit: 0 },
    upstream_ratio: 0,
  }),
};
function success(data: unknown): { data: unknown } {
  return { data: { success: true, data } };
}

function renderChannelEditor(user: Profile | undefined, visible = true) {
  return (
    <I18nextProvider i18n={i18n}>
      <UserContext.Provider value={[{ user }, vi.fn()]}>
        <EditChannelModal
          visible={visible}
          editingChannel={{ id: 12 }}
          refresh={() => {}}
          handleClose={() => {}}
        />
      </UserContext.Provider>
    </I18nextProvider>
  );
}

function renderNewChannelEditor(user: Profile | undefined) {
  return (
    <I18nextProvider i18n={i18n}>
      <UserContext.Provider value={[{ user }, vi.fn()]}>
        <EditChannelModal
          visible
          editingChannel={{}}
          refresh={() => {}}
          handleClose={() => {}}
        />
      </UserContext.Provider>
    </I18nextProvider>
  );
}

function deferredResponse<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

async function submitKeyVerification() {
  await userEvent.click(screen.getByRole('button', { name: '查看密钥' }));
  const passwordInput = await screen.findByPlaceholderText('请输入账号密码');
  await userEvent.type(passwordInput, 'test-password');
  const dialog = passwordInput.closest('[role="dialog"]');
  if (!(dialog instanceof HTMLElement))
    throw new Error('Missing verification dialog');
  await userEvent.click(
    within(dialog).getByRole('button', { name: /^验\s*证$/ }),
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class implements ResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  transport.get.mockImplementation((config) => {
    const url = config.url || '';
    if (url === '/api/channel/12')
      return Promise.resolve(
        success({
          ...storedChannel,
          future_wire_field: { enabled: false, zero: 0, missing: null },
        }),
      );
    if (url === '/api/channel/models')
      return Promise.resolve(success([{ id: 'gpt-4o' }]));
    if (url === '/api/group/')
      return Promise.resolve(success(['default', 'vip']));
    if (url === '/api/verify/methods')
      return Promise.resolve(
        success({ methods: [{ method: 'password', available: true }] }),
      );
    if (url === '/api/channel/12/quota')
      return Promise.resolve(
        success({
          scopes: [
            {
              model: '',
              enabled: true,
              daily: { limit: 10, used: 4, remaining: 6 },
              weekly: { limit: 0, used: 0, remaining: null },
              total: { limit: 0, used: 0, remaining: null },
            },
          ],
        }),
      );
    return Promise.resolve(success([]));
  });
  transport.put.mockResolvedValue(
    success({
      ...storedChannel,
      future_wire_field: { enabled: false, zero: 0, missing: null },
    }),
  );
});

describe('gateway channel upstream model discovery', () => {
  it.each([
    { type: 59, label: 'Sub2API' },
    { type: 60, label: 'New API' },
  ])('$label fetches models from a saved channel', async ({ type }) => {
    const originalGet = transport.get.getMockImplementation();
    if (!originalGet) throw new Error('Missing transport');
    transport.get.mockImplementation((config) => {
      if (config.url === '/api/channel/12') {
        return Promise.resolve(success({ ...storedChannel, type }));
      }
      if (config.url === '/api/channel/fetch_models/12') {
        return Promise.resolve(success(['upstream-model']));
      }
      return originalGet(config);
    });

    render(renderChannelEditor({ id: 1, role: 10 }));
    await screen.findByDisplayValue('typed-channel');
    await userEvent.click(screen.getByRole('button', { name: '获取模型列表' }));

    await waitFor(() =>
      expect(calls.get).toHaveBeenCalledWith('/api/channel/fetch_models/12', {
        skipErrorHandler: true,
      }),
    );
    expect(await screen.findByText('选择模型')).toBeVisible();
    await userEvent.click(await screen.findByText('其他 (1)'));
    expect(
      await screen.findByRole('checkbox', { name: 'upstream-model' }),
    ).toBeVisible();
  });

  it.each([
    { type: 59, label: 'Sub2API' },
    { type: 60, label: 'New API' },
  ])(
    '$label fetches models before the channel is saved',
    async ({ type, label }) => {
      transport.post.mockResolvedValue(success(['upstream-model']));
      const user = userEvent.setup();

      render(renderNewChannelEditor({ id: 1, role: 10 }));
      const channelType = screen.getByRole('combobox', { name: '类型' });
      await user.click(channelType);
      await user.click(
        await screen.findByText(label, { exact: true, selector: 'div' }),
      );
      fireEvent.change(screen.getByLabelText('密钥'), {
        target: { value: 'upstream-key' },
      });
      fireEvent.change(screen.getByLabelText('API地址'), {
        target: { value: 'https://upstream.example' },
      });

      await user.click(screen.getByRole('button', { name: '获取模型列表' }));

      expect(await screen.findByText('选择模型')).toBeVisible();
      await user.click(await screen.findByText('其他 (1)'));
      expect(
        await screen.findByRole('checkbox', { name: 'upstream-model' }),
      ).toBeVisible();
      expect(calls.post).toHaveBeenCalledWith(
        '/api/channel/fetch_models',
        {
          base_url: 'https://upstream.example',
          type,
          key: 'upstream-key',
        },
        { skipErrorHandler: true },
      );
    },
  );
});

describe('channel editor migration contracts', () => {
  it('shows full model names beside group selectors in the same rounded key-value card style as model mapping', async () => {
    const models = ['gpt-6.1-sol:free', 'gpt-6-astra:free', 'gpt-6.1-sol'];
    const originalGet = transport.get.getMockImplementation();
    if (!originalGet) throw new Error('Missing transport');
    transport.get.mockImplementation((config) =>
      config.url === '/api/channel/12'
        ? Promise.resolve(
            success({
              ...storedChannel,
              models: models.join(','),
              settings: JSON.stringify({
                model_groups: {
                  [models[0]]: ['vip'],
                  [models[2]]: ['legacy-team'],
                },
              }),
            }),
          )
        : originalGet(config),
    );
    render(renderChannelEditor({ id: 1, role: 10 }));
    await screen.findByDisplayValue('typed-channel');
    const groups = screen.getByRole('region', { name: '模型分组覆盖' });
    expect(groups.querySelector('.semi-card')).toHaveClass('!rounded-2xl');
    expect(groups).not.toHaveClass('border-dashed');
    for (const model of models) {
      const modelInput = within(groups).getByDisplayValue(model);
      expect(modelInput).toHaveAttribute('readonly');
      const row = modelInput.closest('.semi-row');
      expect(row).toContainElement(
        within(groups).getByRole('combobox', {
          name: `模型 ${model} 的分组覆盖`,
        }),
      );
    }
    expect(within(groups).getByText('legacy-team')).toBeInTheDocument();
    expect(
      within(groups).getByRole('button', { name: '清空 gpt-6-astra:free' }),
    ).toBeDisabled();
  });

  it('clearing a model-group row restores inherited channel groups without deleting the model or other settings', async () => {
    render(renderChannelEditor({ id: 1, role: 10 }));
    await screen.findByDisplayValue('typed-channel');
    const groups = screen.getByRole('region', { name: '模型分组覆盖' });
    await act(async () => {
      await userEvent.click(
        within(groups).getByRole('button', { name: '清空 gpt-4o' }),
      );
    });
    expect(within(groups).getByDisplayValue('gpt-4o')).toBeInTheDocument();
    expect(
      within(groups).getByRole('button', { name: '清空 gpt-4o' }),
    ).toBeDisabled();
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }));
    });
    await waitFor(() => expect(calls.put).toHaveBeenCalledOnce());
    const payload = vi.mocked(calls.put).mock.calls[0]?.[1];
    if (!isObject(payload) || typeof payload.settings !== 'string')
      throw new Error('Missing saved channel settings');
    expect(payload.models).toBe('gpt-4o');
    expect(payload.group).toBe('default');
    const saved: unknown = JSON.parse(payload.settings);
    expect(saved).not.toHaveProperty('model_groups');
    expect(saved).toMatchObject({
      future_setting: { zero: 0, missing: null },
      upstream_ratio: 0,
    });
  });

  it.each([
    { type: 59, label: 'Sub2API' },
    { type: 60, label: 'New API' },
  ])(
    '$label exposes auto-conversion in core settings and preserves it across saves',
    async ({ type }) => {
      let saved = {
        ...storedChannel,
        type,
        param_override: '',
        setting: JSON.stringify({ future_setting: { enabled: false } }),
        settings: '{}',
      };
      const originalGet = transport.get.getMockImplementation();
      if (!originalGet) throw new Error('Missing transport');
      transport.get.mockImplementation((config) =>
        config.url === '/api/channel/12'
          ? Promise.resolve(success(saved))
          : originalGet(config),
      );
      const view = render(renderChannelEditor({ id: 1, role: 10 }));
      await screen.findByDisplayValue('typed-channel');
      const toggle = screen.getByRole('switch', {
        name: 'Responses → Chat Completions / Claude Messages',
      });
      expect(
        screen.getByText(
          /Use \/v1\/responses upstream for Chat Completions.*Claude Messages.*Requires global and channel request body passthrough to be disabled/,
        ),
      ).toBeVisible();
      expect(toggle).not.toBeChecked();
      await userEvent.click(toggle);
      expect(toggle).toBeChecked();
      await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }));
      await waitFor(() => expect(calls.put).toHaveBeenCalledOnce());
      const enabled = vi.mocked(calls.put).mock.calls[0]?.[1];
      if (!isObject(enabled) || typeof enabled.setting !== 'string')
        throw new Error('Missing saved channel setting');
      expect(JSON.parse(enabled.setting)).toMatchObject({
        auto_convert_chat_to_responses: true,
        future_setting: { enabled: false },
      });
      saved = { ...saved, setting: enabled.setting };
      view.unmount();
      render(renderChannelEditor({ id: 1, role: 10 }));
      await screen.findByDisplayValue('typed-channel');
      const reloaded = screen.getByRole('switch', {
        name: 'Responses → Chat Completions / Claude Messages',
      });
      expect(reloaded).toBeChecked();
      await userEvent.click(reloaded);
      await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }));
      await waitFor(() => expect(calls.put).toHaveBeenCalledTimes(2));
      const disabled = vi.mocked(calls.put).mock.calls[1]?.[1];
      if (!isObject(disabled) || typeof disabled.setting !== 'string')
        throw new Error('Missing saved channel setting');
      expect(JSON.parse(disabled.setting)).toMatchObject({
        auto_convert_chat_to_responses: false,
        future_setting: { enabled: false },
      });
    },
  );

  it('legacy override JSON retains explicit zero, false, null and opaque nested fields on save', async () => {
    const onSave = vi.fn<(value: string) => void>();
    const input = {
      temperature: 0,
      stream: false,
      metadata: { unset: null, future: { enabled: false } },
    };
    render(
      <I18nextProvider i18n={i18n}>
        <ParamOverrideEditorModal
          visible
          value={JSON.stringify(input)}
          onCancel={() => {}}
          onSave={onSave}
        />
      </I18nextProvider>,
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      await within(dialog).findByRole('button', { name: i18n.t('保存') }),
    );
    expect(onSave).toHaveBeenCalledOnce();
    const saved: unknown = JSON.parse(onSave.mock.calls[0][0]);
    expect(saved).toEqual(input);
  });

  it('visual override rules preserve zero values, condition logic and header passthrough', async () => {
    const onSave = vi.fn<(value: string) => void>();
    const input = {
      operations: [
        {
          mode: 'set',
          path: 'temperature',
          value: 0,
          conditions: [
            {
              path: 'model',
              mode: 'prefix',
              value: 'gpt-',
              invert: true,
              pass_missing_key: true,
            },
          ],
          logic: 'AND',
        },
        { mode: 'pass_headers', value: ['X-Request-Id'], keep_origin: true },
      ],
    };
    render(
      <I18nextProvider i18n={i18n}>
        <ParamOverrideEditorModal
          visible
          value={JSON.stringify(input)}
          onCancel={() => {}}
          onSave={onSave}
        />
      </I18nextProvider>,
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      await within(dialog).findByRole('button', { name: i18n.t('保存') }),
    );
    expect(onSave).toHaveBeenCalledOnce();
    const saved: unknown = JSON.parse(onSave.mock.calls[0][0]);
    expect(saved).toEqual(input);
  });

  it('loading and saving a channel keeps opaque settings, model-group overrides and request override fields', async () => {
    const onClose = vi.fn();
    render(
      <I18nextProvider i18n={i18n}>
        <UserContext.Provider value={[{ user: { id: 1, role: 10 } }, vi.fn()]}>
          <EditChannelModal
            visible
            editingChannel={{ id: 12 }}
            refresh={() => {}}
            handleClose={onClose}
          />
        </UserContext.Provider>
      </I18nextProvider>,
    );
    await screen.findByDisplayValue('typed-channel');
    await userEvent.click(
      await screen.findByRole('button', { name: /提\s*交/ }),
    );
    await waitFor(() => expect(calls.put).toHaveBeenCalled());
    const request = vi
      .mocked(calls.put)
      .mock.calls.find(([url]) => url === '/api/channel/');
    expect(request).toBeDefined();
    const payload: unknown = request?.[1];
    expect(isObject(payload)).toBe(true);
    if (!isObject(payload)) throw new Error('Missing channel request');
    expect(payload.models).toBe('gpt-4o');
    expect(payload.group).toBe('default');
    expect(payload.param_override).toBe(storedChannel.param_override);
    expect(payload.key).toBeUndefined();
    expect(payload.openai_organization).toBeNull();
    expect(payload.test_model).toBeNull();
    expect(payload.remark).toBeNull();
    expect(payload.priority).toBeNull();
    expect(payload.weight).toBe(0);
    expect(payload).not.toHaveProperty('tag');
    expect(payload).not.toHaveProperty('future_wire_field');
    expect(payload).not.toHaveProperty('status');
    expect(typeof payload.setting).toBe('string');
    expect(typeof payload.settings).toBe('string');
    const setting: unknown = JSON.parse(String(payload.setting));
    const settings: unknown = JSON.parse(String(payload.settings));
    expect(setting).toMatchObject({
      future_setting: { enabled: false },
      pass_through_body_enabled: true,
    });
    expect(settings).toMatchObject({
      model_groups: { 'gpt-4o': ['vip'] },
      future_setting: { zero: 0, missing: null },
      quota: { enabled: true, daily_limit: 10, total_limit: 0 },
      upstream_ratio: 0,
    });
    expect(
      screen.queryByRole('button', { name: '查看密钥' }),
    ).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('a super-admin can verify to reveal a key without logging credentials', async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <UserContext.Provider value={[{ user: { id: 1, role: 100 } }, vi.fn()]}>
          <EditChannelModal
            visible
            editingChannel={{ id: 12 }}
            refresh={() => {}}
            handleClose={() => {}}
          />
        </UserContext.Provider>
      </I18nextProvider>,
    );
    await screen.findByDisplayValue('typed-channel');
    const keyCanary = 'sk-channel-key-log-canary';
    const log = vi.spyOn(console, 'log');
    transport.post.mockImplementation((config) => {
      if (config.url === '/api/verify')
        return Promise.resolve(
          success({
            proof_token: 'proof-canary',
            method: 'password',
            scope: 'channel.key.read',
            expires_at: 9999999999,
          }),
        );
      if (config.url === '/api/channel/12/key')
        return Promise.resolve(success({ key: keyCanary }));
      throw new Error('Unexpected credential request');
    });
    await userEvent.click(screen.getByRole('button', { name: '查看密钥' }));
    const passwordInput = await screen.findByPlaceholderText('请输入账号密码');
    await userEvent.type(passwordInput, 'test-password');
    const passwordDialog = passwordInput.closest('[role="dialog"]');
    if (!(passwordDialog instanceof HTMLElement))
      throw new Error('Missing password dialog');
    await userEvent.click(
      within(passwordDialog).getByRole('button', { name: /^验\s*证$/ }),
    );
    await screen.findByText(keyCanary);
    expect(log.mock.calls).not.toEqual(
      expect.arrayContaining([
        expect.anything(),
        expect.objectContaining({ data: { key: keyCanary } }),
      ]),
    );
    expect(
      log.mock.calls
        .flat()
        .some((value) => JSON.stringify(value)?.includes(keyCanary)),
    ).toBe(false);
    expect(
      log.mock.calls
        .flat()
        .some((value) => JSON.stringify(value)?.includes('proof-canary')),
    ).toBe(false);
    log.mockRestore();
  });

  it.each([
    { label: 'unknown user', user: undefined },
    { label: 'regular user', user: { id: 1, role: 1 } },
    { label: 'administrator', user: { id: 1, role: 10 } },
    { label: 'untrusted string role', user: { id: 1, role: '100' } },
  ])('does not offer credential disclosure to $label', async ({ user }) => {
    render(renderChannelEditor(user));
    await screen.findByDisplayValue('typed-channel');
    expect(
      screen.queryByRole('button', { name: '查看密钥' }),
    ).not.toBeInTheDocument();
    expect(transport.post.mock.calls).toEqual([]);
  });

  it.each([
    { type: 57, role: 10, label: 'Codex admin' },
    { type: 57, role: 100, label: 'Codex super-admin' },
    { type: 41, role: 10, label: 'Vertex admin' },
    { type: 41, role: 100, label: 'Vertex super-admin' },
  ])('applies the same disclosure rule to $label', async ({ type, role }) => {
    const originalGet = transport.get.getMockImplementation();
    if (!originalGet) throw new Error('Missing transport');
    transport.get.mockImplementation((config) =>
      config.url === '/api/channel/12'
        ? Promise.resolve(success({ ...storedChannel, type }))
        : originalGet(config),
    );
    render(renderChannelEditor({ id: 1, role }));
    await screen.findByDisplayValue('typed-channel');
    if (type === 41) {
      await userEvent.click(screen.getByRole('button', { name: '手动输入' }));
    }
    expect(screen.queryByRole('button', { name: '查看密钥' }) !== null).toBe(
      role === 100,
    );
    if (type === 57) {
      expect(
        screen.getByRole('button', { name: '刷新凭证' }),
      ).toBeInTheDocument();
    }
    expect(transport.post.mock.calls).toEqual([]);
  });

  it('clears a disclosed key and verification state when super-admin privileges are removed', async () => {
    const key = 'revoked-channel-secret';
    transport.post.mockImplementation((config) => {
      if (config.url === '/api/verify')
        return Promise.resolve(
          success({
            proof_token: 'proof-canary',
            method: 'password',
            scope: 'channel.key.read',
            expires_at: 9999999999,
          }),
        );
      if (config.url === '/api/channel/12/key')
        return Promise.resolve(success({ key }));
      throw new Error('Unexpected credential request');
    });
    const view = render(renderChannelEditor({ id: 1, role: 100 }));
    await screen.findByDisplayValue('typed-channel');
    await submitKeyVerification();
    await screen.findByText(key);
    view.rerender(renderChannelEditor({ id: 1, role: 10 }));
    expect(screen.queryByText(key)).not.toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText('请输入账号密码'),
    ).not.toBeInTheDocument();
    view.rerender(renderChannelEditor({ id: 1, role: 100 }));
    expect(screen.queryByText(key)).not.toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText('请输入账号密码'),
    ).not.toBeInTheDocument();
  });

  it.each(['verify', 'key'] as const)(
    'discards a late %s response after privilege revocation',
    async (pending) => {
      const key = 'late-channel-secret';
      const reply = deferredResponse<{ data: unknown }>();
      const proof = success({
        proof_token: 'proof-canary',
        method: 'password',
        scope: 'channel.key.read',
        expires_at: 9999999999,
      });
      transport.post.mockImplementation((config) => {
        if (config.url === '/api/verify')
          return pending === 'verify' ? reply.promise : Promise.resolve(proof);
        if (config.url === '/api/channel/12/key') return reply.promise;
        throw new Error('Unexpected credential request');
      });
      const view = render(renderChannelEditor({ id: 1, role: 100 }));
      await screen.findByDisplayValue('typed-channel');
      await submitKeyVerification();
      const pendingUrl =
        pending === 'verify' ? '/api/verify' : '/api/channel/12/key';
      await waitFor(() =>
        expect(
          transport.post.mock.calls.some(
            ([config]) => config.url === pendingUrl,
          ),
        ).toBe(true),
      );
      view.rerender(renderChannelEditor({ id: 1, role: 10 }));
      expect(
        screen.queryByPlaceholderText('请输入账号密码'),
      ).not.toBeInTheDocument();
      await act(async () => {
        reply.resolve(pending === 'verify' ? proof : success({ key }));
        await reply.promise;
      });
      if (pending === 'verify') {
        expect(
          transport.post.mock.calls.some(
            ([config]) => config.url === '/api/channel/12/key',
          ),
        ).toBe(false);
      }
      view.rerender(renderChannelEditor({ id: 1, role: 100 }));
      expect(screen.queryByText(key)).not.toBeInTheDocument();
      expect(
        screen.queryByPlaceholderText('请输入账号密码'),
      ).not.toBeInTheDocument();
    },
  );

  it('quota data with null unlimited dimensions still shows the finite remaining amount', async () => {
    act(() => {
      openChannelQuotaModal({
        t: i18n.t.bind(i18n),
        record: { id: 12, name: 'typed-channel' },
      });
    });
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(/\$6\.0000/);
    expect(within(dialog).getAllByText('不限')).toHaveLength(2);
    expect(
      within(dialog).queryByText('获取剩余额度失败'),
    ).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByText('关闭'));
  });
});
