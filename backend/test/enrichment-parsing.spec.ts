import {
  buildEnrichmentPrompt,
  EnrichmentParseError,
  parseSuggestions,
} from '../src/enrichment/lead-enrichment';

const lead = {
  first_name: 'Jane',
  last_name: 'Doe',
  company: 'Northwind Traders',
  email: 'jane@northwind.example',
  phone: '555.010.7788',
  company_domain: null,
  industry: null,
  company_size: null,
  notes: 'Met at a trade show.',
};

describe('lead enrichment parsing', () => {
  it('parses valid suggestions, ignores unknown fields, and drops no-op values', () => {
    const suggestions = parseSuggestions(
      JSON.stringify({
        suggestions: [
          {
            field: 'company_domain',
            value: 'northwind.example',
            confidence: 'high',
            reason: 'Email domain',
          },
          {
            field: 'phone',
            value: '555.010.7788',
            confidence: 'medium',
            reason: 'Already identical',
          },
          {
            field: 'industry',
            value: ' Logistics ',
            confidence: 'medium',
            reason: 'Company profile',
          },
          { field: 'salary', value: '100000', confidence: 'high' },
          { field: 'company_size', value: '', confidence: 'high' },
        ],
      }),
      lead,
    );

    expect(suggestions).toEqual([
      {
        field: 'company_domain',
        label: 'Company domain',
        current: null,
        value: 'northwind.example',
        confidence: 'high',
        reason: 'Email domain',
      },
      {
        field: 'industry',
        label: 'Industry',
        current: null,
        value: 'Logistics',
        confidence: 'medium',
        reason: 'Company profile',
      },
    ]);
  });

  it('only suggests firmographics that are missing and defaults bad confidence to low', () => {
    const suggestions = parseSuggestions(
      JSON.stringify([
        {
          field: 'industry',
          value: 'Logistics',
          confidence: 'certain',
        },
        { field: 'company_size', value: '51-200' },
      ]),
      { ...lead, industry: 'Software', company_size: '11-50' },
    );

    expect(suggestions).toHaveLength(0);

    const filled = parseSuggestions(
      JSON.stringify([
        { field: 'industry', value: 'Logistics', confidence: 'certain' },
      ]),
      lead,
    );

    expect(filled[0]).toMatchObject({
      field: 'industry',
      value: 'Logistics',
      confidence: 'low',
      reason: 'Suggested industry',
    });
  });

  it('accepts fenced JSON and rejects responses without suggestions', () => {
    const fenced = parseSuggestions(
      '```json\n{"suggestions":[{"field":"company_size","value":"51-200","confidence":"high","reason":"Headcount"}]}\n```',
      lead,
    );

    expect(fenced[0].value).toBe('51-200');

    expect(() => parseSuggestions('not json', lead)).toThrow(
      EnrichmentParseError,
    );
    expect(() => parseSuggestions('{"suggestions":"nope"}', lead)).toThrow(
      EnrichmentParseError,
    );
  });

  it('builds a prompt with the allowed fields and current values', () => {
    const prompt = buildEnrichmentPrompt({ ...lead, industry: 'Retail' });

    expect(prompt.system).toMatch(/JSON/i);
    expect(prompt.user).toContain('company_domain');
    expect(prompt.user).toContain('company_size');
    expect(prompt.user).toContain('Northwind Traders');
    expect(prompt.user).toContain('Retail');
    expect(prompt.system).toContain('Never invent');
  });
});
