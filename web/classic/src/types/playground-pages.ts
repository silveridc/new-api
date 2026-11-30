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
  CSSProperties,
  Dispatch,
  ReactNode,
  RefObject,
  SetStateAction,
} from 'react';
import type { Chat } from '@douyinfe/semi-ui';
import type { FileItem } from '@douyinfe/semi-ui/lib/es/upload';
import type { RoleConfig } from '@douyinfe/semi-ui/lib/es/chat/interface';
import type { SSE } from 'sse.js';
import type { MessageContent, MessagePart } from './playground-message';
import type {
  ClassicMessage,
  DebugTab,
  ParameterEnabled,
  ParameterKey,
  PlaygroundInputs,
} from './playground-message';

export type StateSetter<T> = Dispatch<SetStateAction<T>>;
export interface PlaygroundStyleState {
  isMobile: boolean;
}
export interface PlaygroundConfigSnapshot {
  inputs: PlaygroundInputs;
  parameterEnabled: ParameterEnabled;
  showDebugPanel: boolean;
  customRequestMode: boolean;
  customRequestBody: string;
}
export interface ImportedPlaygroundConfig {
  inputs?: Partial<PlaygroundInputs>;
  parameterEnabled?: Partial<ParameterEnabled>;
  showDebugPanel?: boolean;
  customRequestMode?: boolean;
  customRequestBody?: string;
  messages?: ClassicMessage[] | null;
  timestamp?: string;
}
export interface PlaygroundDebugData {
  request: unknown;
  response: string | null;
  timestamp: string | null;
  previewRequest: string | null;
  previewTimestamp: string | null;
  sseMessages?: string[] | null;
  isStreaming?: boolean;
}
export type InputChange = <K extends keyof PlaygroundInputs>(
  name: K,
  value: PlaygroundInputs[K],
) => void;
export type ParameterToggle = (name: ParameterKey) => void;
export type SaveMessages = (messages?: ClassicMessage[]) => void;
export type SendPlaygroundRequest = (
  payload: unknown,
  isStream: boolean,
) => void;
export interface ConfigCallbacks {
  onConfigImport: (config: ImportedPlaygroundConfig) => void;
  onConfigReset: (options?: { resetMessages?: boolean }) => void;
}
export interface ParameterControlProps {
  inputs: PlaygroundInputs;
  parameterEnabled: ParameterEnabled;
  onInputChange: InputChange;
  onParameterToggle: ParameterToggle;
  disabled?: boolean;
}
export interface SettingsPanelProps
  extends ParameterControlProps, ConfigCallbacks {
  models: import('./playground-message').ModelOption[];
  groups: import('./playground-message').GroupOption[];
  styleState: PlaygroundStyleState;
  showSettings?: boolean;
  showDebugPanel: boolean;
  customRequestMode: boolean;
  customRequestBody: string;
  onCloseSettings: () => void;
  onCustomRequestModeChange: (enabled: boolean) => void;
  onCustomRequestBodyChange: (body: string) => void;
  previewPayload: unknown;
  messages: ClassicMessage[];
}
export interface MessageContentProps {
  message: ClassicMessage;
  className?: string;
  styleState: PlaygroundStyleState;
  onToggleReasoningExpansion: (id: string) => void;
  isEditing?: boolean;
  onEditSave: () => void;
  onEditCancel: () => void;
  editValue: string;
  onEditValueChange: (value: string) => void;
}
export interface MessageActionsProps {
  message: ClassicMessage;
  styleState: PlaygroundStyleState;
  onMessageReset: (message: ClassicMessage) => void;
  onMessageCopy: (message: ClassicMessage) => void;
  onMessageDelete: (message: ClassicMessage) => void;
  onRoleToggle?: (message: ClassicMessage) => void;
  onMessageEdit?: (message: ClassicMessage) => void;
  isAnyMessageGenerating?: boolean;
  isEditing?: boolean;
}
export interface DebugPanelProps {
  debugData: PlaygroundDebugData;
  activeDebugTab: DebugTab;
  onActiveDebugTabChange: (tab: DebugTab) => void;
  styleState: PlaygroundStyleState;
  onCloseDebugPanel?: () => void;
  customRequestMode: boolean;
  showDebugPanel?: boolean;
  show?: boolean;
  activeTab?: DebugTab;
  previewPayload?: unknown;
}
export interface ChatCompletionDelta {
  [key: string]: unknown;
  content?: MessageContent;
  reasoning_content?: string;
  reasoning?: string;
}
export interface ChatCompletionChoice {
  message?: ChatCompletionDelta;
  delta?: ChatCompletionDelta;
  finish_reason?: string | null;
}
export interface ChatCompletionView {
  id?: string;
  object?: string;
  choices?: ChatCompletionChoice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  error?: {
    message?: string;
    code?: string | number | null;
    type?: string | null;
  };
}

