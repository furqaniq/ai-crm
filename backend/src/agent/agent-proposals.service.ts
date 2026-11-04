import { Injectable } from '@nestjs/common';
import { ActivitiesService } from '../activities/activities.service';
import { AiInteractionsService } from '../ai/ai-interactions.service';
import { BookingsService } from '../bookings/bookings.service';
import { ApiError } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { LeadsService } from '../leads/leads.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { Actor } from '../policy/policy';

export type ProposalOp = 'create' | 'update' | 'move_stage';
export type ProposalEntity = 'lead' | 'opportunity' | 'activity' | 'booking';

export interface ProposalDraft {
  prompt: string;
  op: ProposalOp;
  entity: ProposalEntity;
  recordId: string | null;
  recordName: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  payload: Record<string, unknown>;
  expectedUpdatedAt: Date | null;
}

export interface ProposalEvent {
  id: string;
  op: ProposalOp;
  entity: ProposalEntity;
  record_id: string | null;
  record_name: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  created_at: Date;
  expires_at: Date;
  expected_updated_at: Date | null;
  status: string;
}

interface ProposalRow {
  id: string;
  user_id: string;
  prompt: string;
  op: ProposalOp;
  entity: ProposalEntity;
  record_id: string | null;
  record_name: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
  payload: Record<string, unknown>;
  expected_updated_at: Date | null;
  status: string;
  apply_result: Record<string, unknown> | null;
  resolved_interaction_id: string | null;
  created_at: Date;
  expires_at: Date;
  resolved_at: Date | null;
}

