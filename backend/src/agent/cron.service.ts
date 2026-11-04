import { Injectable } from '@nestjs/common';
import { nextOccurrence } from '../activities/recurrence';
import { ApiError } from '../common/api-error';
import { LeadsService } from '../leads/leads.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { Actor } from '../policy/policy';
import { SettingsService } from '../settings/settings.service';
import { AgentProposalsService, ProposalEvent } from './agent-proposals.service';
import {
  CronEntity,
  CronParseError,
  ParsedCronCommand,
  parseCronCommand,
} from './cron-command';

export interface CronTarget {
  entity: CronEntity;
  id: string;
  name: string;
}

export interface CronIntent {
  raw: string;
  recurrence: ParsedCronCommand['recurrence'] & { timezone: string };
  subject: string;
  target: CronTarget;
}

interface Candidate extends CronTarget {
  updated_at: Date;
}

@Injectable()
export class CronService {
  constructor(
    private readonly settings: SettingsService,
    private readonly leads: LeadsService,
    private readonly opportunities: OpportunitiesService,
    private readonly proposals: AgentProposalsService,
  ) {}

  async prepare(
    actor: Actor,
    args: string,
    rawMessage = args,
  ): Promise<CronIntent> {
    let parsed: ParsedCronCommand;

    try {
      parsed = parseCronCommand(args);
    } catch (error) {
      if (error instanceof CronParseError) {
        throw new ApiError(400, 'validation_error', error.message, {
          args: error.message,
        });
      }

      throw error;
    }

    const org = await this.settings.get();
    const target = await this.resolveTarget(actor, parsed);

    return {
      raw: rawMessage,
      recurrence: {
        ...parsed.recurrence,
        timezone: org.timezone,
      },
      subject: parsed.subject,
      target,
    };
  }

  async propose(actor: Actor, intent: CronIntent): Promise<ProposalEvent> {
    const startAt = nextOccurrence(intent.recurrence, new Date());
    const dueAt = startAt.toISOString();
    const payload = {
      type: 'task',
      subject: intent.subject,
      due_at: dueAt,
      related_type: intent.target.entity,
      related_id: intent.target.id,
      recurrence: intent.recurrence,
    };

    return this.proposals.create(actor, {
      prompt: intent.raw,
      op: 'create',
      entity: 'activity',
      recordId: null,
      recordName: intent.subject,
      before: null,
      after: {
        type: 'task',
        subject: intent.subject,
        due_at: dueAt,
        recurrence: intent.recurrence,
        related: intent.target.name,
      },
      payload,
      expectedUpdatedAt: null,
    });
  }

  private async resolveTarget(
    actor: Actor,
    parsed: ParsedCronCommand,
  ): Promise<CronTarget> {
    const candidates: Candidate[] = [];

    if (!parsed.entity || parsed.entity === 'lead') {
      const leads = await this.leads.list(actor, {
        search: parsed.recordSearch,
        limit: '5',
      });

      candidates.push(
        ...leads.items.map((lead) => ({
          entity: 'lead' as const,
          id: lead.id,
          name: `${lead.first_name} ${lead.last_name}`,
          updated_at: lead.updated_at,
        })),
      );
    }

    if (!parsed.entity || parsed.entity === 'opportunity') {
      const opportunities = await this.opportunities.list(actor, {
        search: parsed.recordSearch,
        limit: '5',
      });

      candidates.push(
        ...opportunities.items.map((opportunity) => ({
          entity: 'opportunity' as const,
          id: opportunity.id,
          name: opportunity.title,
          updated_at: opportunity.updated_at,
        })),
      );
    }

    if (candidates.length === 0) {
      throw new ApiError(
        400,
        'validation_error',
        `No lead or deal matched “${parsed.recordSearch}”`,
        { args: `No lead or deal matched “${parsed.recordSearch}”` },
      );
    }

    if (candidates.length > 1) {
      throw new ApiError(
        400,
        'validation_error',
        `More than one record matched “${parsed.recordSearch}”; use a more specific lead or deal name.`,
        {
          args: `More than one record matched “${parsed.recordSearch}”; use a more specific lead or deal name.`,
        },
      );
    }

    return candidates[0];
  }
}