export function isPlaygroundRecord(
  value: unknown,
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** The wire body is retained unchanged; only fields the UI reads are narrowed. */
export function chatCompletionView(value: unknown): ChatCompletionView {
  if (!isPlaygroundRecord(value)) return {};
  const result: ChatCompletionView = {};
  if (typeof value.id === 'string') result.id = value.id;
  if (typeof value.object === 'string') result.object = value.object;
  if (Array.isArray(value.choices)) {
    const choices: unknown[] = value.choices;
    result.choices = choices.map((choice): ChatCompletionChoice => {
      if (!isPlaygroundRecord(choice)) return {};
      const item: ChatCompletionChoice = {};
      for (const key of ['message', 'delta'] as const) {
        const content = choice[key];
        if (!isPlaygroundRecord(content)) continue;
        const delta: ChatCompletionDelta = { ...content };
        if (!isMessageContent(content.content)) delete delta.content;
        for (const field of ['reasoning_content', 'reasoning'] as const) {
          if (typeof content[field] !== 'string') delete delta[field];
        }
        item[key] = delta;
      }
      if (
        typeof choice.finish_reason === 'string' ||
        choice.finish_reason === null
      )
        item.finish_reason = choice.finish_reason;
      return item;
    });
  }
  if (isPlaygroundRecord(value.usage)) {
    result.usage = {};
    if (typeof value.usage.prompt_tokens === 'number')
      result.usage.prompt_tokens = value.usage.prompt_tokens;
    if (typeof value.usage.completion_tokens === 'number')
      result.usage.completion_tokens = value.usage.completion_tokens;
  }
  if (isPlaygroundRecord(value.error)) {
    result.error = {};
    if (typeof value.error.message === 'string')
      result.error.message = value.error.message;
    if (
      typeof value.error.code === 'string' ||
      typeof value.error.code === 'number' ||
      value.error.code === null
    )
      result.error.code = value.error.code;
    if (typeof value.error.type === 'string' || value.error.type === null)
      result.error.type = value.error.type;
  }
  return result;
}

export function playgroundErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (isPlaygroundRecord(error) && typeof error.message === 'string')
    return error.message;
  return String(error);
}

export interface ConfigManagerProps extends ConfigCallbacks {
  currentConfig: PlaygroundConfigSnapshot;
  styleState: PlaygroundStyleState;
  messages: ClassicMessage[];
}
export interface ImageUrlInputProps {
  imageUrls: string[];
  imageEnabled: boolean;
  onImageUrlsChange: (urls: string[]) => void;
  onImageEnabledChange: (enabled: boolean) => void;
  disabled?: boolean;
}
export interface CustomRequestEditorProps {
  customRequestMode: boolean;
  customRequestBody: string;
  onCustomRequestModeChange: (enabled: boolean) => void;
  onCustomRequestBodyChange: (body: string) => void;
  defaultPayload: unknown;
}
export interface FloatingButtonsProps {
  styleState: PlaygroundStyleState;
  showSettings: boolean;
  showDebugPanel: boolean;
  onToggleSettings: () => void;
  onToggleDebugPanel: () => void;
}
export interface ThinkingContentProps {
  message: ClassicMessage;
  finalExtractedThinkingContent: string | null;
  thinkingSource: string | null;
  styleState: PlaygroundStyleState;
  onToggleReasoningExpansion: (id: string) => void;
}
export type MessageSend = (content: string, attachment?: FileItem[]) => void;
export interface ChatRenderProps {
  message: ClassicMessage;
  className?: string;
}
export interface ChatAreaProps {
  chatRef: RefObject<Chat | null>;
  message: ClassicMessage[];
  inputs: PlaygroundInputs;
  styleState: PlaygroundStyleState;
  showDebugPanel: boolean;
  roleInfo: RoleConfig;
  onMessageSend: MessageSend;
  onMessageCopy: (message: ClassicMessage) => void;
  onMessageReset: (message: ClassicMessage) => void;
  onMessageDelete: (message: ClassicMessage) => void;
  onStopGenerator: () => void;
  onClearMessages: () => void;
  onToggleDebugPanel: () => void;
  renderCustomChatContent: (props: ChatRenderProps) => ReactNode;
  renderChatBoxAction: (props: ChatRenderProps) => ReactNode;
}
export type StreamSourceRef = RefObject<SSE | null>;
export interface StyledChatNodeProps {
  className?: string;
  style?: CSSProperties;
}

