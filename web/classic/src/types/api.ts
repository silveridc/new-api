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

import type {
  AxiosDefaults,
  AxiosHeaderValue,
  AxiosInterceptorManager,
  AxiosRequestConfig,
  AxiosResponse,
  CreateAxiosDefaults,
  HeadersDefaults,
  InternalAxiosRequestConfig,
} from 'axios';

/** Use only after checking an unknown response body at its endpoint boundary. */
export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  message?: unknown;
  message_key?: unknown;
  message_params?: unknown;
  code?: unknown;
  /** Some list endpoints place the total beside data, not inside it. */
  total?: number;
}

export interface PageData<T> {
  items: T[];
  total: number;
}

export interface ServerError {
  message?: string;
  message_key?: string;
  message_params?: Record<string, unknown>;
  code?: string;
}

/** Keep the real Axios response envelope, including status, headers and config. */
export type ApiClientResponse<T = unknown, D = unknown, P = unknown> = Omit<
  AxiosResponse<T, D, object, P>,
  'request'
> & { request?: unknown };

type ReadRequest = <T = unknown, D = unknown, P = unknown>(
  url: string,
  config?: AxiosRequestConfig<D, P>,
) => Promise<ApiClientResponse<T, D, P>>;

type WriteRequest = <T = unknown, D = unknown, P = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig<D, P>,
) => Promise<ApiClientResponse<T, D, P>>;

/**
 * Axios' runtime instance with unknown defaults at the untrusted data boundary.
 * Type arguments are response body T, request body D, and query params P. Unlike
 * Axios, this facade has no arbitrary R override: results stay Axios responses.
 */
export interface ApiClient {
  <T = unknown, D = unknown, P = unknown>(
    config: AxiosRequestConfig<D, P>,
  ): Promise<ApiClientResponse<T, D, P>>;
  <T = unknown, D = unknown, P = unknown>(
    url: string,
    config?: AxiosRequestConfig<D, P>,
  ): Promise<ApiClientResponse<T, D, P>>;
  request<T = unknown, D = unknown, P = unknown>(
    config: AxiosRequestConfig<D, P>,
  ): Promise<ApiClientResponse<T, D, P>>;
  get: ReadRequest;
  delete: ReadRequest;
  head: ReadRequest;
  options: ReadRequest;
  post: WriteRequest;
  put: WriteRequest;
  patch: WriteRequest;
  postForm: WriteRequest;
  putForm: WriteRequest;
  patchForm: WriteRequest;
  query: WriteRequest;
  getUri(config?: AxiosRequestConfig<unknown, unknown>): string;
  create(config?: CreateAxiosDefaults<unknown, unknown>): ApiClient;
  defaults: Omit<AxiosDefaults<unknown, unknown>, 'headers'> & {
    headers: HeadersDefaults & Record<string, AxiosHeaderValue>;
  };
  interceptors: {
    request: AxiosInterceptorManager<
      InternalAxiosRequestConfig<unknown, unknown>
    >;
    response: AxiosInterceptorManager<ApiClientResponse>;
  };
}
