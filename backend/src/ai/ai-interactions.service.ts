import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface InteractionInput {
  actorId: string;
  kind: string;
  prompt: string;
  response: unknown;
  action: string | null;
  relatedType: string;
  relatedId: string | null;
}

@Injectable()
export class AiInteractionsService {
  constructor(private readonly db: DatabaseService) {}

  async log(input: InteractionInput): Promise<string> {
    const result = await this.db.query<{ id: string }>(
      `INSERT INTO ai_interactions
         (user_id, kind, prompt, response, action_taken, related_type, related_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        input.actorId,
        input.kind,
        input.prompt,
        input.response === null ? null : JSON.stringify(input.response),
        input.action,
        input.relatedType,
        input.relatedId,
      ],
    );

    return result.rows[0].id;
  }
}
