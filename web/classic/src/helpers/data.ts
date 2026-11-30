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

import type { Profile } from '../types/auth';
import type { Status } from '../types/status';

export function setStatusData(data: Status): void {
  localStorage.setItem('status', JSON.stringify(data));
  localStorage.setItem('system_name', String(data.system_name));
  localStorage.setItem('logo', String(data.logo));
  localStorage.setItem('footer_html', String(data.footer_html));
  localStorage.setItem('quota_per_unit', String(data.quota_per_unit));
  // 兼容：保留旧字段，同时写入新的额度展示类型
  localStorage.setItem('display_in_currency', String(data.display_in_currency));
  localStorage.setItem('quota_display_type', data.quota_display_type || 'USD');
  localStorage.setItem('enable_drawing', String(data.enable_drawing));
  localStorage.setItem('enable_task', String(data.enable_task));
  localStorage.setItem('enable_data_export', String(data.enable_data_export));
  localStorage.setItem('chats', JSON.stringify(data.chats));
  localStorage.setItem(
    'data_export_default_time',
    String(data.data_export_default_time),
  );
  localStorage.setItem(
    'default_collapse_sidebar',
    String(data.default_collapse_sidebar),
  );
  localStorage.setItem('mj_notify_enabled', String(data.mj_notify_enabled));
  if (data.chat_link) {
    // localStorage.setItem('chat_link', data.chat_link);
  } else {
    localStorage.removeItem('chat_link');
  }
  if (data.chat_link2) {
    // localStorage.setItem('chat_link2', data.chat_link2);
  } else {
    localStorage.removeItem('chat_link2');
  }
  if (data.docs_link) {
    localStorage.setItem('docs_link', String(data.docs_link));
  } else {
    localStorage.removeItem('docs_link');
  }
}

export function setUserData(data: Profile | { user: Profile }): void {
  const user = data?.user || data;
  localStorage.setItem('user', JSON.stringify(user));
}
