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

// zhaoyj add: fixed reverse aliases for links from the other root-path UI.
// Do not rewrite arbitrary paths or OAuth/OIDC protocol endpoints.
const rootAliases: Record<string, string> = {
  '/sign-in': '/login',
  '/sign-up': '/register',
  '/forgot-password': '/reset',
  '/wallet': '/console/topup',
  '/dashboard': '/console',
  '/models': '/console/models',
  '/models/deployments': '/console/deployment',
  '/subscriptions': '/console/subscription',
  '/channels': '/console/channel',
  '/keys': '/console/token',
  '/playground': '/console/playground',
  '/redemption-codes': '/console/redemption',
  '/users': '/console/user',
  '/profile': '/console/personal',
  '/usage-logs': '/console/log',
  '/usage-logs/drawing': '/console/midjourney',
  '/usage-logs/task': '/console/task',
  '/usage-logs/audit': '/console/audit',
  '/system-info': '/console/system-info',
  '/403': '/forbidden',
  '/chat': '/console/chat',
  '/system-settings': '/console/setting',
  '/ui-deployment': '/console/setting?tab=uiDeployment',
  '/task-plugins': '/console/setting?tab=taskPlugins',
  '/system-settings/operations/behavior': '/console/setting?tab=operation',
  '/system-settings/content/dashboard': '/console/setting?tab=dashboard',
  '/system-settings/content/chat': '/console/setting?tab=chats',
  '/system-settings/content/drawing': '/console/setting?tab=drawing',
  '/system-settings/billing/payment': '/console/setting?tab=payment',
  '/system-settings/billing/model-pricing': '/console/setting?tab=ratio',
  '/system-settings/security/rate-limit': '/console/setting?tab=ratelimit',
  '/system-settings/models/global': '/console/setting?tab=models',
  '/system-settings/models/model-deployment':
    '/console/setting?tab=model-deployment',
  '/system-settings/operations/performance': '/console/setting?tab=performance',
  '/system-settings/site/system-info': '/console/setting?tab=system',
};

export function resolveLegacyRoute(rawHref: unknown): string | null {
  if (
    typeof rawHref !== 'string' ||
    !rawHref.startsWith('/') ||
    rawHref.startsWith('//') ||
    /[\\\x00-\x20\x7f]/.test(rawHref)
  ) {
    return null;
  }

  // Parse without URL normalization: dot segments and encoded slashes must
  // not turn an otherwise unknown path into an allowed alias.
  const match = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(rawHref);
  // Every string accepted above matches, but keep the nullable regexp contract explicit.
  if (!match) return null;
  const [, rawPath, search = '', hash = ''] = match;
  const pathname = rawPath.replace(/\/+$/, '');
  let target = rootAliases[pathname];
  if (!target && /^\/chat\/[A-Za-z0-9_-]+$/.test(pathname)) {
    target = `/console${pathname}`;
  }
  if (!target) return null;

  if (!target.includes('?')) return `${target}${search}${hash}`;

  // A fixed settings destination owns its tab. Preserve all other parameters,
  // including repeated values, but never let a stale tab select another page.
  const params = new URLSearchParams(search);
  params.delete('tab');
  const remaining = params.toString();
  return `${target}${remaining ? `&${remaining}` : ''}${hash}`;
}
