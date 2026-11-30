/*
Copyright (C) 2023-2026 QuantumNous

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
/**
 * zhaoyj add: 两套界面均从站点根路径运行；整页跳转和新标签导航共用固定根地址。
 * API 与 OAuth 回调同样保留各自既有的根路径，不受产物目录影响。
 */
export const APP_BASE = '/'

export function appUrl(path: string): string {
  // 只拼接站内路径，不能让重复分隔符或反斜线变成协议相对 URL。
  return `${APP_BASE}${path.replace(/^[\\/\s]+/, '')}`
}
