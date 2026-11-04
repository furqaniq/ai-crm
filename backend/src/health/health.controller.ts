import { Controller, Get } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Controller('health')
export class HealthController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  async check() {
    let db: 'up' | 'down' = 'up';

    try {
      await this.db.query('SELECT 1');
    } catch {
      db = 'down';
    }

    return {
      status: 'ok',
      db,
      llm: this.llmConfigured() ? 'configured' : 'unconfigured',
    };
  }

  private llmConfigured(): boolean {
    return Boolean(process.env.LLM_BASE_URL && process.env.LLM_MODEL);
  }
}
