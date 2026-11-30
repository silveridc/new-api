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

import { useRef, useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { SSE } from 'sse.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyAuthBundle, clearAuth } from '../../../helpers/authSession';
import type {
  ClassicMessage,
  DebugTab,
} from '../../../types/playground-message';
import type {
  PlaygroundDebugData,
  SaveMessages,
} from '../../../types/playground-pages';
import { useApiRequest } from '../useApiRequest';

const requests: ControlledXMLHttpRequest[] = [];

// Only the browser transport is replaced; the hook and sse.js parse real SSE bytes.
class ControlledXMLHttpRequest extends EventTarget {
  headers: Record<string, string> = {};
  method = '';
  url = '';
  body: string | null = null;
  status = 200;
  response = '';
  responseText = '';
  withCredentials = false;
  aborted = false;

  constructor() {
    super();
    requests.push(this);
  }

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }

  send(body: string | null): void {
    this.body = body;
  }

  abort(): void {
    this.aborted = true;
    this.dispatchEvent(new Event('abort'));
  }

  receive(bytes: string): void {
    this.responseText += bytes;
    this.dispatchEvent(new Event('progress'));
  }
}

function useStreamingRequest(saveMessages: SaveMessages) {
  const [messages, setMessages] = useState<ClassicMessage[]>([
    {
      id: 'assistant-1',
      role: 'assistant',
      content: '',
      status: 'loading',
      isReasoningExpanded: true,
    },
  ]);
  const [debugData, setDebugData] = useState<PlaygroundDebugData>({
    request: null,
    response: null,
    timestamp: null,
    previewRequest: null,
    previewTimestamp: null,
  });
  const [activeDebugTab, setActiveDebugTab] = useState<DebugTab>('preview');
  const sourceRef = useRef<SSE | null>(null);
  const actions = useApiRequest(
    setMessages,
    setDebugData,
    setActiveDebugTab,
    sourceRef,
    saveMessages,
  );
  return { ...actions, messages, debugData, activeDebugTab, sourceRef };
}

beforeEach(async () => {
  requests.length = 0;
  vi.stubGlobal('XMLHttpRequest', ControlledXMLHttpRequest);
  clearAuth();
  applyAuthBundle({
    access_token: 'fixture-only-access',
    user: { id: 42 },
    session: { sid: 'fixture-only-session' },
  });
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation: {} } },
    initImmediate: false,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearAuth();
});

describe('useApiRequest streaming boundary', () => {
  it('preserves the request wire body and completes reasoning/content on DONE', async () => {
    const saveMessages = vi.fn<SaveMessages>();
    const { result } = renderHook(() => useStreamingRequest(saveMessages));
    const payload = {
      model: 'fixture-chat',
      stream: true,
      max_tokens: 16,
      seed: '007',
      messages: [{ role: 'user', content: 'Hello' }],
      vendor_extension: { preserved: true },
    };

    act(() => result.current.sendRequest(payload, true));
    await waitFor(() => expect(requests).toHaveLength(1));
    const request = requests[0];
    expect(request.method).toBe('POST');
    expect(request.url).toBe('/pg/chat/completions');
    expect(request.headers).toMatchObject({
      'Content-Type': 'application/json',
      'New-Api-User': '42',
      Authorization: 'Bearer fixture-only-access',
    });
    expect(request.body).toBe(JSON.stringify(payload));

    const reasoning =
      '{"choices":[{"delta":{"reasoning_content":"Considering."}}],"vendor_extension":true}';
    const content = '{"choices":[{"delta":{"content":"Hello!"}}]}';
    act(() => {
      request.receive(`data: ${reasoning}\n\n`);
      request.receive(`data: ${content}\n\n`);
      request.receive('data: [DONE]\n\n');
    });

    expect(result.current.messages).toEqual([
      expect.objectContaining({
        id: 'assistant-1',
        content: 'Hello!',
        reasoningContent: 'Considering.',
        status: 'complete',
        isThinkingComplete: true,
        isReasoningExpanded: false,
      }),
    ]);
    expect(result.current.debugData).toMatchObject({
      request: payload,
      sseMessages: [reasoning, content, '[DONE]'],
      response: `${reasoning}\n${content}\n`,
      isStreaming: false,
    });
    expect(result.current.activeDebugTab).toBe('response');
    expect(result.current.sourceRef.current).toBeNull();
    expect(request.aborted).toBe(true);
    await waitFor(() =>
      expect(saveMessages).toHaveBeenCalledWith(result.current.messages),
    );
  });

  it('keeps and saves the partial reply when stopped and ignores later transport bytes', async () => {
    const saveMessages = vi.fn<SaveMessages>();
    const { result } = renderHook(() => useStreamingRequest(saveMessages));
    act(() => result.current.sendRequest({ stream: true }, true));
    await waitFor(() => expect(requests).toHaveLength(1));
    const request = requests[0];

    act(() =>
      request.receive(
        'data: {"choices":[{"delta":{"content":"Partial reply"}}]}\n\n',
      ),
    );
    act(() => result.current.onStopGenerator());
    act(() =>
      request.receive(
        'data: {"choices":[{"delta":{"content":" must be ignored"}}]}\n\n',
      ),
    );

    expect(result.current.messages).toEqual([
      expect.objectContaining({ content: 'Partial reply', status: 'complete' }),
    ]);
    expect(result.current.messages[0].errorCode).toBeUndefined();
    expect(request.aborted).toBe(true);
    expect(result.current.sourceRef.current).toBeNull();
    await waitFor(() =>
      expect(saveMessages).toHaveBeenCalledWith(result.current.messages),
    );
  });

  it('retains a wire error code and partial reply when the stream fails', async () => {
    const saveMessages = vi.fn<SaveMessages>();
    const { result } = renderHook(() => useStreamingRequest(saveMessages));
    act(() => result.current.sendRequest({ stream: true }, true));
    await waitFor(() => expect(requests).toHaveLength(1));
    const request = requests[0];

    act(() => {
      request.receive(
        'data: {"choices":[{"delta":{"content":"Partial: "}}]}\n\n',
      );
      request.status = 503;
      request.response =
        '{"error":{"message":"Service unavailable","code":"upstream_unavailable"}}';
      request.dispatchEvent(new Event('error'));
    });

    expect(result.current.messages).toEqual([
      expect.objectContaining({
        content: 'Partial: Service unavailable',
        status: 'error',
        errorCode: 'upstream_unavailable',
      }),
    ]);
    expect(result.current.debugData.response).toContain('Service unavailable');
    expect(result.current.activeDebugTab).toBe('response');
    expect(result.current.sourceRef.current).toBeNull();
    expect(request.aborted).toBe(true);
  });
});
