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

import { UPDATE_CHECK_ERROR_CODES } from '../services/systemUpdate';
import type {
  SystemRelease,
  SystemUpdateErrorCode,
} from '../services/systemUpdate';

export interface SystemUpdateSnapshot {
  release: SystemRelease | null;
  lastCheckedAt: number;
  lastAttemptAt: number;
  error: SystemUpdateErrorCode | null;
}
type StoreListener = () => void;

// The snapshot is shared; ignored versions belong to each user and sync across tabs.
export const SNAPSHOT_STORAGE_KEY = 'system-update:v1';
export const PREFERENCES_STORAGE_KEY = 'system-update-preferences:v1';
const ERROR_CODES = new Set<string>(UPDATE_CHECK_ERROR_CODES);
const USER_ID_PATTERN = /^[1-9]\d*$/;

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Storage is optional. */
  }
}
function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Storage is optional. */
  }
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function normalizeRelease(value: unknown): SystemRelease | null {
  if (!isPlainObject(value)) return null;
  if (typeof value.tag_name !== 'string' || !value.tag_name.trim()) return null;
  if (typeof value.prerelease !== 'boolean') return null;
  const name = value.name ?? null;
  const body = value.body ?? null;
  const publishedAt = value.published_at ?? null;
  if (
    (name !== null && typeof name !== 'string') ||
    (body !== null && typeof body !== 'string') ||
    (publishedAt !== null &&
      (typeof publishedAt !== 'string' ||
        Number.isNaN(Date.parse(publishedAt))))
  )
    return null;
  return {
    tag_name: value.tag_name.trim(),
    name,
    body,
    published_at: publishedAt,
    prerelease: value.prerelease,
  };
}

/** The whole persisted shape is checked; lastCheckedAt <= lastAttemptAt <= now. */
export function normalizeSnapshot(
  value: unknown,
  now = Date.now(),
): SystemUpdateSnapshot | null {
  if (!isPlainObject(value)) return null;
  if (
    !('release' in value) ||
    typeof value.lastCheckedAt !== 'number' ||
    !Number.isFinite(value.lastCheckedAt)
  )
    return null;
  if (
    typeof value.lastAttemptAt !== 'number' ||
    !Number.isFinite(value.lastAttemptAt)
  )
    return null;
  if (
    value.lastCheckedAt < 0 ||
    value.lastAttemptAt < 0 ||
    value.lastCheckedAt > value.lastAttemptAt ||
    value.lastAttemptAt > now
  )
    return null;
  if (value.release !== null && !normalizeRelease(value.release)) return null;
  const error = value.error;
  // Presence is mandatory: undefined is not one of the four persisted error codes.
  if (
    error !== null &&
    error !== 'network' &&
    error !== 'rate-limit' &&
    error !== 'timeout' &&
    error !== 'payload'
  )
    return null;
  if (error !== null && !ERROR_CODES.has(error)) return null;
  return {
    release: value.release === null ? null : normalizeRelease(value.release),
    lastCheckedAt: value.lastCheckedAt,
    lastAttemptAt: value.lastAttemptAt,
    error,
  };
}

let snapshot: SystemUpdateSnapshot | null = null;
let snapshotLoaded = false;
const snapshotListeners = new Set<StoreListener>();
function loadSnapshot(): void {
  if (snapshotLoaded) return;
  snapshotLoaded = true;
  const raw = safeGet(SNAPSHOT_STORAGE_KEY);
  if (!raw) return;
  try {
    snapshot = normalizeSnapshot(JSON.parse(raw));
  } catch {
    snapshot = null;
  }
}
export function getSnapshot(): SystemUpdateSnapshot | null {
  loadSnapshot();
  return snapshot;
}
/** Failures keep the previous release but advance lastAttemptAt too. */
export function setSnapshot(next: unknown): SystemUpdateSnapshot | null {
  const valid = normalizeSnapshot(next);
  snapshot = valid;
  snapshotLoaded = true;
  if (!valid) safeRemove(SNAPSHOT_STORAGE_KEY);
  else safeSet(SNAPSHOT_STORAGE_KEY, JSON.stringify(valid));
  emit(snapshotListeners);
  return valid;
}
export function subscribeSnapshot(listener: StoreListener): () => boolean {
  snapshotListeners.add(listener);
  return () => snapshotListeners.delete(listener);
}

