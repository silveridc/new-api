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

import type {
  ModelRequestPolicy,
  ModelRequestPolicyFormValues,
  RequestPolicyMode,
  BlockedProtocol,
} from '../../../../types/models-tokens';
import { isDomainRecord } from '../../../../types/models-tokens';

const USER_AGENT_MODES = new Set(['allowlist', 'denylist']);
const BLOCKED_PROTOCOLS = new Set(['completions', 'messages', 'responses']);

export function getModelRequestPolicyFormValues(
  value?: unknown,
): ModelRequestPolicyFormValues {
  const policy = isDomainRecord(value) ? value : {};
  return {
    request_policy_mode:
      policy.user_agent_mode === 'allowlist' ||
      policy.user_agent_mode === 'denylist'
        ? policy.user_agent_mode
        : 'off',
    request_policy_keywords: Array.isArray(policy?.user_agent_keywords)
      ? policy.user_agent_keywords
          .filter(
            (keyword: unknown): keyword is string =>
              typeof keyword === 'string',
          )
          .join('\n')
      : '',
    request_policy_blocked_protocols: Array.isArray(policy?.blocked_protocols)
      ? policy.blocked_protocols.filter(
          (protocol: unknown): protocol is BlockedProtocol =>
            typeof protocol === 'string' && BLOCKED_PROTOCOLS.has(protocol),
        )
      : [],
    request_policy_pseudo_non_stream: policy.pseudo_non_stream === true,
  };
}

function parseUserAgentKeywords(text: string | undefined) {
  return (text || '')
    .split(/\r?\n/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

export function buildModelRequestPolicy(
  mode: RequestPolicyMode,
  keywordText: string,
  blockedProtocols?: BlockedProtocol[],
  pseudoNonStream = false,
) {
  const policy: ModelRequestPolicy = {};
  if (mode === 'allowlist' || mode === 'denylist') {
    policy.user_agent_mode = mode;
    policy.user_agent_keywords = parseUserAgentKeywords(keywordText);
  }
  if (blockedProtocols?.length) {
    policy.blocked_protocols = blockedProtocols;
  }
  if (pseudoNonStream) {
    policy.pseudo_non_stream = true;
  }
  return policy;
}

export function validateUserAgentKeywords(
  mode: RequestPolicyMode,
  keywordText: string,
  t: (key: string) => string,
) {
  if (!USER_AGENT_MODES.has(mode)) return;
  const keywords = parseUserAgentKeywords(keywordText);
  if (!keywords.length) {
    return t('Enter at least one User-Agent keyword');
  }
  if (
    keywords.length > 32 ||
    keywords.some((keyword) => Array.from(keyword).length > 256)
  ) {
    return t('Use at most 32 User-Agent keywords of up to 256 characters each');
  }
}
