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

import type SystemInfo from '../src/pages/SystemInfo';
import type {
  SystemInstanceDTO,
  SystemInstanceRow,
  SystemTaskDTO,
  SystemTaskFilters,
  SystemTaskListResponse,
  SystemTaskRow,
} from '../src/types/system-info';
import {
  buildInstanceRows,
  buildSystemTaskQuery,
  buildSystemTaskRows,
} from '../src/services/systemInfo';

const validFilters: SystemTaskFilters = {
  scope: 'history',
  status: 'failed',
  type: 'custom_future_type',
  offset: 10,
};
buildSystemTaskQuery(10, validFilters);

// @ts-expect-error Only active/history are valid task scopes.
buildSystemTaskQuery(10, { scope: 'all' });
// @ts-expect-error A misspelled status must not become a typed filter.
buildSystemTaskQuery(10, { status: 'suceeded' });
// @ts-expect-error Pagination offsets are numbers, not URL strings.
buildSystemTaskQuery(10, { offset: '10' });

declare const task: SystemTaskDTO;
declare const taskRow: SystemTaskRow;
declare const instance: SystemInstanceDTO;
declare const instanceRow: SystemInstanceRow;

buildSystemTaskRows([task]);
buildInstanceRows([instance]);
// @ts-expect-error Display rows cannot be reused as task transport DTOs.
buildSystemTaskRows([taskRow]);
// @ts-expect-error Instance display rows lack the untrusted info DTO field.
buildInstanceRows([instanceRow]);
// @ts-expect-error A task DTO is not a display row with derived label/progress.
const dtoAsRow: SystemTaskRow = task;
void dtoAsRow;
// @ts-expect-error Task state is unknown until an object/progress guard runs.
const unguardedProgress: unknown = task.state.progress;
void unguardedProgress;

declare const response: SystemTaskListResponse;
const rootTotal: number = response.total;
void rootTotal;
// @ts-expect-error The task array is not PageInfo and has no nested total.
const nestedTotal: unknown = response.data.total;
void nestedTotal;

declare const page: typeof SystemInfo;
// @ts-expect-error SystemInfo is parameterless, with no permission bypass props.
page({ root: true });
