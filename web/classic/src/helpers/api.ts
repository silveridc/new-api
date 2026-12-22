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

import { showError, formatMessageForAPI, isValidMessage } from './utils';
import { API } from './api-client';
export { API, updateAPI } from './api-client';
import { MESSAGE_ROLES } from '../constants/playground.constants';
import { clearAuth } from './authSession';
import type {
  ApiMessage,
  ApiPayload,
  ApiErrorInfo,
  PlaygroundInputs,
  ParameterEnabled,
  ModelOption,
  GroupInfo,
  GroupOption,
} from '../types/playground-message';
import type { OAuthProviderConfiguration } from './oauthUrls';
import type { VerificationOperation } from '../services/secureVerification';

export interface OAuthStateOptions {
  shouldLogout?: boolean;
  intent?: 'login' | 'bind' | 'verify';
  provider?: string;
  scope?: string;
  context?: VerificationOperation['context'];
  proof?: string;
}

function redirectToOAuthUrl(
  url: string | URL,
  options: { openInNewTab?: boolean } = {},
): void {
  const { openInNewTab = false } = options;
  const targetUrl = typeof url === 'string' ? url : url.toString();
  if (openInNewTab) {
    window.open(targetUrl, '_blank');
    return;
  }
  window.location.assign(targetUrl);
}

// 构建API请求负载
export const buildApiPayload = (
  messages: ApiMessage[],
  systemPrompt: string | null | undefined,
  inputs: PlaygroundInputs,
  parameterEnabled: ParameterEnabled,
): ApiPayload => {
  const processedMessages = messages
    .filter(isValidMessage)
    .map(formatMessageForAPI)
    .filter((message): message is ApiMessage => message !== null);

  if (systemPrompt && systemPrompt.trim()) {
    processedMessages.unshift({
      role: MESSAGE_ROLES.SYSTEM,
      content: systemPrompt.trim(),
    });
  }
  const payload: ApiPayload = {
    model: inputs.model,
    group: inputs.group,
    messages: processedMessages,
    stream: inputs.stream,
  };
  const parameterMappings = [
    'temperature',
    'top_p',
    'max_tokens',
    'frequency_penalty',
    'presence_penalty',
    'seed',
  ] as const;
  parameterMappings.forEach((param) => {
    const enabled = parameterEnabled[param];
    const value = inputs[param];
    const hasValue = value !== undefined && value !== null;
    if (!enabled) return;
    if (param === 'max_tokens') {
      if (typeof value === 'number') payload[param] = value;
      return;
    }
    if (param === 'seed') {
      if (hasValue && (typeof value === 'number' || typeof value === 'string'))
        payload.seed = value;
      return;
    }
    if (hasValue && typeof value === 'number') payload[param] = value;
  });
  return payload;
};

export const handleApiError = (
  error: unknown,
  response: Pick<Response, 'status' | 'statusText'> | null = null,
): ApiErrorInfo => {
  const message =
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
      ? error.message
      : '';
  const stack =
    error &&
    typeof error === 'object' &&
    'stack' in error &&
    typeof error.stack === 'string'
      ? error.stack
      : undefined;
  const errorInfo: ApiErrorInfo = {
    error: message || '未知错误',
    timestamp: new Date().toISOString(),
    stack,
  };
  if (response) {
    errorInfo.status = response.status;
    errorInfo.statusText = response.statusText;
  }
  if (message.includes('HTTP error'))
    errorInfo.details = '服务器返回了错误状态码';
  else if (message.includes('Failed to fetch'))
    errorInfo.details = '网络连接失败或服务器无响应';
  return errorInfo;
};

export const processModelsData = (
  data: string[],
  currentModel?: string,
): {
  modelOptions: ModelOption[];
  selectedModel: string | undefined;
} => {
  const modelOptions = data.map((model) => ({ label: model, value: model }));
  const hasCurrentModel = modelOptions.some(
    (option) => option.value === currentModel,
  );
  const selectedModel =
    hasCurrentModel && modelOptions.length > 0
      ? currentModel
      : modelOptions[0]?.value;
  return { modelOptions, selectedModel };
};

