import { Module } from '@nestjs/common';
import { LLM_CLIENT } from './llm';
import { OpenAiCompatibleClient } from './openai-llm.client';

@Module({
  providers: [{ provide: LLM_CLIENT, useClass: OpenAiCompatibleClient }],
  exports: [LLM_CLIENT],
})
export class LlmModule {}
