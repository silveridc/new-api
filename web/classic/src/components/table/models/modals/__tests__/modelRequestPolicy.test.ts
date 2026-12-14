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
import {
  buildModelRequestPolicy,
  getModelRequestPolicyFormValues,
  validateUserAgentKeywords,
} from '../modelRequestPolicy';

const translate = (key: string) => key;

describe('模型请求策略序列化', () => {
  it('缺失或 null 策略使用关闭状态，清空生成显式空对象', () => {
    const defaults = {
      request_policy_mode: 'off',
      request_policy_keywords: '',
      request_policy_blocked_protocols: [],
      request_policy_pseudo_non_stream: false,
    };
    expect(getModelRequestPolicyFormValues()).toEqual(defaults);
    expect(getModelRequestPolicyFormValues(null)).toEqual(defaults);
    expect(buildModelRequestPolicy('off', '', [])).toEqual({});
  });

  it('已有关键词回填为逐行文本，提交修剪并只阻止所选协议', () => {
    expect(
      getModelRequestPolicyFormValues({
        user_agent_mode: 'denylist',
        user_agent_keywords: ['Desktop', 'Mobile'],
        blocked_protocols: ['messages'],
        pseudo_non_stream: true,
      }),
    ).toEqual({
      request_policy_mode: 'denylist',
      request_policy_keywords: 'Desktop\nMobile',
      request_policy_blocked_protocols: ['messages'],
      request_policy_pseudo_non_stream: true,
    });
    expect(
      buildModelRequestPolicy('denylist', ' Desktop \n\n Mobile ', [
        'messages',
      ]),
    ).toEqual({
      user_agent_mode: 'denylist',
      user_agent_keywords: ['Desktop', 'Mobile'],
      blocked_protocols: ['messages'],
    });
  });

  it.each(['allowlist', 'denylist'] as const)(
    '启用 %s 时拒绝空白关键词',
    (mode) => {
      expect(validateUserAgentKeywords(mode, ' \n ', translate)).toBe(
        'Enter at least one User-Agent keyword',
      );
    },
  );

  it('限制 32 项和每项 256 个字符，并允许关闭状态忽略关键词', () => {
    expect(
      validateUserAgentKeywords(
        'allowlist',
        Array.from({ length: 33 }, (_, i) => `agent-${i}`).join('\n'),
        translate,
      ),
    ).toBe('Use at most 32 User-Agent keywords of up to 256 characters each');
    expect(
      validateUserAgentKeywords('denylist', 'a'.repeat(257), translate),
    ).toBe('Use at most 32 User-Agent keywords of up to 256 characters each');
    expect(
      validateUserAgentKeywords('allowlist', '字'.repeat(256), translate),
    ).toBeUndefined();
    expect(validateUserAgentKeywords('off', '', translate)).toBeUndefined();
  });
});
