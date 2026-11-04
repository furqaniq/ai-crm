import {
  AiCommand,
  commandExamples,
  cronHint,
  fallbackCommands,
  filterCommands,
  hasEnoughArguments,
  helpText,
  parseInputCommand,
} from '../../frontend/lib/slash';

describe('slash command composer helpers', () => {
  const commands = fallbackCommands('rep');
  const find = commands.find((command) => command.name === 'find')!;
  const move = commands.find((command) => command.name === 'move')!;

  it('filters case-insensitively and ranks prefix matches first', () => {
    const custom: AiCommand[] = [
      { ...find, name: 'workflow' },
      { ...find, name: 'flow' },
      { ...find, name: 'overflow' },
    ];

    expect(filterCommands(custom, 'FLOW').map((command) => command.name)).toEqual([
      'flow',
      'workflow',
      'overflow',
    ]);
  });

  it('parses quoted arguments and /move target-to-stage grammar', () => {
    const read = parseInputCommand('/find "Kestrel Labs"', commands);

    expect(read).toMatchObject({
      kind: 'command',
      command: { name: 'find' },
      args: ['Kestrel Labs'],
    });

    const moveParsed = parseInputCommand(
      '/move "Kestrel Labs" to Negotiation',
      commands,
    );

    expect(moveParsed).toMatchObject({
      kind: 'command',
      command: { name: 'move' },
      args: ['Kestrel Labs', 'Negotiation'],
    });
  });

  it('recognizes literal slashes, unknown commands, and missing arguments', () => {
    expect(parseInputCommand('//literal', commands)).toEqual({
      kind: 'literal',
      message: '/literal',
    });
    expect(parseInputCommand('/nope', commands)).toEqual({
      kind: 'unknown',
      name: 'nope',
    });

    const missing = parseInputCommand('/move "Only target"', commands);
    expect(missing?.kind).toBe('command');

    if (missing?.kind === 'command') {
      expect(hasEnoughArguments(missing.command, missing.args)).toBe(false);
      expect(missing.usage).toBe('/move <target> <stage>');
    }
  });

  it('validates cron cadence inline before sending', () => {
    expect(
      cronHint('/cron every Monday at 09:00 review pipeline for "Acme"'),
    ).toBeNull();
    expect(cronHint('/cron daily 09:00 check pipeline for Acme')).toBeNull();
    expect(cronHint('/cron whenever review pipeline for Acme')).toContain(
      'daily or weekly',
    );
    expect(cronHint('/cron')).toContain('Usage: /cron');
  });

  it('resolves the /provider alias and filters by alias', () => {
    const adminCommands = fallbackCommands('admin');
    const parsed = parseInputCommand('/provider', adminCommands);

    expect(parsed).toMatchObject({
      kind: 'command',
      command: { name: 'model' },
      args: [],
    });
    expect(
      filterCommands(adminCommands, 'prov').map((command) => command.name),
    ).toContain('model');
  });

  it('exposes role-filtered commands, examples, and help text', () => {
    const names = commands.map((command) => command.name);

    expect(names).toContain('find');
    expect(names).not.toContain('cron');
    expect(names).not.toContain('model');
    expect(fallbackCommands('admin').map((command) => command.name)).toContain(
      'model',
    );
    expect(commandExamples(commands).length).toBeGreaterThan(0);
    expect(commandExamples(commands).every((example) => example.startsWith('/'))).toBe(
      true,
    );
    expect(helpText(commands)).toContain('/find <query>');
    expect(helpText(commands)).toContain('/move <target> <stage>');
    expect(hasEnoughArguments(find, ['query'])).toBe(true);
    expect(hasEnoughArguments(move, ['target', 'stage'])).toBe(true);
  });
});
