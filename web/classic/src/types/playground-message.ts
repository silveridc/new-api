import type { ReactNode } from 'react';

export type MessageRole = 'user' | 'assistant' | 'system' | (string & {});
export type DebugTab = 'preview' | 'request' | 'response';
export type MessageStatus = 'loading' | 'incomplete' | 'complete' | 'error';
export interface TextMessagePart {
  type: 'text';
  text: string;
}
export interface ImageMessagePart {
  type: 'image_url';
  image_url: { url: string };
}
export type MessagePart = TextMessagePart | ImageMessagePart;
export type MessageContent = string | MessagePart[];
export interface ApiMessage {
  role: MessageRole;
  content: MessageContent;
}
export interface PlaygroundMessage extends ApiMessage {
  id: string;
  createAt?: number;
  reasoningContent?: string | null;
  incomplete?: boolean;
  errorCode?: string | number | null;
  isReasoningExpanded?: boolean;
  isThinkingComplete?: boolean;
  hasAutoCollapsed?: boolean;
  status?: MessageStatus;
  error?: string;
}
export type ClassicMessage = PlaygroundMessage;
export type MessageOptions = Partial<
  Omit<PlaygroundMessage, 'role' | 'content'>
>;
export type InputChange = <K extends keyof PlaygroundInputs>(
  key: K,
  value: PlaygroundInputs[K],
) => void;
export type ParameterKey =
  | 'temperature'
  | 'top_p'
  | 'max_tokens'
  | 'frequency_penalty'
  | 'presence_penalty'
  | 'seed';
export type ParameterEnabled = Record<ParameterKey, boolean>;
export interface PlaygroundInputs {
  model?: string;
  group: string;
  temperature: number;
  top_p: number;
  max_tokens: number | string | null | undefined;
  frequency_penalty: number;
  presence_penalty: number;
  seed: number | string | null;
  stream: boolean;
  imageEnabled: boolean;
  imageUrls: string[];
}
export interface PlaygroundConfig {
  inputs: PlaygroundInputs;
  parameterEnabled: ParameterEnabled;
  systemPrompt: string;
  showDebugPanel: boolean;
  customRequestMode: boolean;
  customRequestBody: string;
}
export type ApiPayload = Pick<PlaygroundInputs, 'model' | 'group' | 'stream'> &
  Partial<
    Pick<PlaygroundInputs, Exclude<ParameterKey, 'max_tokens' | 'seed'>>
  > & {
    max_tokens?: number;
    seed?: number | string;
    messages: ApiMessage[];
  };
export interface ApiErrorInfo {
  error: string;
  timestamp: string;
  stack?: string;
  status?: number;
  statusText?: string;
  details?: string;
}
export interface ModelOption {
  label: string;
  value: string;
}
export interface GroupInfo {
  desc: string;
  ratio: number;
}
export interface GroupOption {
  label: ReactNode;
  value: string;
  ratio: number;
  fullLabel?: string;
}
