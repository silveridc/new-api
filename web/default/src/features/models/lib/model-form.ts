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
import { z } from 'zod'

import type {
  BlockedRequestProtocol,
  Model,
  ModelRequestPolicy,
  UserAgentPolicyMode,
} from '../types'
import { parseModelTags as parseTagsFromUtils } from './model-utils'

// ============================================================================
// Model Form Schema
// ============================================================================

/**
 * Model form validation schema
 */
export const MODEL_REQUEST_POLICY_VALIDATION_ERRORS = [
  'Invalid User-Agent policy mode',
  'Enter at least one User-Agent keyword',
  'Use at most 32 User-Agent keywords of up to 256 characters each',
  'Invalid blocked request protocol',
] as const

const modelRequestPolicySchema = z
  .object({
    user_agent_mode: z.enum(['off', 'allowlist', 'denylist'], {
      error: MODEL_REQUEST_POLICY_VALIDATION_ERRORS[0],
    }),
    user_agent_keywords: z.array(z.string()),
    pseudo_non_stream: z.boolean().default(false),
    blocked_protocols: z.array(
      z.enum(['completions', 'messages', 'responses'], {
        error: MODEL_REQUEST_POLICY_VALIDATION_ERRORS[3],
      })
    ),
  })
  .superRefine((policy, context) => {
    const keywords = policy.user_agent_keywords
      .map((keyword) => keyword.trim())
      .filter(Boolean)

    if (
      keywords.length > 32 ||
      keywords.some((keyword) => [...keyword].length > 256)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['user_agent_keywords'],
        message: MODEL_REQUEST_POLICY_VALIDATION_ERRORS[2],
      })
      return
    }

    if (policy.user_agent_mode !== 'off' && keywords.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['user_agent_keywords'],
        message: MODEL_REQUEST_POLICY_VALIDATION_ERRORS[1],
      })
    }
  })

export type ModelRequestPolicyFormValues = {
  user_agent_mode: UserAgentPolicyMode
  user_agent_keywords: string[]
  blocked_protocols: BlockedRequestProtocol[]
  pseudo_non_stream: boolean
}

export const MODEL_REQUEST_POLICY_DEFAULT_VALUES: ModelRequestPolicyFormValues =
  {
    user_agent_mode: 'off',
    user_agent_keywords: [],
    blocked_protocols: [],
    pseudo_non_stream: false,
  }

export const modelFormSchema = z.object({
  id: z.number().optional(),
  model_name: z.string().min(1, 'Model name is required'),
  description: z.string().default(''),
  icon: z.string().default(''),
  tags: z.array(z.string()).default([]),
  vendor_id: z.number(),
  endpoints: z.string().default(''),
  name_rule: z.number().min(0).max(3).default(0),
  status: z.boolean().default(true),
  sync_official: z.boolean().default(true),
  enable_groups: z.array(z.string()).default([]),
  quota_types: z.array(z.number()).default([]),
  request_policy: modelRequestPolicySchema,
  clear_request_policy: z.boolean(),
})

export type ModelFormValues = z.infer<typeof modelFormSchema>

export const MODEL_FORM_DEFAULT_VALUES: ModelFormValues = {
  model_name: '',
  description: '',
  icon: '',
  tags: [],
  vendor_id: 0,
  endpoints: '',
  name_rule: 0,
  status: true,
  sync_official: true,
  enable_groups: [],
  quota_types: [],
  request_policy: {
    ...MODEL_REQUEST_POLICY_DEFAULT_VALUES,
    user_agent_keywords: [],
    blocked_protocols: [],
  },
  clear_request_policy: false,
}

// ============================================================================
// Vendor Form Schema
// ============================================================================

/**
 * Vendor form validation schema
 */
export const vendorFormSchema = z.object({
  id: z.number().optional(),
  name: z.string().min(1, 'Vendor name is required'),
  description: z.string().default(''),
  icon: z.string().default(''),
  status: z.number().default(1),
})

export type VendorFormValues = z.infer<typeof vendorFormSchema>

// ============================================================================
// Form Data Transformation
// ============================================================================

/**
 * Transform model to form default values
 */
export function transformModelToFormDefaults(model: Model): ModelFormValues {
  const requestPolicy = model.request_policy ?? {}

  return {
    id: model.id,
    model_name: model.model_name,
    description: model.description || '',
    icon: model.icon || '',
    tags: parseTagsFromUtils(model.tags),
    vendor_id: model.vendor_id ?? 0,
    endpoints: model.endpoints || '',
    name_rule: model.name_rule || 0,
    status: model.status === 1,
    sync_official: model.sync_official === 1,
    enable_groups: model.enable_groups || [],
    quota_types: model.quota_types || [],
    request_policy: {
      user_agent_mode:
        requestPolicy.user_agent_mode === 'allowlist' ||
        requestPolicy.user_agent_mode === 'denylist'
          ? requestPolicy.user_agent_mode
          : 'off',
      user_agent_keywords: Array.isArray(requestPolicy.user_agent_keywords)
        ? requestPolicy.user_agent_keywords
            .filter((keyword): keyword is string => typeof keyword === 'string')
            .map((keyword) => keyword.trim())
            .filter(Boolean)
        : [],
      blocked_protocols: Array.isArray(requestPolicy.blocked_protocols)
        ? requestPolicy.blocked_protocols.filter(
            (protocol): protocol is BlockedRequestProtocol =>
              protocol === 'completions' ||
              protocol === 'messages' ||
              protocol === 'responses'
          )
        : [],
      pseudo_non_stream: requestPolicy.pseudo_non_stream === true,
    },
    clear_request_policy: false,
  }
}

/**
 * Transform form data to model create/update payload
 */
export function transformFormDataToModelPayload(
  formData: ModelFormValues,
  includeRequestPolicy = formData.clear_request_policy
): Partial<Model> {
  return {
    id: formData.id,
    model_name: formData.model_name,
    description: formData.description || '',
    icon: formData.icon || '',
    tags: formatTagsArray(formData.tags),
    vendor_id: formData.vendor_id,
    endpoints: formData.endpoints || '',
    name_rule: formData.name_rule,
    status: formData.status ? 1 : 0,
    sync_official: formData.sync_official ? 1 : 0,
    enable_groups: formData.enable_groups,
    quota_types: formData.quota_types,
    ...(includeRequestPolicy && {
      request_policy: formData.clear_request_policy
        ? {}
        : ({
            user_agent_mode: formData.request_policy.user_agent_mode,
            user_agent_keywords: formData.request_policy.user_agent_keywords
              .map((keyword) => keyword.trim())
              .filter(Boolean),
            blocked_protocols: formData.request_policy.blocked_protocols,
            ...(formData.request_policy.pseudo_non_stream && {
              pseudo_non_stream: true,
            }),
          } satisfies ModelRequestPolicy),
    }),
  }
}

// ============================================================================
// Parsing and Formatting Helpers
// ============================================================================

/**
 * Format tags array to string
 */
export function formatTagsArray(tags: string[]): string {
  return tags.filter(Boolean).join(',')
}

/**
 * Validate JSON string
 */
export function validateJSON(value: string): boolean {
  if (!value || value.trim() === '') return true

  try {
    JSON.parse(value)
    return true
  } catch {
    return false
  }
}

/**
 * Validate endpoints JSON
 */
export function validateEndpoints(endpoints: string): boolean {
  return validateJSON(endpoints)
}
