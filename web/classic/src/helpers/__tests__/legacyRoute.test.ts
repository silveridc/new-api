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

import { describe, expect, it } from 'vitest';
import { resolveLegacyRoute } from '../legacyRoute';

describe('Classic root navigation aliases', () => {
  it.each([
    ['/sign-in', '/login'],
    ['/sign-up', '/register'],
    ['/forgot-password', '/reset'],
    ['/wallet', '/console/topup'],
    ['/dashboard', '/console'],
    ['/models', '/console/models'],
    ['/models/deployments', '/console/deployment'],
    ['/subscriptions', '/console/subscription'],
    ['/channels', '/console/channel'],
    ['/keys', '/console/token'],
    ['/playground', '/console/playground'],
    ['/redemption-codes', '/console/redemption'],
    ['/users', '/console/user'],
    ['/profile', '/console/personal'],
    ['/usage-logs', '/console/log'],
    ['/usage-logs/drawing', '/console/midjourney'],
    ['/usage-logs/task', '/console/task'],
    ['/usage-logs/audit', '/console/audit'],
    ['/system-info', '/console/system-info'],
    ['/403', '/forbidden'],
    ['/chat', '/console/chat'],
    ['/chat/saved-chat', '/console/chat/saved-chat'],
    ['/system-settings', '/console/setting'],
    ['/ui-deployment', '/console/setting?tab=uiDeployment'],
    ['/task-plugins', '/console/setting?tab=taskPlugins'],
    ['/system-settings/operations/behavior', '/console/setting?tab=operation'],
    ['/system-settings/content/dashboard', '/console/setting?tab=dashboard'],
    ['/system-settings/content/chat', '/console/setting?tab=chats'],
    ['/system-settings/content/drawing', '/console/setting?tab=drawing'],
    ['/system-settings/billing/payment', '/console/setting?tab=payment'],
    ['/system-settings/billing/model-pricing', '/console/setting?tab=ratio'],
    ['/system-settings/security/rate-limit', '/console/setting?tab=ratelimit'],
    ['/system-settings/models/global', '/console/setting?tab=models'],
    [
      '/system-settings/models/model-deployment',
      '/console/setting?tab=model-deployment',
    ],
    [
      '/system-settings/operations/performance',
      '/console/setting?tab=performance',
    ],
    ['/system-settings/site/system-info', '/console/setting?tab=system'],
  ])(
    'maps the known root %s to its existing Classic route',
    (source, target) => {
      expect(resolveLegacyRoute(source)).toBe(target);
    },
  );

  it.each(['/wallet', '/sign-in/', '/usage-logs/task'])(
    'preserves the full query and hash when navigating from %s',
    (source) => {
      const target = resolveLegacyRoute(source);
      const suffix =
        '?payment=alipay&status=pending&redirect=%2Fkeys%3Fa%3D1&item=a%20b&item=a%2Bb#details';

      expect(resolveLegacyRoute(`${source}${suffix}`)).toBe(
        `${target}${suffix}`,
      );
    },
  );

  it('uses the real deployment tab even when the old query contains another tab', () => {
    const target = resolveLegacyRoute(
      '/ui-deployment?tab=payment&return=one&return=two#nginx',
    );
    expect(target).not.toBeNull();
    if (target === null) throw new Error('Expected a known alias');
    const url = new URL(target, 'https://classic.example');

    expect(url.pathname).toBe('/console/setting');
    expect(url.searchParams.getAll('tab')).toEqual(['uiDeployment']);
    expect(url.searchParams.getAll('return')).toEqual(['one', 'two']);
    expect(url.hash).toBe('#nginx');
  });

  it.each([
    '/',
    '/console/topup?payment=alipay#details',
    '/pricing',
    '/unknown',
    '/channels/unrecognised',
    '/usage-logs/unrecognised',
    '/system-settings/unrecognised',
    '/chat/a/b',
    '/chat/%2f%2fattacker.example',
    '/next/wallet',
    '/api/channel/plugin_login/callback',
    '/oauth/oidc?code=one&state=two',
    '/oauth/plugin/provider/callback?code=one&state=two',
    '/oauth2/authorize?client_id=one',
    '/oauth2/token',
    '/oidc/.well-known/openid-configuration',
    '/.well-known/openid-configuration',
    'https://attacker.example/wallet',
    '//attacker.example/wallet',
    '/\\attacker.example/wallet',
    '/wallet/../sign-in',
    'javascript:alert(1)',
    '/%77allet',
    '/wallet\n',
    null,
  ])(
    'leaves non-alias or unsafe input %s outside the rewrite table',
    (source) => {
      expect(resolveLegacyRoute(source)).toBeNull();
    },
  );
});
