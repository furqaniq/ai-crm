import { Injectable } from '@nestjs/common';
import { LlmClient, LlmMessage, LlmUnavailableError } from './llm';

const TIMEOUT_MS = 30_000;

@Injectable()
export class OpenAiCompatibleClient implements LlmClient {
  async complete(messages: LlmMessage[]): Promise<string> {
    const baseUrl = (process.env.LLM_BASE_URL ?? 'http://localhost:11434/v1').replace(
      /\/$/,
      '',
    );
    const model = process.env.LLM_MODEL ?? 'llama3.2';
    const apiKey = process.env.LLM_API_KEY;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model,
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
}
