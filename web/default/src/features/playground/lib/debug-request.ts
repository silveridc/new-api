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
// Message types
import type { PlaygroundRequest } from '../types'

const MAX_CAPTURE_BYTES = 128 * 1024
const MAX_FRAMES = 200
const encoder = new TextEncoder()

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseDebugRequest(draft: string): PlaygroundRequest | null {
  try {
    const value: unknown = JSON.parse(draft)
    if (!isObject(value)) return null
    const { model, messages, stream } = value
    if (typeof model !== 'string' || !model.trim()) return null
    if (
      !Array.isArray(messages) ||
      !messages.length ||
      !messages.every(
        (message: unknown) =>
          isObject(message) &&
          typeof message.role === 'string' &&
          Boolean(message.role.trim())
      )
    ) {
      return null
    }
    if (stream !== undefined && typeof stream !== 'boolean') return null
    return { ...value, model, messages, stream: stream ?? false }
  } catch {
    return null
  }
}

export function captureDebugJson(value: unknown): {
  text: string
  truncated: boolean
} {
  const json = JSON.stringify(value, null, 2) ?? ''
  const { read } = encoder.encodeInto(json, new Uint8Array(MAX_CAPTURE_BYTES))
  return { text: json.slice(0, read), truncated: read < json.length }
}

export const emptyDebugStream = {
  text: '',
  bytes: 0,
  count: 0,
  truncated: false,
}

export function appendDebugFrame(
  previous: typeof emptyDebugStream,
  payload: string
): typeof emptyDebugStream {
  if (previous.truncated) return previous
  const remaining = MAX_CAPTURE_BYTES - previous.bytes
  // Reject oversized frames before allocating a UTF-8 copy.
  if (previous.count >= MAX_FRAMES || payload.length + 2 > remaining) {
    return { ...previous, truncated: true }
  }
  const frame = `${payload}\n\n`
  const bytes = encoder.encode(frame).length
  if (bytes > remaining) return { ...previous, truncated: true }
  return {
    text: previous.text + frame,
    bytes: previous.bytes + bytes,
    count: previous.count + 1,
    truncated: false,
  }
}
