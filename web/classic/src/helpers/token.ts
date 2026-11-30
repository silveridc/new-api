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

import { API } from './api';

/** Returns the real key without the sk- prefix. */
export async function fetchTokenKey(tokenId: number | string): Promise<string> {
  const response = await API.post(`/api/token/${tokenId}/key`);
  const body = response.data;
  const data =
    body && typeof body === 'object' && 'data' in body ? body.data : undefined;
  if (
    !body ||
    typeof body !== 'object' ||
    !('success' in body) ||
    !body.success ||
    !data ||
    typeof data !== 'object' ||
    !('key' in data) ||
    typeof data.key !== 'string' ||
    !data.key
  ) {
    const message =
      body &&
      typeof body === 'object' &&
      'message' in body &&
      typeof body.message === 'string'
        ? body.message
        : '';
    throw new Error(message || 'Failed to fetch token key');
  }
  return data.key;
}

function isTokenKeyMap(value: unknown): value is Record<number, string> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every((key: unknown) => typeof key === 'string')
  );
}
/** Returns a map from token id to the real key without the sk- prefix. */
export async function fetchTokenKeysBatch(
  tokenIds: number[],
): Promise<Record<number, string>> {
  const response = await API.post('/api/token/batch/keys', { ids: tokenIds });
  const body = response.data;
  const data =
    body && typeof body === 'object' && 'data' in body ? body.data : undefined;
  const keys =
    data && typeof data === 'object' && 'keys' in data ? data.keys : undefined;
  if (
    !body ||
    typeof body !== 'object' ||
    !('success' in body) ||
    !body.success ||
    !isTokenKeyMap(keys)
  ) {
    const message =
      body &&
      typeof body === 'object' &&
      'message' in body &&
      typeof body.message === 'string'
        ? body.message
        : '';
    throw new Error(message || 'Failed to fetch token keys');
  }
  return keys;
}

interface TokenKeyListItem {
  id: string | number;
  status: number;
}
function isTokenKeyListItem(value: unknown): value is TokenKeyListItem {
  return (
    value !== null &&
    typeof value === 'object' &&
    'id' in value &&
    (typeof value.id === 'number' || typeof value.id === 'string') &&
    'status' in value &&
    typeof value.status === 'number'
  );
}
export async function fetchTokenKeys(): Promise<string[]> {
  try {
    const response = await API.get('/api/token/?p=1&size=10');
    const body = response.data;
    if (
      !body ||
      typeof body !== 'object' ||
      !('success' in body) ||
      !body.success ||
      !('data' in body)
    )
      throw new Error('Failed to fetch token keys');
    const data = body.data;
    const items: unknown = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && 'items' in data
        ? data.items || []
        : [];
    if (!Array.isArray(items) || !items.every(isTokenKeyListItem))
      throw new Error('Failed to fetch token keys');
    const activeTokens = items.filter(
      (token: TokenKeyListItem) => token.status === 1,
    );
    const keyResults = await Promise.allSettled(
      activeTokens.map((token) => fetchTokenKey(token.id)),
    );
    return keyResults
      .filter(
        (result): result is PromiseFulfilledResult<string> =>
          result.status === 'fulfilled' && Boolean(result.value),
      )
      .map((result) => result.value);
  } catch (error) {
    console.error('Error fetching token keys:', error);
    return [];
  }
}

export function getServerAddress(): string {
  const rawStatus = localStorage.getItem('status');
  let serverAddress = '';
  if (rawStatus) {
    try {
      const status: unknown = JSON.parse(rawStatus);
      if (
        status &&
        typeof status === 'object' &&
        'server_address' in status &&
        typeof status.server_address === 'string'
      )
        serverAddress = status.server_address || '';
    } catch (error) {
      console.error('Failed to parse status from localStorage:', error);
    }
  }
  if (!serverAddress) serverAddress = window.location.origin;
  return serverAddress;
}

export const CHANNEL_CONN_CLIPBOARD_TYPE = 'newapi_channel_conn';
export function encodeChannelConnectionString(
  key: string,
  url: string,
): string {
  return JSON.stringify({ _type: CHANNEL_CONN_CLIPBOARD_TYPE, key, url });
}
export function parseChannelConnectionString(
  text: unknown,
): { key: string; url: string } | null {
  if (!text || typeof text !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(text.trim());
    if (
      parsed &&
      typeof parsed === 'object' &&
      '_type' in parsed &&
      parsed._type === CHANNEL_CONN_CLIPBOARD_TYPE &&
      'key' in parsed &&
      typeof parsed.key === 'string' &&
      'url' in parsed &&
      typeof parsed.url === 'string'
    ) {
      return { key: parsed.key, url: parsed.url };
    }
  } catch {
    /* Not a JSON connection string. */
  }
  return null;
}