export function isMessagePart(value: unknown): value is MessagePart {
  if (!isPlaygroundRecord(value)) return false;
  if (value.type === 'text') return typeof value.text === 'string';
  return (
    value.type === 'image_url' &&
    isPlaygroundRecord(value.image_url) &&
    typeof value.image_url.url === 'string'
  );
}
export function isMessageContent(value: unknown): value is MessageContent {
  return (
    typeof value === 'string' ||
    (Array.isArray(value) && value.every(isMessagePart))
  );
}
export function isClassicMessage(value: unknown): value is ClassicMessage {
  if (
    !isPlaygroundRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.role !== 'string' ||
    !isMessageContent(value.content)
  )
    return false;
  if (value.createAt !== undefined && typeof value.createAt !== 'number')
    return false;
  if (
    value.reasoningContent != null &&
    typeof value.reasoningContent !== 'string'
  )
    return false;
  if (
    value.errorCode != null &&
    typeof value.errorCode !== 'number' &&
    typeof value.errorCode !== 'string'
  )
    return false;
  if (value.error !== undefined && typeof value.error !== 'string')
    return false;
  if (
    value.status !== undefined &&
    (typeof value.status !== 'string' ||
      !['loading', 'incomplete', 'complete', 'error'].includes(value.status))
  )
    return false;
  return [
    'incomplete',
    'isReasoningExpanded',
    'isThinkingComplete',
    'hasAutoCollapsed',
  ].every((key) => value[key] === undefined || typeof value[key] === 'boolean');
}
export function isClassicMessages(value: unknown): value is ClassicMessage[] {
  return Array.isArray(value) && value.every(isClassicMessage);
}

/** Validate storage/import fields without coercing arbitrary JSON into UI state. */
export function parsePlaygroundConfig(
  value: unknown,
): ImportedPlaygroundConfig {
  if (!isPlaygroundRecord(value)) throw new Error('配置文件格式无效');
  const config: ImportedPlaygroundConfig = {};
  if (value.inputs !== undefined) {
    if (!isPlaygroundRecord(value.inputs)) throw new Error('配置文件格式无效');
    const input = value.inputs;
    const inputs: Partial<PlaygroundInputs> = {};
    for (const key of ['model', 'group'] as const) {
      if (input[key] !== undefined) {
        if (typeof input[key] !== 'string') throw new Error('配置文件格式无效');
        inputs[key] = input[key];
      }
    }
    for (const key of [
      'temperature',
      'top_p',
      'frequency_penalty',
      'presence_penalty',
    ] as const) {
      if (input[key] !== undefined) {
        if (typeof input[key] !== 'number' || !Number.isFinite(input[key]))
          throw new Error('配置文件格式无效');
        inputs[key] = input[key];
      }
    }
    for (const key of ['max_tokens', 'seed'] as const) {
      const field = input[key];
      if (
        field !== undefined &&
        field !== null &&
        typeof field !== 'string' &&
        (typeof field !== 'number' || !Number.isFinite(field))
      )
        throw new Error('配置文件格式无效');
      if (key in input) inputs[key] = field;
    }
    for (const key of ['stream', 'imageEnabled'] as const) {
      if (input[key] !== undefined) {
        if (typeof input[key] !== 'boolean')
          throw new Error('配置文件格式无效');
        inputs[key] = input[key];
      }
    }
    if (input.imageUrls !== undefined) {
      if (
        !Array.isArray(input.imageUrls) ||
        !input.imageUrls.every((url: unknown) => typeof url === 'string')
      )
        throw new Error('配置文件格式无效');
      inputs.imageUrls = input.imageUrls;
    }
    config.inputs = inputs;
  }
  if (value.parameterEnabled !== undefined) {
    if (!isPlaygroundRecord(value.parameterEnabled))
      throw new Error('配置文件格式无效');
    const enabled: Partial<ParameterEnabled> = {};
    for (const key of [
      'temperature',
      'top_p',
      'max_tokens',
      'frequency_penalty',
      'presence_penalty',
      'seed',
    ] as const) {
      const field = value.parameterEnabled[key];
      if (field !== undefined) {
        if (typeof field !== 'boolean') throw new Error('配置文件格式无效');
        enabled[key] = field;
      }
    }
    config.parameterEnabled = enabled;
  }
  for (const key of ['showDebugPanel', 'customRequestMode'] as const) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== 'boolean') throw new Error('配置文件格式无效');
      config[key] = value[key];
    }
  }
  for (const key of ['customRequestBody', 'timestamp'] as const) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== 'string') throw new Error('配置文件格式无效');
      config[key] = value[key];
    }
  }
  if (value.messages !== undefined && value.messages !== null) {
    if (!isClassicMessages(value.messages)) throw new Error('配置文件格式无效');
    config.messages = value.messages;
  }
  return config;
}
