import { parseLlmProviders, publicLlmProviders } from '../src/llm/llm-providers';

describe('LLM provider allowlist', () => {
  it('parses valid providers and ignores malformed entries', () => {
    const providers = parseLlmProviders(
      JSON.stringify([
        {
          id: 'alpha',
          label: 'Alpha',
          base_url: 'https://alpha.test/v1/',
          model: 'alpha-model',
          api_key: 'must-not-leak',
        },
        {
          id: 'beta',
          base_url: 'https://beta.test/v1',
          model: 'beta-model',
        },
        { id: 'alpha', base_url: 'https://dup.test/v1', model: 'dup' },
        { id: 'bad-url', base_url: 'file:///tmp/model', model: 'bad' },
        { id: 'missing-model', base_url: 'https://missing.test/v1' },
      ]),
    );

    expect(providers).toEqual([
      {
        id: 'alpha',
        label: 'Alpha',
        base_url: 'https://alpha.test/v1',
        model: 'alpha-model',
      },
      {
        id: 'beta',
        label: 'beta',
        base_url: 'https://beta.test/v1',
        model: 'beta-model',
      },
    ]);
    expect(publicLlmProviders(providers)).toEqual([
      { id: 'alpha', label: 'Alpha', model: 'alpha-model' },
      { id: 'beta', label: 'beta', model: 'beta-model' },
    ]);
  });

  it('returns an empty list for missing or invalid configuration', () => {
    expect(parseLlmProviders(undefined)).toEqual([]);
    expect(parseLlmProviders('openai-compatible')).toEqual([]);
    expect(parseLlmProviders('{}')).toEqual([]);
  });
});
