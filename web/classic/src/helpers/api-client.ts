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

import axios, { AxiosHeaders } from 'axios';
import type { AxiosRequestConfig } from 'axios';
import type { ApiClient, ApiClientResponse } from '../types/api';
import { showError } from './utils';
import {
  clearAuth,
  applyAuthRotation,
  getCommonAuthHeaders,
  getFreshAuthHeaders,
  refreshAuthentication,
  storeUserProfile,
} from './authSession';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function createAPI(): ApiClient {
  const instance: ApiClient = axios.create({
    baseURL: import.meta.env.VITE_REACT_APP_SERVER_URL || '',
    withCredentials: true,
    headers: { 'Cache-Control': 'no-store' },
  });

  patchAPIInstance(instance);

  instance.interceptors.request.use(async (config) => {
    if (config.singleUseAuthorization || config.headers['X-Security-Proof']) {
      // 单次授权请求先刷新访问令牌再消费 proof，且 401 后绝不重放。
      config.skipAuthRefresh = true;
      try {
        const authHeaders = await getFreshAuthHeaders();
        config.headers = AxiosHeaders.from({
          ...config.headers,
          ...authHeaders,
        });
      } catch (error) {
        throw axios.AxiosError.from<unknown, unknown, unknown>(
          error,
          undefined,
          config,
        );
      }
      return config;
    }
    const authHeaders = getCommonAuthHeaders();
    config.headers = AxiosHeaders.from({ ...config.headers, ...authHeaders });
    return config;
  });

  instance.interceptors.response.use(
    (response) => {
      const body = response.data;
      if (
        response.config.acceptAuthRotation &&
        isRecord(body) &&
        body.success
      ) {
        const user = applyAuthRotation(body.data);
        if (user) storeUserProfile(user);
      }
      return response;
    },
    async (error: unknown) => {
      // Adapters can throw a plain error with Axios-style fields. Inspect those
      // fields without claiming an untrusted value is a complete AxiosError.
      const failure = isRecord(error) ? error : undefined;
      const config: AxiosRequestConfig<unknown, unknown> | undefined = isRecord(
        failure?.config,
      )
        ? failure.config
        : undefined;
      const response = isRecord(failure?.response)
        ? failure.response
        : undefined;
      if (
        response?.status === 401 &&
        config &&
        !config.authRetry &&
        !config.skipAuthRefresh &&
        !config.url?.includes('/api/user/auth/refresh')
      ) {
        config.authRetry = true;
        try {
          await refreshAuthentication();
          config.headers = { ...config.headers, ...getCommonAuthHeaders() };
          return instance.request(config);
        } catch {
          clearAuth();
        }
      }
      if (!config?.skipErrorHandler) showError(error);
      throw error;
    },
  );
  return instance;
}

export let API = createAPI();

function patchAPIInstance(instance: ApiClient): void {
  const originalGet = instance.get.bind(instance);
  const inFlightGetRequests = new Map<string, Promise<unknown>>();

  const genKey = (url: string, config: { params?: unknown } = {}): string => {
    const params = config.params ? JSON.stringify(config.params) : '{}';
    return `${url}?${params}`;
  };

  instance.get = <T = unknown, D = unknown, P = unknown>(
    url: string,
    config: AxiosRequestConfig<D, P> = {},
  ): Promise<ApiClientResponse<T, D, P>> => {
    if (config.disableDuplicate) {
      return originalGet<T, D, P>(url, config);
    }

    const key = genKey(url, config);
    const existing = inFlightGetRequests.get(key);
    if (existing) {
      // The cache keys retain the legacy URL/params contract. All callers of
      // the same GET observe the same response; generics do not validate data.
      return existing as Promise<ApiClientResponse<T, D, P>>;
    }

    const reqPromise = originalGet<T, D, P>(url, config).finally(() => {
      inFlightGetRequests.delete(key);
    });

    inFlightGetRequests.set(key, reqPromise);
    return reqPromise;
  };
}

// Preserve the initial double patch; updateAPI historically patches only once.
patchAPIInstance(API);

export function updateAPI(): void {
  API = createAPI();
}
