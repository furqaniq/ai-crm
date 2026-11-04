import { Injectable } from '@nestjs/common';
import { ApiError, ErrorFields } from '../common/api-error';
import { DatabaseService } from '../database/database.service';

export interface Stage {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  probability: number;
  created_at: Date;
  updated_at: Date;
}

interface PipelineRow {
  id: string;
  name: string;
  is_default: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Pipeline extends PipelineRow {
  stages: Stage[];
}

interface StageInput {
  name: string;
  probability: number;
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PipelinesService {
  constructor(private readonly db: DatabaseService) {}

  async list(query: Record<string, unknown> = {}) {
    const limit = clamp(Math.trunc(Number(query.limit) || 25), 1, 100);
    const offset = Math.max(0, Math.trunc(Number(query.offset) || 0));

    const [rows, total] = await Promise.all([
      this.db.query<PipelineRow>(
        `SELECT id, name, is_default, created_at, updated_at
         FROM pipelines
         ORDER BY is_default DESC, name ASC
         LIMIT $1 OFFSET $2`,
        [limit, offset],
      ),
      this.db.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM pipelines',
      ),
    ]);

    return {
      items: await this.withStages(rows.rows),
      total: total.rows[0].count,
      limit,
      offset,
    };
  }

  async detail(id: string) {
    const pipeline = await this.findPipeline(id);

    if (!pipeline) {
      throw notFound();
    }

    return { pipeline: await this.withStages([pipeline]).then((items) => items[0]) };
  }

  async create(body: Record<string, unknown>) {
    const fields: ErrorFields = {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const stages: StageInput[] = [];

    if (!name) {
      fields.name = 'Pipeline name is required';
    }

    if ('is_default' in body && typeof body.is_default !== 'boolean') {
      fields.is_default = 'Default must be true or false';
    }

    if (!Array.isArray(body.stages) || body.stages.length === 0) {
      fields.stages = 'At least one stage is required';
    } else {
      const seen = new Set<string>();

      for (const value of body.stages) {
        if (typeof value !== 'object' || value === null) {
          fields.stages = 'Each stage needs a name';
          break;
        }

        const stage = value as Record<string, unknown>;
        const stageName =
          typeof stage.name === 'string' ? stage.name.trim() : '';

        if (!stageName) {
          fields.stages = 'Each stage needs a name';
          break;
        }

        const probability =
          stage.probability === undefined ? 0 : stage.probability;

        if (!validProbability(probability)) {
          fields.stages = 'Stage probabilities must be integers from 0 to 100';
          break;
        }

        if (seen.has(stageName.toLowerCase())) {
          fields.stages = 'Stage names must be unique within a pipeline';
          break;
        }

        seen.add(stageName.toLowerCase());
        stages.push({ name: stageName, probability: probability as number });
      }
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    const existing = await this.db.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM pipelines',
    );
    const makeDefault =
      body.is_default === true || existing.rows[0].count === 0;

    try {
      const id = await this.db.transaction(async (client) => {
        if (makeDefault) {
          await client.query(
            'UPDATE pipelines SET is_default = false WHERE is_default',
          );
        }

        const inserted = await client.query<{ id: string }>(
          `INSERT INTO pipelines (name, is_default)
           VALUES ($1, $2)
           RETURNING id`,
          [name, makeDefault],
        );

        for (const [index, stage] of stages.entries()) {
          await client.query(
            `INSERT INTO stages (pipeline_id, name, position, probability)
             VALUES ($1, $2, $3, $4)`,
            [inserted.rows[0].id, stage.name, index + 1, stage.probability],
          );
        }

        return inserted.rows[0].id;
      });

      return { pipeline: (await this.detail(id)).pipeline };
    } catch (error) {
      throw translateUnique(error);
    }
  }

  async update(id: string, body: Record<string, unknown>) {
    const pipeline = await this.findPipeline(id);

    if (!pipeline) {
      throw notFound();
    }

    const fields: ErrorFields = {};
    const changes: { name?: string; is_default?: boolean } = {};

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';

      if (!name) {
        fields.name = 'Pipeline name is required';
      } else {
        changes.name = name;
      }
    }

    if ('is_default' in body) {
      if (typeof body.is_default !== 'boolean') {
        fields.is_default = 'Default must be true or false';
      } else {
        changes.is_default = body.is_default;
      }
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    if (pipeline.is_default && changes.is_default === false) {
      throw new ApiError(
        409,
        'default_required',
        'Choose another default pipeline before unsetting this one',
      );
    }

    const promote = changes.is_default === true && !pipeline.is_default;

    try {
      await this.db.transaction(async (client) => {
        if (promote) {
          await client.query(
            'UPDATE pipelines SET is_default = false WHERE is_default',
          );
        }

        const sets: string[] = [];
        const values: unknown[] = [];

        if (changes.name !== undefined) {
          values.push(changes.name);
          sets.push(`name = $${values.length}`);
        }

        if (changes.is_default !== undefined && (promote || !pipeline.is_default)) {
          values.push(changes.is_default);
          sets.push(`is_default = $${values.length}`);
        }

        if (sets.length === 0) {
          return;
        }

        values.push(id);
        sets.push('updated_at = now()');

        await client.query(
          `UPDATE pipelines SET ${sets.join(', ')} WHERE id = $${values.length}`,
          values,
        );
      });
    } catch (error) {
      throw translateUnique(error);
    }

    return this.detail(id);
  }

  async remove(id: string) {
    const pipeline = await this.findPipeline(id);

    if (!pipeline) {
      throw notFound();
    }

    if (pipeline.is_default) {
      throw new ApiError(
        409,
        'default_pipeline',
        'The default pipeline cannot be deleted',
      );
    }

    const table = await this.db.query<{ table: string | null }>(
      "SELECT to_regclass('public.opportunities') AS table",
    );

    if (table.rows[0].table) {
      const linked = await this.db.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM opportunities WHERE pipeline_id = $1',
        [id],
      );

      if (linked.rows[0].count > 0) {
        throw new ApiError(
          409,
          'pipeline_in_use',
          'Move this pipeline’s opportunities before deleting it',
        );
      }
    }

    await this.db.query('DELETE FROM pipelines WHERE id = $1', [id]);

    return { ok: true as const };
  }