export const processGroupsData = (
  data: Record<string, GroupInfo>,
  userGroup?: string,
): GroupOption[] => {
  let groupOptions: GroupOption[] = Object.entries(data).map(
    ([group, info]) => ({
      label:
        info.desc.length > 20 ? info.desc.substring(0, 20) + '...' : info.desc,
      value: group,
      ratio: info.ratio,
      fullLabel: info.desc,
    }),
  );
  if (groupOptions.length === 0) {
    groupOptions = [{ label: '用户分组', value: '', ratio: 1 }];
  } else if (userGroup) {
    const userGroupIndex = groupOptions.findIndex((g) => g.value === userGroup);
    if (userGroupIndex > -1) {
      const userGroupOption = groupOptions.splice(userGroupIndex, 1)[0];
      groupOptions.unshift(userGroupOption);
    }
  }
  return groupOptions;
};

export interface OAuthFlow {
  flow_token: string;
  authorization_url?: string;
}

export async function getOAuthFlow(
  options: OAuthStateOptions = {},
): Promise<OAuthFlow | null> {
  const {
    intent = options.shouldLogout ? 'login' : 'bind',
    provider = '',
    scope,
    context,
    proof,
  } = options;
  const aff = intent === 'login' ? localStorage.getItem('aff') || '' : '';
  const requestConfig = proof
    ? {
        headers: { 'X-Security-Proof': proof },
        singleUseAuthorization: true,
      }
    : undefined;
  const response = await API.post(
    '/api/oauth/state',
    {
      provider,
      intent,
      aff: aff || undefined,
      scope,
      context,
    },
    requestConfig,
  );
  const body = response.data;
  if (!body || typeof body !== 'object') return null;
  if ('success' in body && body.success) {
    const data = 'data' in body ? body.data : undefined;
    if (
      data &&
      typeof data === 'object' &&
      'flow_token' in data &&
      typeof data.flow_token === 'string'
    ) {
      if (provider === 'telegram') {
        if (
          !('authorization_url' in data) ||
          typeof data.authorization_url !== 'string'
        )
          throw new Error('Telegram authorization failed. Please try again.');
        const url = new URL(data.authorization_url);
        if (
          url.origin !== 'https://oauth.telegram.org' ||
          url.pathname !== '/auth' ||
          url.username ||
          url.password ||
          url.searchParams.get('state') !== data.flow_token ||
          url.searchParams.get('response_type') !== 'code' ||
          url.searchParams.get('code_challenge_method') !== 'S256' ||
          !url.searchParams.get('code_challenge')
        )
          throw new Error('Telegram authorization failed. Please try again.');
        return {
          flow_token: data.flow_token,
          authorization_url: url.toString(),
        };
      }
      return { flow_token: data.flow_token };
    }
    return typeof data === 'string' ? { flow_token: data } : null;
  }
  showError('message' in body ? body.message : undefined);
  return null;
}

export async function getOAuthState(
  options: OAuthStateOptions = {},
): Promise<string> {
  return (await getOAuthFlow(options))?.flow_token || '';
}

async function prepareOAuthFlow(
  provider: string,
  options: OAuthStateOptions = {},
): Promise<OAuthFlow | null> {
  const { shouldLogout = false, intent = 'login' } = options;
  if (shouldLogout) {
    try {
      await API.post('/api/user/auth/logout', undefined, {
        skipAuthRefresh: true,
        skipErrorHandler: true,
      });
    } catch {
      // A stale session does not prevent a new login flow.
    }
    clearAuth();
  }
  return getOAuthFlow({ ...options, provider, intent });
}

async function prepareOAuthState(
  provider: string,
  options: OAuthStateOptions = {},
): Promise<string> {
  return (await prepareOAuthFlow(provider, options))?.flow_token || '';
}

export async function onTelegramOAuthClicked(
  options: OAuthStateOptions = {},
): Promise<void> {
  const flow = await prepareOAuthFlow('telegram', options);
  if (flow?.authorization_url) redirectToOAuthUrl(flow.authorization_url);
}

