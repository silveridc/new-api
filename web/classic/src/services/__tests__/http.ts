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
*/

import { afterEach, beforeEach, vi } from 'vitest';
import type { InternalAxiosRequestConfig } from 'axios';
import { AxiosHeaders } from 'axios';
import { API } from '../../helpers/api-client';
import { applyAuthBundle, clearAuth } from '../../helpers/authSession';

export const calls = vi.mocked(API);

type NetworkRequest = (
  config: InternalAxiosRequestConfig<unknown, unknown>,
) => Promise<{ data: unknown }>;

/** Mock the network adapter, not the API client or its auth/request interceptors. */
export const transport = {
  get: vi.fn<NetworkRequest>(),
  post: vi.fn<NetworkRequest>(),
  put: vi.fn<NetworkRequest>(),
  patch: vi.fn<NetworkRequest>(),
  delete: vi.fn<NetworkRequest>(),
};

const originalAdapter = API.defaults.adapter;
beforeEach(() => {
  localStorage.clear();
  clearAuth();
  applyAuthBundle({
    access_token: 'test-access',
    user: { id: 1 },
    session: { sid: 'test-session' },
  });
  for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const)
    vi.spyOn(API, method);
  for (const request of Object.values(transport)) request.mockReset();
  API.defaults.adapter = async (config) => {
    const request = Object.entries(transport).find(
      ([verb]) => verb === config.method,
    )?.[1];
    if (!request) throw new Error(`Unexpected HTTP method: ${config.method}`);
    const result = await request(config);
    return {
      data: result.data,
      status: 200,
      statusText: 'OK',
      headers: new AxiosHeaders(),
      config,
    };
  };
});
afterEach(() => {
  API.defaults.adapter = originalAdapter;
  clearAuth();
  localStorage.clear();
});