  async addStage(pipelineId: string, body: Record<string, unknown>) {
    const pipeline = await this.findPipeline(pipelineId);

    if (!pipeline) {
      throw notFound();
    }

    const fields: ErrorFields = {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const probability = body.probability === undefined ? 0 : body.probability;

    if (!name) {
      fields.name = 'Stage name is required';
    }
    if (!validProbability(probability)) {
      fields.probability = 'Probability must be an integer from 0 to 100';
    }
    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    try {
      const result = await this.db.query<Stage>(
        `INSERT INTO stages (pipeline_id, name, position, probability)
         SELECT $1, $2, COALESCE(MAX(position), 0) + 1, $3
         FROM stages
         WHERE pipeline_id = $1
         RETURNING *`,
        [pipelineId, name, probability],
      );

      return { stage: result.rows[0] };
    } catch (error) {
      throw translateUnique(error);
    }
  }

  async updateStage(
    pipelineId: string,
    stageId: string,
    body: Record<string, unknown>,
  ) {
    const pipeline = await this.findPipeline(pipelineId);

    if (!pipeline) {
      throw notFound();
    }

    const stage = await this.findStage(pipelineId, stageId);

    if (!stage) {
      throw new ApiError(404, 'not_found', 'Stage not found');
    }

    const fields: ErrorFields = {};
    const changes: { name?: string; probability?: number } = {};

    if ('position' in body) {
      fields.position = 'Use the stage reorder endpoint to change positions';
    }

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';

      if (!name) {
        fields.name = 'Stage name is required';
      } else {
        changes.name = name;
      }
    }

    if ('probability' in body) {
      if (!validProbability(body.probability)) {
        fields.probability = 'Probability must be an integer from 0 to 100';
      } else {
        changes.probability = body.probability as number;
      }
    }

    if (Object.keys(fields).length > 0) {
      throw new ApiError(400, 'validation_error', 'Validation failed', fields);
    }

    const sets: string[] = [];
    const values: unknown[] = [];

    if (changes.name !== undefined) {
      values.push(changes.name);
      sets.push(`name = $${values.length}`);
    }

    if (changes.probability !== undefined) {
      values.push(changes.probability);
      sets.push(`probability = $${values.length}`);
    }

    if (sets.length === 0) {
      return { stage };
    }

    values.push(stage.id);
    sets.push('updated_at = now()');

    try {
      const result = await this.db.query<Stage>(
        `UPDATE stages SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`,
        values,
      );

      return { stage: result.rows[0] };
    } catch (error) {
      throw translateUnique(error);
    }
  }

