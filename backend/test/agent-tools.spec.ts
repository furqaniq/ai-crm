import { AgentToolsService } from '../src/agent/agent-tools';
import { DatabaseService } from '../src/database/database.service';
import { LeadsService } from '../src/leads/leads.service';
import { OpportunitiesService } from '../src/opportunities/opportunities.service';

describe('agent CRM tools', () => {
  it('exposes the read-only CRM and capability tools', () => {
    const tools = new AgentToolsService(
      {} as LeadsService,
      {} as OpportunitiesService,
      {} as DatabaseService,
    );

    const catalog = tools.catalog();

    expect(catalog.map((tool) => tool.name)).toEqual([
      'list_leads',
      'get_lead',
      'list_opportunities',
      'get_opportunity',
      'summarize_record',
      'draft_followup',
      'next_best_action',
      'explain_lead_score',
    ]);
    expect(catalog.every((tool) => tool.read_only)).toBe(true);
    expect(catalog.every((tool) => tool.input_schema)).toBe(true);
  });

  it('scopes list reads through the actor and caps results at 20', async () => {
    const list = jest.fn().mockResolvedValue({
      items: [
        {
          id: 'lead-1',
          first_name: 'Ada',
          last_name: 'Lovelace',
          company: 'Analytical',
          email: 'ada@example.com',
          phone: null,
          source: 'manual',
          status: 'new',
          tags: [],
          score: 72,
          created_at: new Date('2026-11-01T10:00:00Z'),
          updated_at: new Date('2026-11-01T10:00:00Z'),
          owner: { id: 'rep-1', name: 'Rep', email: 'rep@example.com' },
        },
      ],
      total: 1,
      limit: 20,
      offset: 0,
    });
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const tools = new AgentToolsService(
      { list } as unknown as LeadsService,
      {} as OpportunitiesService,
      { query } as unknown as DatabaseService,
    );
    const actor = { id: 'rep-1', role: 'rep' as const };

    const result = await tools.get('list_leads')!.execute(actor, {
      search: 'Ada',
      limit: 100,
      ignored: 'value',
    });

    expect(list).toHaveBeenCalledWith(actor, { search: 'Ada', limit: '20' });
    expect(result.input).toEqual({ search: 'Ada', limit: 20 });
    expect(result.data).toMatchObject({
      total: 1,
      returned: 1,
      leads: [
        {
          id: 'lead-1',
          name: 'Ada Lovelace',
          last_activity_at: null,
        },
      ],
    });
  });
});
