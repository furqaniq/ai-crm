import { Inject, Injectable } from '@nestjs/common';
import { AiInteractionsService } from '../ai/ai-interactions.service';
import { ApiError } from '../common/api-error';
import { LeadsService } from '../leads/leads.service';
import {
  buildEnrichmentPrompt,
  ENRICHMENT_FIELDS,
  EnrichmentField,
  EnrichmentLead,
  EnrichmentParseError,
  parseSuggestions,
} from './lead-enrichment';
import { LLM_CLIENT, LlmClient } from '../llm/llm';

@Injectable()
export class EnrichmentService {
  constructor(
    private readonly leads: LeadsService,
    private readonly interactions: AiInteractionsService,
    @Inject(LLM_CLIENT) private readonly llm: LlmClient,
  ) {}

  async suggest(actorId: string, role: string, id: string) {
    const actor = actorOf(actorId, role);
    const { lead } = await this.leads.detail(actor, id);
    const prompt = buildEnrichmentPrompt(toEnrichmentLead(lead));
    const userPrompt = prompt.user;
    let raw: string;

    try {
      raw = await this.llm.complete([
        { role: 'system', content: prompt.system },
        { role: 'user', content: userPrompt },
      ]);
    } catch {
      await this.logFailure(actorId, userPrompt, id, 'llm_unavailable');
      throw new ApiError(
        502,
        'llm_unavailable',
        'The AI model is unavailable. Check the LLM configuration.',
      );
    }

    let suggestions;

    try {
      suggestions = parseSuggestions(raw, toEnrichmentLead(lead));
    } catch (error) {
      if (error instanceof EnrichmentParseError) {
        await this.logFailure(actorId, userPrompt, id, 'llm_invalid_response');
        throw new ApiError(
          502,
          'llm_invalid_response',
          'The AI model returned an unreadable response.',
        );
      }
      throw error;
    }

    const interactionId = await this.interactions.log({
      actorId,
      kind: 'enrichment_request',
      prompt: userPrompt,
      response: { suggestions },
      action: 'suggested',
      relatedType: 'lead',
      relatedId: id,
    });

    return { suggestions, interactionId };
  }

  async accept(
    actorId: string,
    role: string,
    id: string,
    body: Record<string, unknown>,
  ) {
    const field = body.field;

    if (
      typeof field !== 'string' ||
      !(field in ENRICHMENT_FIELDS)
    ) {
      throw new ApiError(400, 'validation_error', 'Validation failed', {
        field: 'Field is not enrichable',
      });
    }

    const value = body.value;

    if (typeof value !== 'string' || !value.trim()) {
      throw new ApiError(400, 'validation_error', 'Validation failed', {
        value: 'A value is required',
      });
    }

    const result = await this.leads.update(
      actorOf(actorId, role),
      id,
      { [field]: value.trim() },
    );

    const interactionId = await this.interactions.log({
      actorId,
      kind: 'enrichment_accept',
      prompt: `Accept enrichment suggestion: ${JSON.stringify({
        field,
        value: value.trim(),
      })}`,
      response: { field, value: value.trim() },
      action: 'accepted',
      relatedType: 'lead',
      relatedId: id,
    });

    return { ...result, interactionId };
  }

  private async logFailure(
    actorId: string,
    prompt: string,
    id: string,
    code: string,
  ) {
    await this.interactions.log({
      actorId,
      kind: 'enrichment_request',
      prompt,
      response: { error: code },
      action: 'failed',
      relatedType: 'lead',
      relatedId: id,
    });
  }
}

function actorOf(id: string, role: string) {
  return { id, role: role as 'admin' | 'manager' | 'rep' };
}

function toEnrichmentLead(lead: {
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  company_domain: string | null;
  industry: string | null;
  company_size: string | null;
  notes: string | null;
}): EnrichmentLead {
  return {
    first_name: lead.first_name,
    last_name: lead.last_name,
    company: lead.company,
    email: lead.email,
    phone: lead.phone,
    company_domain: lead.company_domain,
    industry: lead.industry,
    company_size: lead.company_size,
    notes: lead.notes,
  };
}
