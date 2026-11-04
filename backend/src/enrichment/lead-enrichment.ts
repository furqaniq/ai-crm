export const ENRICHMENT_FIELDS = {
  company_domain: 'Company domain',
  phone: 'Phone',
  industry: 'Industry',
  company_size: 'Company size',
} as const;

export type EnrichmentField = keyof typeof ENRICHMENT_FIELDS;
export type EnrichmentConfidence = 'low' | 'medium' | 'high';

export interface EnrichmentLead {
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  company_domain: string | null;
  industry: string | null;
  company_size: string | null;
  notes: string | null;
}

export interface EnrichmentSuggestion {
  field: EnrichmentField;
  label: string;
  current: string | null;
  value: string;
  confidence: EnrichmentConfidence;
  reason: string;
}

export class EnrichmentParseError extends Error {}

const CONFIDENCES = new Set(['low', 'medium', 'high']);
const MISSING_ONLY = new Set<EnrichmentField>(['industry', 'company_size']);
const MAX_SUGGESTIONS = 5;

export function parseSuggestions(
  raw: string,
  lead: EnrichmentLead,
): EnrichmentSuggestion[] {
  let parsed: unknown;

  try {
    parsed = JSON.parse(stripFence(raw));
  } catch {
    throw new EnrichmentParseError('The model did not return valid JSON');
  }

  const candidates = Array.isArray(parsed)
    ? parsed
    : isObject(parsed) && Array.isArray(parsed.suggestions)
      ? parsed.suggestions
      : null;

  if (!candidates) {
    throw new EnrichmentParseError('The model did not return suggestions');
  }

  const suggestions: EnrichmentSuggestion[] = [];
  const seen = new Set<EnrichmentField>();

  for (const candidate of candidates) {
    if (suggestions.length >= MAX_SUGGESTIONS) {
      break;
    }
    if (!isObject(candidate) || typeof candidate.field !== 'string') {
      continue;
    }
    if (!(candidate.field in ENRICHMENT_FIELDS)) {
      continue;
    }

    const field = candidate.field as EnrichmentField;

    if (seen.has(field) || typeof candidate.value !== 'string') {
      continue;
    }

    const value = candidate.value.trim();

    if (!value) {
      continue;
    }

    const current = currentValue(lead, field);

    if (MISSING_ONLY.has(field) && current !== null) {
      continue;
    }

    if (current !== null && sameValue(field, current, value)) {
      continue;
    }

    const confidence = CONFIDENCES.has(String(candidate.confidence))
      ? (candidate.confidence as EnrichmentConfidence)
      : 'low';
    const reason =
      typeof candidate.reason === 'string' && candidate.reason.trim()
        ? candidate.reason.trim()
        : `Suggested ${ENRICHMENT_FIELDS[field].toLowerCase()}`;

    seen.add(field);
    suggestions.push({
      field,
      label: ENRICHMENT_FIELDS[field],
      current,
      value,
      confidence,
      reason,
    });
  }

  return suggestions;
}

export function buildEnrichmentPrompt(lead: EnrichmentLead): {
  system: string;
  user: string;
} {
  return {
    system: [
      'You enrich CRM lead records.',
      'Return JSON only, shaped as {"suggestions":[{"field","value","confidence","reason"}]}.',
      'confidence must be low, medium, or high.',
      'Never invent facts; only use the supplied lead data.',
    ].join(' '),
    user: [
      'Suggest enrichment values for this lead.',
      'Allowed fields: company_domain, phone, industry, company_size.',
      'Suggest industry and company_size only when they are missing.',
      'For phone, only normalize the existing number; never invent a new number.',
      'Skip fields that already have the correct value.',
      `Lead: ${JSON.stringify(lead)}`,
    ].join('\n'),
  };
}

function stripFence(raw: string): string {
  const trimmed = raw.trim();
  const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return match ? match[1] : trimmed;
}

function currentValue(
  lead: EnrichmentLead,
  field: EnrichmentField,
): string | null {
  const value = lead[field];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function sameValue(
  _field: EnrichmentField,
  current: string,
  next: string,
): boolean {
  return current.trim().toLowerCase() === next.trim().toLowerCase();
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
