import { Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { DatabaseService } from '../database/database.service';
import { LlmConfig, LlmUnavailableError } from '../llm/llm';
import {
  parseLlmProviders,
  publicLlmProviders,
} from '../llm/llm-providers';

const PREFERENCE_KEY = 'llm_provider';

interface PreferenceRow {
  value: unknown;
}

@Injectable()
export class AiModelService {
  constructor(private readonly db: DatabaseService) {}

  async options(userId: string) {
    const providers = parseLlmProviders();
    const selected = await this.selectedProviderId(userId);

    return {
      providers: publicLlmProviders(providers),
      selected: providers.some((provider) => provider.id === selected)
        ? selected
        : null,
    };
  }

  async select(userId: string, body: Record<string, unknown>) {
    const keys = Object.keys(body);

    if (keys.some((key) => key !== 'provider_id')) {
      throw new ApiError(
        400,
        'validation_error',
        'Only a provider_id may be supplied',
        { provider_id: 'Only a provider_id may be supplied' },
      );
    }

    const providerId =
      typeof body.provider_id === 'string' ? body.provider_id.trim() : '';
    const provider = parseLlmProviders().find(
      (entry) => entry.id === providerId,
    );

    if (!provider) {
      throw new ApiError(
        400,
        'validation_error',
        'Choose a provider from the configured allowlist',
        { provider_id: 'Choose a provider from the configured allowlist' },
      );
    }

    await this.db.query(
      `INSERT INTO user_preferences (user_id, key, value)
       VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (user_id, key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [userId, PREFERENCE_KEY, JSON.stringify({ provider_id: provider.id })],
    );

    return this.options(userId);
  }

  async configFor(userId: string): Promise<LlmConfig | undefined> {
    const providerId = await this.selectedProviderId(userId);

    if (!providerId) {
      return undefined;
    }

    const provider = parseLlmProviders().find(
      (entry) => entry.id === providerId,
    );

    if (!provider) {
      throw new LlmUnavailableError(
        'The selected AI model is no longer available',
      );
    }

    return {
      baseUrl: provider.base_url,
      model: provider.model,
    };
  }

  private async selectedProviderId(userId: string): Promise<string | null> {
    const result = await this.db.query<PreferenceRow>(
      'SELECT value FROM user_preferences WHERE user_id = $1 AND key = $2',
      [userId, PREFERENCE_KEY],
    );
    const value = result.rows[0]?.value;

    if (typeof value !== 'object' || value === null) {
      return null;
    }

    const providerId = (value as Record<string, unknown>).provider_id;
    return typeof providerId === 'string' && providerId.trim()
      ? providerId.trim()
      : null;
  }
}