export async function onDiscordOAuthClicked(
  client_id: string,
  options: OAuthStateOptions = {},
): Promise<void> {
  const state = await prepareOAuthState('discord', options);
  if (!state) return;
  const redirect_uri = `${window.location.origin}/oauth/discord`;
  const response_type = 'code';
  const scope = 'identify+openid';
  redirectToOAuthUrl(
    `https://discord.com/oauth2/authorize?client_id=${client_id}&redirect_uri=${redirect_uri}&response_type=${response_type}&scope=${scope}&state=${state}`,
  );
}

export async function onOIDCClicked(
  auth_url: string,
  client_id: string,
  openInNewTab = false,
  options: OAuthStateOptions = {},
): Promise<void> {
  const state = await prepareOAuthState('oidc', options);
  if (!state) return;
  const url = new URL(auth_url);
  url.searchParams.set('client_id', client_id);
  url.searchParams.set('redirect_uri', `${window.location.origin}/oauth/oidc`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid profile email');
  url.searchParams.set('state', state);
  redirectToOAuthUrl(url, { openInNewTab });
}

export async function onGitHubOAuthClicked(
  github_client_id: string,
  options: OAuthStateOptions = {},
): Promise<void> {
  const state = await prepareOAuthState('github', options);
  if (!state) return;
  redirectToOAuthUrl(
    `https://github.com/login/oauth/authorize?client_id=${github_client_id}&state=${state}&scope=user:email`,
  );
}

export async function onLinuxDOOAuthClicked(
  linuxdo_client_id: string,
  options: OAuthStateOptions = { shouldLogout: false },
): Promise<void> {
  const state = await prepareOAuthState('linuxdo', options);
  if (!state) return;
  redirectToOAuthUrl(
    `https://connect.linux.do/oauth2/authorize?response_type=code&client_id=${linuxdo_client_id}&state=${state}`,
  );
}

/** Initiate custom OAuth login using the configured provider, not a callback URL supplied by a caller. */
export async function onCustomOAuthClicked(
  provider: OAuthProviderConfiguration,
  options: OAuthStateOptions = {},
): Promise<void> {
  const state = await prepareOAuthState(provider.slug, options);
  if (!state) return;
  try {
    const redirect_uri = `${window.location.origin}/oauth/${provider.slug}`;
    let authUrl;
    if (
      provider.authorization_endpoint.startsWith('http://') ||
      provider.authorization_endpoint.startsWith('https://')
    ) {
      authUrl = new URL(provider.authorization_endpoint);
    } else {
      console.error(
        'Custom OAuth authorization_endpoint must be a full URL:',
        provider.authorization_endpoint,
      );
      showError(
        'OAuth 配置错误：授权端点必须是完整的 URL（以 http:// 或 https:// 开头）',
      );
      return;
    }
    authUrl.searchParams.set('client_id', provider.client_id);
    authUrl.searchParams.set('redirect_uri', redirect_uri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set(
      'scope',
      provider.scopes || 'openid profile email',
    );
    authUrl.searchParams.set('state', state);
    redirectToOAuthUrl(authUrl);
  } catch (error) {
    console.error('Failed to initiate custom OAuth:', error);
    const message = error instanceof Error ? error.message : '';
    showError('OAuth 登录失败：' + (message || '未知错误'));
  }
}

type ChannelModels = Record<string, string[] | null>;
function isChannelModels(value: unknown): value is ChannelModels {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (models: unknown) =>
        models === null ||
        (Array.isArray(models) &&
          models.every((model: unknown) => typeof model === 'string')),
    )
  );
}
let channelModels: ChannelModels | undefined;
export async function loadChannelModels(): Promise<void> {
  const res = await API.get('/api/models');
  const body = res.data;
  if (
    !body ||
    typeof body !== 'object' ||
    !('success' in body) ||
    !body.success ||
    !('data' in body) ||
    !isChannelModels(body.data)
  )
    return;
  channelModels = body.data;
  localStorage.setItem('channel_models', JSON.stringify(body.data));
}

export function getChannelModels(type: string | number): string[] | null {
  if (channelModels !== undefined && type in channelModels) {
    if (!channelModels[type]) return [];
    return channelModels[type];
  }
  const models = localStorage.getItem('channel_models');
  if (!models) return [];
  const parsed: unknown = JSON.parse(models);
  if (!isChannelModels(parsed)) return [];
  channelModels = parsed;
  if (type in channelModels) return channelModels[type];
  return [];
}