  async reorderStages(pipelineId: string, body: Record<string, unknown>) {
    const pipeline = await this.findPipeline(pipelineId);

    if (!pipeline) {
      throw notFound();
    }

    const stageIds = body.stage_ids;

    if (
      !Array.isArray(stageIds) ||
      stageIds.length === 0 ||
      !stageIds.every((id) => typeof id === 'string' && UUID.test(id))
    ) {
      throw invalidOrdering();
    }

    const unique = new Set(stageIds);

    if (unique.size !== stageIds.length) {
      throw invalidOrdering();
    }

    const current = await this.db.query<{ id: string }>(
      'SELECT id FROM stages WHERE pipeline_id = $1',
      [pipelineId],
    );

    if (
      current.rows.length !== stageIds.length ||
      current.rows.some((stage) => !unique.has(stage.id))
    ) {
      throw invalidOrdering();
    }

    await this.db.transaction(async (client) => {
      await client.query(
        `UPDATE stages AS stage
         SET position = ordered.position, updated_at = now()
         FROM unnest($2::uuid[]) WITH ORDINALITY AS ordered(id, position)
         WHERE stage.id = ordered.id AND stage.pipeline_id = $1`,
        [pipelineId, stageIds],
      );
    });

    return this.detail(pipelineId);
  }

  private async findPipeline(id: string): Promise<PipelineRow | null> {
    if (!UUID.test(id)) {
      return null;
    }

    const result = await this.db.query<PipelineRow>(
      `SELECT id, name, is_default, created_at, updated_at
       FROM pipelines
       WHERE id = $1`,
      [id],
    );

    return result.rows[0] ?? null;
  }

  private async findStage(
    pipelineId: string,
    stageId: string,
  ): Promise<Stage | null> {
    if (!UUID.test(stageId)) {
      return null;
    }

    const result = await this.db.query<Stage>(
      'SELECT * FROM stages WHERE id = $1 AND pipeline_id = $2',
      [stageId, pipelineId],
    );

    return result.rows[0] ?? null;
  }

  private async withStages(rows: PipelineRow[]): Promise<Pipeline[]> {
    if (rows.length === 0) {
      return [];
    }

    const stages = await this.db.query<Stage>(
      `SELECT * FROM stages
       WHERE pipeline_id = ANY($1::uuid[])
       ORDER BY pipeline_id, position`,
      [rows.map((row) => row.id)],
    );
    const byPipeline = new Map<string, Stage[]>();

    for (const stage of stages.rows) {
      const list = byPipeline.get(stage.pipeline_id) ?? [];
      list.push(stage);
      byPipeline.set(stage.pipeline_id, list);
    }

    return rows.map((row) => ({
      ...row,
      stages: byPipeline.get(row.id) ?? [],
    }));
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function validProbability(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 100
  );
}

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'Pipeline not found');
}

function invalidOrdering(): ApiError {
  return new ApiError(
    400,
    'validation_error',
    'Validation failed',
    { stage_ids: 'Provide every stage exactly once, in the new order' },
  );
}

function translateUnique(error: unknown): ApiError | unknown {
  if (typeof error !== 'object' || error === null) {
    return error;
  }

  const candidate = error as { code?: string; constraint?: string };

  if (candidate.code !== '23505') {
    return error;
  }

  const constraint = candidate.constraint ?? '';

  if (constraint.includes('stages_name')) {
    return new ApiError(
      409,
      'stage_name_taken',
      'Stage names must be unique within a pipeline',
    );
  }

  if (constraint.includes('pipelines_name')) {
    return new ApiError(409, 'pipeline_name_taken', 'That pipeline name is taken');
  }

  if (constraint.includes('single_default')) {
    return new ApiError(
      409,
      'default_conflict',
      'Another pipeline was made the default',
    );
  }

  return error;
}
