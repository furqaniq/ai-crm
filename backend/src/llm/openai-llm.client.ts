import { Injectable } from '@nestjs/common';
import {
  LlmConfig,
  LlmMessage,
  LlmStreamingClient,
  LlmUnavailableError,
} from './llm';

const COMPLETE_TIMEOUT_MS = 30_000;
const STREAM_TIMEOUT_MS = 60_000;

@Injectable()
export class OpenAiCompatibleClient implements LlmStreamingClient {
  async complete(
    messages: LlmMessage[],
    config?: LlmConfig,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), COMPLETE_TIMEOUT_MS);

    try {
      const response = await fetch(this.endpoint(config), {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: this.model(config),
          messages,
          temperature: 0,
          response_format: { type: 'json_object' },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new LlmUnavailableError(`LLM responded with ${response.status}`);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;

      if (typeof content !== 'string' || !content.trim()) {
        throw new LlmUnavailableError('LLM returned an empty response');
      }

      return content;
    } catch (error) {
      if (error instanceof LlmUnavailableError) {
        throw error;
      }
      throw new LlmUnavailableError(
        error instanceof Error ? error.message : 'LLM request failed',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async *stream(
    messages: LlmMessage[],
    config?: LlmConfig,
  ): AsyncGenerator<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), STREAM_TIMEOUT_MS);

    try {
      const response = await fetch(this.endpoint(config), {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: this.model(config),
          messages,
          temperature: 0,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new LlmUnavailableError(`LLM responded with ${response.status}`);
      }

      if (!response.body) {
        throw new LlmUnavailableError('LLM returned no response stream');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finished = false;

      try {
        while (!finished) {
          const { done, value } = await reader.read();

          if (done) {
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          let newline = buffer.indexOf('\n');

          while (newline >= 0) {
            const line = buffer.slice(0, newline).trimEnd();
            buffer = buffer.slice(newline + 1);
            newline = buffer.indexOf('\n');

            if (!line.startsWith('data:')) {
              continue;
            }

            const payload = line.slice(5).trim();

            if (payload === '[DONE]') {
              finished = true;
              break;
            }

            try {
              const data = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const content = data.choices?.[0]?.delta?.content;

              if (typeof content === 'string' && content) {
                yield content;
              }
            } catch {
              continue;
            }
          }
        }
      } finally {
        await reader.cancel().catch(() => undefined);
      }
    } catch (error) {
      if (error instanceof LlmUnavailableError) {
        throw error;
      }
      throw new LlmUnavailableError(
        error instanceof Error ? error.message : 'LLM stream failed',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private endpoint(config?: LlmConfig): string {
    const baseUrl = (
      config?.baseUrl ??
      process.env.LLM_BASE_URL ??
      'http://localhost:11434/v1'
    ).replace(/\/$/, '');
    return `${baseUrl}/chat/completions`;
  }

  private model(config?: LlmConfig): string {
    return config?.model ?? process.env.LLM_MODEL ?? 'llama3.2';
  }

  private headers(): Record<string, string> {
    const apiKey = process.env.LLM_API_KEY;

    return {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    };
  }
}