let ignoredByUserId: Record<string, string[]> = {};
let preferencesLoaded = false;
const preferenceListeners = new Set<StoreListener>();
let storageWatchers = 0;
function normalizePreferences(value: unknown): Record<string, string[]> | null {
  if (!isPlainObject(value)) return null;
  const source = value.ignoredVersionsByUserId;
  if (!isPlainObject(source)) return null;
  const result: Record<string, string[]> = {};
  for (const [userId, tags] of Object.entries(source)) {
    if (!USER_ID_PATTERN.test(userId) || !Array.isArray(tags)) return null;
    const cleaned: string[] = [];
    for (const tag of tags as unknown[]) {
      if (typeof tag !== 'string' || !tag) return null;
      if (!cleaned.includes(tag)) cleaned.push(tag);
    }
    if (cleaned.length) result[userId] = cleaned;
  }
  return result;
}
function loadPreferences(): void {
  if (preferencesLoaded) return;
  preferencesLoaded = true;
  const raw = safeGet(PREFERENCES_STORAGE_KEY);
  if (!raw) return;
  try {
    ignoredByUserId = normalizePreferences(JSON.parse(raw)) || {};
  } catch {
    ignoredByUserId = {};
  }
}
export function getIgnoredVersions(
  userId: string | number | null | undefined,
): string[] {
  loadPreferences();
  if (!userId) return [];
  return [...(ignoredByUserId[String(userId)] || [])];
}
/** Returns false without a write when the ignored state has not changed. */
export function setVersionIgnored(
  userId: string | number | null | undefined,
  tag: string,
  ignored: boolean,
): boolean {
  loadPreferences();
  if (!userId || !tag || !USER_ID_PATTERN.test(String(userId))) return false;
  const key = String(userId);
  const tags = ignoredByUserId[key] || [];
  if (tags.includes(tag) === ignored) return false;
  const nextTags = ignored ? [...tags, tag] : tags.filter((v) => v !== tag);
  ignoredByUserId = { ...ignoredByUserId };
  if (nextTags.length) ignoredByUserId[key] = nextTags;
  else delete ignoredByUserId[key];
  safeSet(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ ignoredVersionsByUserId: ignoredByUserId }),
  );
  emit(preferenceListeners);
  return true;
}
function emit(listeners: Set<StoreListener>): void {
  for (const listener of [...listeners]) listener();
}
function handleStorageEvent(event: StorageEvent): void {
  if (
    event.key === PREFERENCES_STORAGE_KEY ||
    event.key === SNAPSHOT_STORAGE_KEY ||
    event.key === null
  ) {
    preferencesLoaded = false;
    loadPreferences();
    snapshotLoaded = false;
    loadSnapshot();
    emit(preferenceListeners);
    emit(snapshotListeners);
  }
}
/** Reference-count the single storage listener used by all update surfaces. */
export function subscribeSystemUpdates({
  onSnapshot,
  onPreferences,
}: {
  onSnapshot?: StoreListener;
  onPreferences?: StoreListener;
}): () => void {
  const unsubscribers: (() => boolean)[] = [];
  if (onSnapshot) {
    loadSnapshot();
    unsubscribers.push(subscribeSnapshot(onSnapshot));
  }
  if (onPreferences) {
    loadPreferences();
    unsubscribers.push(subscribePreferences(onPreferences));
  }
  if (storageWatchers === 0) {
    window.addEventListener('storage', handleStorageEvent);
    preferencesLoaded = false;
    loadPreferences();
    snapshotLoaded = false;
    loadSnapshot();
  }
  storageWatchers += 1;
  return () => {
    unsubscribers.forEach((unsubscribe) => unsubscribe());
    storageWatchers -= 1;
    if (storageWatchers === 0)
      window.removeEventListener('storage', handleStorageEvent);
  };
}
function subscribePreferences(listener: StoreListener): () => boolean {
  preferenceListeners.add(listener);
  return () => preferenceListeners.delete(listener);
}
/** Drop persisted and in-memory caches (used by focused regression tests). */
export function clearSystemUpdateStorage(): void {
  snapshot = null;
  snapshotLoaded = false;
  ignoredByUserId = {};
  preferencesLoaded = false;
  safeRemove(SNAPSHOT_STORAGE_KEY);
  safeRemove(PREFERENCES_STORAGE_KEY);
  emit(snapshotListeners);
  emit(preferenceListeners);
}
