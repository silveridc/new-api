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

import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import type {
  ApiClient,
  ApiClientResponse,
  ApiResponse,
} from '../src/types/api';
import type { CheckedAuthBundle, Profile } from '../src/types/auth';
import { applyAuthBundle, getAuthUser } from '../src/helpers/authSession';

export async function apiClientContract(api: ApiClient): Promise<void> {
  const response = await api.get('/untrusted');
  const body: unknown = response.data;
  const request: unknown = response.request;
  const bodyConfig: unknown = response.config.data;
  const params: unknown = response.config.params;
  const axiosEnvelope: AxiosResponse<unknown, unknown, object, unknown> =
    response;
  const status: number = response.status;
  const header: unknown = response.headers['content-type'];
  void [body, request, bodyConfig, params, axiosEnvelope, status, header];

  // @ts-expect-error Network data defaults to unknown, not Axios' default unsafe value.
  const trustedBody: { success: boolean } = response.data;
  // @ts-expect-error Native transport request data is not a verified shape.
  const trustedRequest: { method: string } = response.request;
  // @ts-expect-error Request body defaults to unknown without a declared request type.
  const trustedConfig: { value: number } = response.config.data;
  // @ts-expect-error Query params default to unknown without a declared params type.
  const trustedParams: { limit: number } = response.config.params;
  void [trustedBody, trustedRequest, trustedConfig, trustedParams];

  const declared = await api.post<
    ApiResponse<{ id: number }>,
    { name: string },
    { page: number }
  >(
    '/declared',
    { name: 'fixture' },
    { params: { page: 1 }, singleUseAuthorization: true },
  );
  const declaredId: number = declared.data.data.id;
  const declaredName: string | undefined = declared.config.data?.name;
  const declaredPage: number | undefined = declared.config.params?.page;
  void [declaredId, declaredName, declaredPage];

  // @ts-expect-error A declared payload is not an arbitrary Axios result override.
  const unwrapped: ApiResponse<{ id: number }> = declared;
  // @ts-expect-error The Axios envelope cannot omit status, headers, config or statusText.
  const incompleteEnvelope: ApiClientResponse = { data: {} };
  // @ts-expect-error A string must not enable the boolean one-time proof option.
  await api.get('/proof', { singleUseAuthorization: 'true' });
  // @ts-expect-error A declared request DTO must include its required name field.
  await api.post<unknown, { name: string }>('/payload', {});
  const wrongParams: AxiosRequestConfig<{ name: string }, { page: number }> = {
    // @ts-expect-error Augmentation must preserve Axios' second params generic.
    params: { page: '1' },
  };
  void [unwrapped, incompleteEnvelope, wrongParams];
}

export function authBoundaryContract(
  input: unknown,
  checked: CheckedAuthBundle,
): void {
  const user = applyAuthBundle(input);
  if (user) {
    const checkedId: number = user.id;
    // @ts-expect-error The minimal bundle guard does not validate a required username.
    const username: string = user.username;
    // @ts-expect-error The minimal bundle guard does not validate the role value.
    const role: number = user.role;
    void [checkedId, username, role];
  }
  const profile: Profile | null = getAuthUser(input);
  if (profile) {
    // @ts-expect-error The legacy profile helper accepts records without a checked id.
    const checkedId: number = profile.id;
    void checkedId;
  }
  const sessionId: string = checked.session.sid;
  // @ts-expect-error Optional expiry is not checked by the existing bundle guard.
  const expiresAt: number = checked.access_expires_at;
  const missingId: CheckedAuthBundle = {
    access_token: 'fixture',
    // @ts-expect-error A checked authentication bundle requires an integer-shaped user id.
    user: {},
    session: { sid: 's' },
  };
  void [sessionId, expiresAt, missingId];
}