const PROPOSAL_TTL = '15 minutes';
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class AgentProposalsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly leads: LeadsService,
    private readonly opportunities: OpportunitiesService,
    private readonly activities: ActivitiesService,
    private readonly bookings: BookingsService,
    private readonly interactions: AiInteractionsService,
  ) {}

  async create(actor: Actor, draft: ProposalDraft): Promise<ProposalEvent> {
    const result = await this.db.query<ProposalRow>(
      `INSERT INTO agent_proposals
         (user_id, prompt, op, entity, record_id, record_name, before, after,
          payload, expected_updated_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
               now() + interval '${PROPOSAL_TTL}')
       RETURNING *`,
      [
        actor.id,
        draft.prompt,
        draft.op,
        draft.entity,
        draft.recordId,
        draft.recordName,
        draft.before === null ? null : JSON.stringify(draft.before),
        JSON.stringify(draft.after),
        JSON.stringify(draft.payload),
        draft.expectedUpdatedAt,
      ],
    );

    return toProposal(result.rows[0]);
  }

  async confirm(actor: Actor, id: string) {
    if (!UUID.test(id)) {
      throw notFound();
    }

    const claimed = await this.db.query<ProposalRow>(
      `UPDATE agent_proposals
       SET status = 'applying'
       WHERE id = $1 AND user_id = $2 AND status = 'pending'
       RETURNING *`,
      [id, actor.id],
    );

    if (claimed.rows[0]) {
      return this.applyClaimed(actor, claimed.rows[0]);
    }

    const existing = await this.findOwned(actor, id);

    if (!existing) {
      throw notFound();
    }

    if (existing.status === 'applied') {
      return {
        already_applied: true,
        proposal: toProposal(existing),
        result: existing.apply_result,
        interaction_id: existing.resolved_interaction_id,
      };
    }

    if (existing.status === 'dismissed') {
      throw new ApiError(
        409,
        'proposal_dismissed',
        'This proposal was dismissed. Nothing was changed.',
      );
    }

    if (existing.status === 'expired' || expired(existing)) {
      await this.expire(existing.id, 'applying');
      throw expiredError();
    }

    throw new ApiError(
      409,
      'proposal_in_progress',
      'This proposal is already being applied.',
    );
  }

  async dismiss(actor: Actor, id: string) {
    if (!UUID.test(id)) {
      throw notFound();
    }

    const dismissed = await this.db.query<ProposalRow>(
      `UPDATE agent_proposals
       SET status = 'dismissed', resolved_at = now()
       WHERE id = $1 AND user_id = $2 AND status = 'pending'
         AND expires_at > now()
       RETURNING *`,
      [id, actor.id],
    );

    if (!dismissed.rows[0]) {
      const existing = await this.findOwned(actor, id);

      if (!existing) {
        throw notFound();
      }

      if (existing.status === 'dismissed') {
        return {
          already_dismissed: true,
          proposal: toProposal(existing),
        };
      }

      if (existing.status === 'applied') {
        throw new ApiError(
          409,
          'proposal_applied',
          'This proposal was already applied.',
        );
      }

      if (existing.status === 'expired' || expired(existing)) {
        await this.expire(existing.id, 'pending');
        throw expiredError();
      }

      throw new ApiError(
        409,
        'proposal_in_progress',
        'This proposal is already being applied.',
      );
    }

    const row = dismissed.rows[0];
    const interactionId = await this.logResolution(
      row,
      'dismissed',
      row.record_id,
      { proposal_id: row.id, op: row.op, entity: row.entity },
    );
    await this.db.query(
      `UPDATE agent_proposals
       SET resolved_interaction_id = $2
       WHERE id = $1`,
      [row.id, interactionId],
    );

    return {
      already_dismissed: false,
      proposal: toProposal({
        ...row,
        resolved_interaction_id: interactionId,
      }),
      interaction_id: interactionId,
    };
  }

  private async applyClaimed(actor: Actor, proposal: ProposalRow) {
    if (expired(proposal)) {
      await this.expire(proposal.id, 'applying');
      throw expiredError();
    }

    if (
      proposal.expected_updated_at &&
      (proposal.entity === 'lead' || proposal.entity === 'opportunity') &&
      proposal.record_id
    ) {
      const current = await this.currentVersion(
        proposal.entity,
        proposal.record_id,
        proposal.expected_updated_at,
      );

      if (!current) {
        await this.expire(proposal.id, 'applying');
        throw expiredError();
      }
    }

    let result: Record<string, unknown>;

    try {
      result = await this.apply(actor, proposal);
    } catch (error) {
      await this.db.query(
        `UPDATE agent_proposals
         SET status = 'pending'
         WHERE id = $1 AND status = 'applying'`,
        [proposal.id],
      );
      throw error;
    }

    const recordId = resultRecordId(proposal, result) ?? proposal.record_id;
    const updated = await this.db.query<ProposalRow>(
      `UPDATE agent_proposals
       SET status = 'applied', record_id = $2, apply_result = $3,
           resolved_at = now()
       WHERE id = $1
       RETURNING *`,
      [proposal.id, recordId, JSON.stringify(result)],
    );
    const row = updated.rows[0];
    const interactionId = await this.logResolution(
      row,
      'applied',
      recordId,
      {
        proposal_id: row.id,
        op: row.op,
        entity: row.entity,
        result,
      },
    );
    await this.db.query(
      `UPDATE agent_proposals
       SET resolved_interaction_id = $2
       WHERE id = $1`,
      [row.id, interactionId],
    );

    return {
      already_applied: false,
      proposal: toProposal({
        ...row,
        resolved_interaction_id: interactionId,
      }),
      result,
      interaction_id: interactionId,
    };
  }

  private async apply(
    actor: Actor,
    proposal: ProposalRow,
  ): Promise<Record<string, unknown>> {
    if (proposal.op === 'create') {
      if (proposal.entity === 'lead') {
        const result = await this.leads.create(actor, proposal.payload);

        if ('duplicate' in result) {
          throw new ApiError(
            409,
            'duplicate_lead',
            'A similar lead already exists. Nothing was created; dismiss this proposal or update the existing lead.',
          );
        }

        return result;
      }

      if (proposal.entity === 'activity') {
        return this.activities.create(actor, proposal.payload);
      }

      if (proposal.entity === 'booking') {
        return this.bookings.create(actor, proposal.payload);
      }
    }

    if (proposal.op === 'update') {
      if (proposal.entity === 'lead' && proposal.record_id) {
        return this.leads.update(actor, proposal.record_id, proposal.payload);
      }

      if (proposal.entity === 'opportunity' && proposal.record_id) {
        return this.opportunities.update(
          actor,
          proposal.record_id,
          proposal.payload,
        );
      }
    }

    if (
      proposal.op === 'move_stage' &&
      proposal.entity === 'opportunity' &&
      proposal.record_id
    ) {
      return this.opportunities.moveStage(actor, proposal.record_id, {
        stage_id: proposal.payload.stage_id,
      });
    }

    throw new ApiError(
      409,
      'proposal_unsupported',
      'This proposal cannot be applied.',
    );
  }

  private async currentVersion(
    entity: 'lead' | 'opportunity',
    recordId: string,
    expected: Date,
  ): Promise<boolean> {
    const table = entity === 'lead' ? 'leads' : 'opportunities';
    const result = await this.db.query<{ same: boolean }>(
      `SELECT date_trunc('milliseconds', updated_at) =
              date_trunc('milliseconds', $2::timestamptz) AS same
       FROM ${table}
       WHERE id = $1`,
      [recordId, expected],
    );

    return Boolean(result.rows[0]?.same);
  }

  private async findOwned(
    actor: Actor,
    id: string,
  ): Promise<ProposalRow | null> {
    const result = await this.db.query<ProposalRow>(
      'SELECT * FROM agent_proposals WHERE id = $1 AND user_id = $2',
      [id, actor.id],
    );

    return result.rows[0] ?? null;
  }

  private async expire(id: string, from: string): Promise<void> {
    await this.db.query(
      `UPDATE agent_proposals
       SET status = 'expired', resolved_at = now()
       WHERE id = $1 AND status = $2`,
      [id, from],
    );
  }

  private logResolution(
    proposal: ProposalRow,
    action: 'applied' | 'dismissed',
    relatedId: string | null,
    response: Record<string, unknown>,
  ): Promise<string> {
    return this.interactions.log({
      actorId: proposal.user_id,
      kind: 'agent_action',
      prompt: proposal.prompt,
      response,
      action,
      relatedType: proposal.entity,
      relatedId,
    });
  }
}

function toProposal(row: ProposalRow): ProposalEvent {
  return {
    id: row.id,
    op: row.op,
    entity: row.entity,
    record_id: row.record_id,
    record_name: row.record_name,
    before: row.before,
    after: row.after,
    created_at: row.created_at,
    expires_at: row.expires_at,
    expected_updated_at: row.expected_updated_at,
    status: row.status,
  };
}

function expired(row: Pick<ProposalRow, 'expires_at'>): boolean {
  return row.expires_at.getTime() <= Date.now();
}

function expiredError(): ApiError {
  return new ApiError(
    409,
    'proposal_expired',
    'This proposal expired or the record changed. Nothing was changed.',
  );
}

function notFound(): ApiError {
  return new ApiError(404, 'not_found', 'Proposal not found');
}

function resultRecordId(
  proposal: ProposalRow,
  result: Record<string, unknown>,
): string | null {
  const entity =
    proposal.entity === 'lead'
      ? result.lead
      : proposal.entity === 'opportunity'
        ? result.opportunity
        : proposal.entity === 'activity'
          ? result.activity
          : result.booking;

  if (typeof entity !== 'object' || entity === null || !('id' in entity)) {
    return null;
  }

  return typeof entity.id === 'string' ? entity.id : null;
}
