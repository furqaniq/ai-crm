export interface LlmProvider {
  id: string;
  label: string;
  base_url: string;
  model: string;
}

export interface PublicLlmProvider {
  id: string;
  label: string;
  model: string;
}

export function parseLlmProviders(
  raw = process.env.LLM_PROVIDERS,
): LlmProvider[] {
  if (!raw) {
    return [];
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  const providers: LlmProvider[] = [];
  const seen = new Set<string>();

  for (const entry of parsed) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }

    const candidate = entry as Record<string, unknown>;
    const id = text(candidate.id);
    const label = text(candidate.label);
    const baseUrl = text(candidate.base_url)?.replace(/\/$/, '');
    const model = text(candidate.model);

    if (
      !id ||
      !baseUrl ||
      !model ||
      !/^https?:\/\//i.test(baseUrl) ||
      seen.has(id)
    ) {
      continue;
    }

    seen.add(id);
    providers.push({
      id,
      label: label ?? id,
      base_url: baseUrl,
      model,
    });
  }

  return providers;
}

export function publicLlmProviders(providers: LlmProvider[]): PublicLlmProvider[] {
  return providers.map(({ id, label, model }) => ({ id, label, model }));
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim()
    ? value.trim()
    : undefined;
}
