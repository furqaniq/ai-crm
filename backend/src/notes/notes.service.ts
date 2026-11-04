import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { Actor, canViewRecord } from '../policy/policy';

export interface NoteAuthor {
  id: string;
  name: string;
  email: string;
}

export interface Note {
  id: string;
  body: string;
  related_type: string;
  related_id: string;
  author_id: string | null;
  created_at: Date;
  updated_at: Date;
  author: NoteAuthor | null;
}

interface NoteRow extends Omit<Note, 'author'> {
  author_name: string | null;
  author_email: string | null;
}

const RELATED_TYPES = new Set(['lead', 'opportunity']);
const MAX_BODY = 10_000;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECT = `
  SELECT n.*, u.name AS author_name, u.email AS author_email
  FROM notes n
  LEFT JOIN users u ON u.id = n.author_id
`;

@Injectable()
export class NotesService {
  constructor(private readonly db: DatabaseService) {}

  async list(actor: Actor, query: Record<string, unknown>) {
    const relatedType = this.relatedType(query.related_type);
    const relatedId = this.relatedId(query.related_id);
    await this.assertParent(actor, relatedType, relatedId);

    const limit = clamp(Math.trunc(Number(query.limit) || 25), 1, 100);
    const offset = Math.max(0, Math.trunc(Number(query.offset) || 0));
    const [rows, total] = await Promise.all([
      this.db.query<NoteRow>(
        `${SELECT}
         WHERE n.related_type = $1 AND n.related_id = $2
         ORDER BY n.created_at DESC, n.id DESC
         LIMIT $3 OFFSET $4`,
        [relatedType, relatedId, limit, offset],
      ),
      this.db.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM notes
         WHERE related_type = $1 AND related_id = $2`,
        [relatedType, relatedId],
      ),
    ]);

    return {
      items: rows.rows.map(toNote),
      total: total.rows[0].count,
      limit,
      offset,
    };
  }

  async create(actor: Actor, body: Record<string, unknown>) {
    const fields: ErrorFields = {};
    const text = typeof body.body === 'string' ? body.body.trim() : '';

    if (!text) {
      fields.body = 'A note is required';
    } else if (text.length > MAX_BODY) {
      fields.body = `Notes are limited to ${MAX_BODY} characters`;
    }

    const relatedType =
      typeof body.related_type === 'string' &&
      RELATED_TYPES.has(body.related_type)
        ? body.related_type
        : '';
    const relatedId =
      typeof body.related_id === 'string' ? body.related_id.trim() : '';

    if (!relatedType) {
      fields.related_type = 'Related type must be lead or opportunity';
    }

    if (!UUID.test(relatedId)) {
      fields.related_id = 'Related record must be a valid id';
    }

    if (Object.keys(fields).length > 0) {
      throw validation(fields);
    }

    await this.assertParent(actor, relatedType, relatedId);

    const result = await this.db.query<{ id: string }>(
      `INSERT INTO notes (body, related_type, related_id, author_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [text, relatedType, relatedId, actor.id],
    );
    const note = await this.findRow(result.rows[0].id);

    if (!note) {
      throw new Error('The note could not be loaded');
    }

    return { note: toNote(note) };
  }

  private relatedType(value: unknown): string {
    if (typeof value !== 'string' || !RELATED_TYPES.has(value)) {
      throw validation({
        related_type: 'Related type must be lead or opportunity',
      });
    }

    return value;
  }

  private relatedId(value: unknown): string {
    if (typeof value !== 'string' || !UUID.test(value.trim())) {
      throw validation({ related_id: 'Related record must be a valid id' });
    }

    return value.trim();
  }

  private async assertParent(
    actor: Actor,
    relatedType: string,
    relatedId: string,
  ): Promise<void> {
    const table = relatedType === 'lead' ? 'leads' : 'opportunities';
    const result = await this.db.query<{ owner_id: string | null }>(
      `SELECT owner_id FROM ${table} WHERE id = $1`,
      [relatedId],
    );
    const parent = result.rows[0];

    if (
      !parent ||
      !canViewRecord(actor, {
        type: relatedType as 'lead' | 'opportunity',
        ownerId: parent.owner_id,
      })
    ) {
      throw new ApiError(
        404,
        'not_found',
        'Note or related record not found',
      );
    }
  }

  private async findRow(id: string): Promise<NoteRow | null> {
    const result = await this.db.query<NoteRow>(
      `${SELECT} WHERE n.id = $1`,
      [id],
    );

    return result.rows[0] ?? null;
  }
}

function toNote(row: NoteRow): Note {
  return {
    id: row.id,
    body: row.body,
    related_type: row.related_type,
    related_id: row.related_id,
    author_id: row.author_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    author:
      row.author_id && row.author_name
        ? {
            id: row.author_id,
            name: row.author_name,
            email: row.author_email ?? '',
          }
        : null,
  };
}

function validation(fields: ErrorFields): ApiError {
  return new ApiError(400, 'validation_error', 'Validation failed', fields);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
