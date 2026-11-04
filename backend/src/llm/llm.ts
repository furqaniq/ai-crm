export const LLM_CLIENT = 'LLM_CLIENT';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmClient {
  complete(messages: LlmMessage[]): Promise<string>;
}

export interface LlmStreamingClient extends LlmClient {
  stream(messages: LlmMessage[]): AsyncIterable<string>;
}

export class LlmUnavailableError extends Error {}
