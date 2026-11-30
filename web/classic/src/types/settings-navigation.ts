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

import {
  isBoolean,
  isList,
  isNumber,
  isObject,
  isString,
  optional,
} from '../services/dto';

export interface AffinityKeySource {
  type?: string;
  key?: string;
  path?: string;
}
export interface AffinityRule {
  id?: number;
  name?: string;
  model_regex?: string[];
  path_regex?: string[];
  user_agent_include?: string[];
  key_sources?: AffinityKeySource[];
  value_regex?: string;
  ttl_seconds?: number;
  session_mode?: string;
  skip_retry_on_failure?: boolean;
  include_using_group?: boolean;
  include_model_name?: boolean;
  include_rule_name?: boolean;
  param_override_template?: object;
}
export interface AffinityFormValues {
  'channel_affinity_setting.enabled': boolean;
  'channel_affinity_setting.session_mode': string;
  'channel_affinity_setting.switch_on_success': boolean;
  'channel_affinity_setting.keep_on_channel_disabled': boolean;
  'channel_affinity_setting.max_entries': number;
  'channel_affinity_setting.default_ttl_seconds': number;
  'channel_affinity_setting.rules': string;
}
export interface AffinityRuleFormValues {
  name?: string;
  model_regex_text?: string;
  path_regex_text?: string;
  user_agent_include_text?: string;
  value_regex?: string;
  ttl_seconds?: number | string;
  session_mode?: string;
  skip_retry_on_failure?: boolean;
  include_using_group?: boolean;
  include_model_name?: boolean;
  include_rule_name?: boolean;
  param_override_template_json?: string;
}
export type AffinityCacheStats = {
  enabled?: boolean;
  total?: number;
  unknown?: number;
  by_rule_name?: Record<string, number>;
  cache_capacity?: number;
  cache_algo?: string;
};
export type ValidationResult<Value> =
  { ok: true; value: Value } | { ok: false; message: string };

export function isAffinityRule(value: unknown): value is AffinityRule {
  return (
    isObject(value) &&
    optional(value.id, isNumber) &&
    optional(value.name, isString) &&
    optional(value.model_regex, (entry): entry is string[] =>
      isList(entry, isString),
    ) &&
    optional(value.path_regex, (entry): entry is string[] =>
      isList(entry, isString),
    ) &&
    optional(value.user_agent_include, (entry): entry is string[] =>
      isList(entry, isString),
    ) &&
    optional(value.value_regex, isString) &&
    optional(value.ttl_seconds, isNumber) &&
    optional(value.session_mode, isString) &&
    optional(value.skip_retry_on_failure, isBoolean) &&
    optional(value.include_using_group, isBoolean) &&
    optional(value.include_model_name, isBoolean) &&
    optional(value.include_rule_name, isBoolean) &&
    (value.param_override_template === undefined ||
      isObject(value.param_override_template)) &&
    (value.key_sources === undefined ||
      isList(
        value.key_sources,
        (source): source is AffinityKeySource =>
          isObject(source) &&
          optional(source.type, isString) &&
          optional(source.key, isString) &&
          optional(source.path, isString),
      ))
  );
}
