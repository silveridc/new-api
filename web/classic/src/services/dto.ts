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

/** JSON objects at service boundaries; domain guards must check their own fields. */
export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function optional<T>(
  value: unknown,
  guard: (value: unknown) => value is T,
): value is T | undefined {
  return value === undefined || guard(value);
}

export function isList<T>(
  value: unknown,
  guard: (value: unknown) => value is T,
): value is T[] {
  return Array.isArray(value) && value.every(guard);
}

export function isStringMap(value: unknown): value is Record<string, string> {
  return isObject(value) && Object.values(value).every(isString);
}

/** Preserve JSON message coercion, including legacy object/array error bodies. */
export function serviceText(value: unknown): string {
  if (Array.isArray(value)) {
    const items: unknown[] = value;
    return items
      .map((item) => (item == null ? '' : serviceText(item)))
      .join(',');
  }
  if (value !== null && typeof value === 'object') {
    if (value instanceof Error || value instanceof Date)
      return value.toString();
    return Object.prototype.toString.call(value);
  }
  return String(value);
}

/** Keep the legacy Error(message || fallback) coercion for non-string messages. */
export function serverMessage(value: unknown, fallback: string): string {
  return value ? serviceText(value) : fallback;
}

export function serviceData(
  response: { data: unknown },
  fallback: string,
): unknown {
  const body = response.data;
  if (!isObject(body) || !body.success) {
    throw new Error(
      serverMessage(isObject(body) ? body.message : undefined, fallback),
    );
  }
  return body.data;
}
