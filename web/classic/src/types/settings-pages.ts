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

/** Option transport values are strings; settings containers also decode switches and numeric defaults. */
export type SettingsOptionValue = string | number | boolean;
export type SettingsOptionMap = Record<string, SettingsOptionValue>;
export interface SettingsOptionDto {
  key: string;
  value: string;
}
/** Settings pages retain only their own keys; a refresh may omit an unset option. */
export type SettingsFormValues<Defaults extends object> = {
  [Key in keyof Defaults]?: SettingsOptionValue;
};

export function isSettingsField<Values extends object>(
  values: Values,
  key: string,
): key is Extract<keyof Values, string> {
  return Object.prototype.hasOwnProperty.call(values, key);
}

export interface SettingsMutationResponse {
  success: boolean;
  message?: string;
}

export interface SettingsDataResponse<Data> extends SettingsMutationResponse {
  data?: Data;
}

export interface ServerLogFiles {
  log_dir: string;
  enabled: boolean;
  file_count: number;
  total_size: number;
  oldest_time?: string;
  newest_time?: string;
  files: { name: string; size: number; mod_time: string }[] | null;
}

export interface LogCleanupTask {
  task_id: string;
  status: string;
  error?: string;
  state?: { progress?: number; processed?: number; total?: number };
  result?: { deleted_count?: number };
}

export interface DashboardAnnouncement {
  id: number;
  content: string;
  publishDate: string;
  type: string;
  extra?: string;
}
export interface DashboardApiInfo {
  id: number;
  url: string;
  description: string;
  route: string;
  color: string;
}
export interface DashboardFaq {
  id: number;
  question: string;
  answer: string;
}
export interface DashboardUptimeGroup {
  id: number;
  categoryName: string;
  url: string;
  slug: string;
}

export interface SettingsPageProps {
  options: SettingsOptionMap;
  refresh?: () => void | Promise<void>;
  hideSectionTitle?: boolean;
}

export function isSettingsOptionList(
  value: unknown,
): value is SettingsOptionDto[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        'key' in item &&
        typeof item.key === 'string' &&
        'value' in item &&
        typeof item.value === 'string',
    )
  );
}
