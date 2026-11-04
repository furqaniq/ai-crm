export const LLM_CLIENT = 'LLM_CLIENT';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmConfig {
  baseUrl: string;
  model: string;
}

export interface LlmClient {
  complete(messages: LlmMessage[], config?: LlmConfig): Promise<string>;
}

export interface LlmStreamingClient extends LlmClient {
  stream(
    messages: LlmMessage[],
    config?: LlmConfig,
  ): AsyncIterable<string>;
}

export class LlmUnavailableError extends Error {}
