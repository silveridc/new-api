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

import type { ApiResponse } from './api';

export const SystemTaskStatus = {
  Pending: 'pending',
  Running: 'running',
  Succeeded: 'succeeded',
  Failed: 'failed',
} as const;
export type SystemTaskStatus =
  (typeof SystemTaskStatus)[keyof typeof SystemTaskStatus];

export type SystemTaskScope = 'active' | 'history';
export type SystemInstanceStatus = 'online' | 'stale';

export interface SystemTaskHistoryFilters {
  type?: string;
  status?: SystemTaskStatus | '';
}

export interface SystemTaskFilters extends SystemTaskHistoryFilters {
  scope?: SystemTaskScope | '';
  offset?: number;
}

export interface SystemTaskQuery extends SystemTaskFilters {
  limit: number;
}

/** Scalar fields are normalized at the network boundary; info remains untrusted. */
export interface SystemInstanceDTO {
  node_name: string;
  status: string;
  stale_after_seconds: number;
  started_at: number;
  last_seen_at: number;
  info: unknown;
}

export interface SystemTaskDTO {
  id: number;
  task_id: string;
  /** New task types and statuses retain their existing text fallback. */
  type: string;
  status: string;
  active_key?: string | null;
  payload: unknown;
  state: unknown;
  result: unknown;
  error: string;
  locked_by: string;
  created_at: number;
  updated_at: number;
}

export type SystemInstanceListResponse = ApiResponse<SystemInstanceDTO[]>;
/** This API's total is at the envelope root, not inside PageInfo/data. */
export type SystemTaskListResponse = ApiResponse<SystemTaskDTO[]> & {
  total: number;
};
export type SystemInfoDeleteResponse = ApiResponse<{ deleted_count: number }>;

export interface SystemTaskList {
  tasks: SystemTaskDTO[];
  total: number;
}

/** Table rows carry display defaults/derived fields, not transport payloads. */
export interface SystemInstanceRow {
  key: string;
  node_name: string;
  display_name: string;
  role: 'master' | 'worker';
  version: string;
  platform: string;
  hostname: string;
  status: SystemInstanceStatus;
  cpu_percent: number | null;
  memory_percent: number | null;
  started_at: number;
  last_seen_at: number;
  stale_after_seconds: number;
}

export interface SystemTaskRow {
  key: string;
  task_id: string;
  type: string;
  type_label: string;
  status: string;
  progress: number | null;
  locked_by: string;
  error: string;
  result: unknown;
  payload: unknown;
  created_at: number;
  updated_at: number;
}
