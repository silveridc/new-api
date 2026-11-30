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
import { describe, expect, test } from 'vitest'

import {
  appendDebugFrame,
  captureDebugJson,
  emptyDebugStream,
  parseDebugRequest,
} from './debug-request'

describe('playground debug requests', () => {
  test.each([
    '{',
    '[]',
    '{}',
    '{"model":"m","messages":[null]}',
    '{"model":"m","messages":[{}]}',
    '{"model":"m","messages":[{"role":"user"}],"stream":"false"}',
  ])('rejects invalid requests: %s', (draft) => {
    expect(parseDebugRequest(draft)).toBeNull()
  })

  test('preserves upstream fields and defaults to non-streaming', () => {
    const body = {
      model: 'm',
      messages: [{ role: 'tool', tool_call_id: 'tool-1', content: 'ok' }],
      tools: [{ type: 'function' }],
    }
    expect(parseDebugRequest(JSON.stringify(body))).toEqual({
      ...body,
      stream: false,
    })
    expect(
      parseDebugRequest(JSON.stringify({ ...body, stream: true }))
    ).toEqual({ ...body, stream: true })
  })

  test('caps captured frames by count and UTF-8 bytes', () => {
    let frames = emptyDebugStream
    for (let index = 0; index < 200; index++) {
      frames = appendDebugFrame(frames, 'data')
    }
    expect(appendDebugFrame(frames, '[DONE]')).toEqual({
      ...frames,
      truncated: true,
    })
    expect(appendDebugFrame(emptyDebugStream, '你'.repeat(50_000))).toEqual({
      ...emptyDebugStream,
      truncated: true,
    })
    const json = captureDebugJson('你'.repeat(50_000))
    expect(json.truncated).toBe(true)
    expect(new TextEncoder().encode(json.text).length).toBeLessThanOrEqual(
      128 * 1024
    )
  })
})
