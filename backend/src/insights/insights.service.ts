import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { Actor } from '../policy/policy';
import { SettingsService } from '../settings/settings.service';
import {
  deriveInsights,
  InsightLead,
  InsightOpportunity,
} from './rules';

interface OpportunityRow {
  id: string;
  title: string;
  value: string;
  stage_id: string;
  stage_name: string;
  created_at: Date;
  updated_at: Date;
  last_activity_at: Date | null;
}

interface InsightRow {
  id: string;
  type: string;
  message: string;
  severity: string;
  related_type: string;
  related_id: string;
  related_at: Date;
  generated_at: Date;
}

@Injectable()
export class InsightsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly settings: SettingsService,
  ) {}

  async list(actor: Actor) {
    const now = new Date();
    const scope = actor.role === 'rep' ? actor.id : null;
    const [settings, leads, opportunities] = await Promise.all([
      this.settings.get(),
      this.db.query<InsightLead>(
        `SELECT id, first_name, last_name, owner_id, status, created_at
         FROM leads
         WHERE archived_at IS NULL
           AND ($1::uuid IS NULL OR owner_id = $1)
         ORDER BY created_at DESC`,
        [scope],
      ),
      this.db.query<OpportunityRow>(
        `SELECT o.id, o.title, o.value, o.stage_id,
                s.name AS stage_name, o.created_at, o.updated_at,
                (SELECT max(a.created_at)
                 FROM activities a
                 WHERE a.related_type = 'opportunity'
                   AND a.related_id = o.id) AS last_activity_at
         FROM opportunities o
         JOIN stages s ON s.id = o.stage_id
         WHERE o.status = 'open'
           AND ($1::uuid IS NULL OR o.owner_id = $1)
         ORDER BY o.updated_at DESC`,
        [scope],
      ),
    ]);

    const derived = deriveInsights({
      now,
      leads: leads.rows,
      opportunities: opportunities.rows.map((row) => ({
        ...row,
        value: Number(row.value),
      })),
      currency: settings.currency,
    });
    const batchId = randomUUID();

    if (derived.length > 0) {
      await this.db.transaction(async (client) => {
        for (const insight of derived) {
          await client.query(
            `INSERT INTO ai_insights (
               type, message, severity, related_type, related_id,
               related_at, batch_id, generated_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (type, related_type, related_id)
             DO UPDATE SET
               message = EXCLUDED.message,
               severity = EXCLUDED.severity,
               related_at = EXCLUDED.related_at,
               batch_id = EXCLUDED.batch_id,
               generated_at = EXCLUDED.generated_at`,
            [
              insight.type,
              insight.message,
              insight.severity,
              insight.related_type,
              insight.related_id,
              insight.related_at,
              batchId,
              now,
            ],
          );
        }
      });
    }

    const rows =
      derived.length > 0
        ? await this.db.query<InsightRow>(
            `SELECT id, type, message, severity, related_type, related_id,
                    related_at, generated_at
             FROM ai_insights
             WHERE batch_id = $1
             ORDER BY
               CASE severity
                 WHEN 'critical' THEN 0
                 WHEN 'warning' THEN 1
                 ELSE 2
               END,
               related_at DESC,
               id ASC`,
            [batchId],
          )
        : { rows: [] as InsightRow[] };

    return {
      items: rows.rows,
      generated_at: now.toISOString(),
    };
  }
}
