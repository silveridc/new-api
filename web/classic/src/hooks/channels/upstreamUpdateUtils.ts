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

import { serviceText } from '../../services/dto';
import { isObject } from '../../services/dto';
import type { UpstreamUpdateMeta } from '../../types/channels';
export const normalizeModelList = (
  models: readonly unknown[] | null | undefined = [],
): string[] =>
  Array.from(
    new Set(
      (models || [])
        .map((model) => serviceText(model || '').trim())
        .filter(Boolean),
    ),
  );

export const parseUpstreamUpdateMeta = (
  settings: unknown,
): UpstreamUpdateMeta => {
  let parsed: unknown = null;
  if (settings && typeof settings === 'object') {
    parsed = settings;
  } else if (typeof settings === 'string') {
    try {
      parsed = JSON.parse(settings);
    } catch (_error) {
      parsed = null;
    }
  }

  if (!isObject(parsed)) {
    return {
      enabled: false,
      pendingAddModels: [],
      pendingRemoveModels: [],
    };
  }

  return {
    enabled: parsed.upstream_model_update_check_enabled === true,
    pendingAddModels: normalizeModelList(
      Array.isArray(parsed.upstream_model_update_last_detected_models)
        ? parsed.upstream_model_update_last_detected_models
        : [],
    ),
    pendingRemoveModels: normalizeModelList(
      Array.isArray(parsed.upstream_model_update_last_removed_models)
        ? parsed.upstream_model_update_last_removed_models
        : [],
    ),
  };
};
