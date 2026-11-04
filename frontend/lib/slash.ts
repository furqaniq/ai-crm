export type CommandKind = 'ui' | 'read' | 'write';

export interface AiCommand {
  name: string;
  description: string;
  template: string;
  args: string[];
  roles: string[];
  kind: CommandKind;
  example?: string;
  aliases?: string[];
}

export type ParsedInput =
  | { kind: 'literal'; message: string }
  | { kind: 'unknown'; name: string }
  | {
      kind: 'command';
      command: AiCommand;
      args: string[];
      usage: string;
    };

const FALLBACK_COMMANDS: AiCommand[] = [
  {
    name: 'help',
    description: 'List every command available to your role',
    template: 'List available commands',
    args: [],
    roles: ['admin', 'manager', 'rep'],
    kind: 'ui',
    example: '/help',
  },
  {
    name: 'clear',
    description: 'Clear the conversation in this browser',
    template: 'Clear the conversation',
    args: [],
    roles: ['admin', 'manager', 'rep'],
    kind: 'ui',
    example: '/clear',
  },
  {
    name: 'find',
    description: 'Find leads or deals by name, company, or title',
    template: 'Find CRM leads or deals matching: {{args}}',
    args: ['query'],
    roles: ['admin', 'manager', 'rep'],
    kind: 'read',
    example: '/find "Harborline"',
  },
  {
    name: 'summarize',
    description: 'Summarize a named lead or deal with recent context',
    template: 'Summarize the lead or opportunity named {{args}}',
    args: ['record'],
    roles: ['admin', 'manager', 'rep'],
    kind: 'read',
    example: '/summarize "Harborline Goods renewal"',
  },
  {
    name: 'draft',
    description: 'Draft a follow-up message for a lead or deal',
    template: 'Draft a follow-up email or message for {{args}}',
    args: ['record'],
    roles: ['admin', 'manager', 'rep'],
    kind: 'read',
    example: '/draft "Harborline Goods renewal"',
  },
  {
    name: 'score',
    description: 'Explain the deterministic score for a lead',
    template: 'Explain the lead score for {{args}}',
    args: ['lead'],
    roles: ['admin', 'manager', 'rep'],
    kind: 'read',
  },
  {
    name: 'next',
    description: 'Recommend the next best action for a deal',
    template: 'What is the next best action for {{args}}?',
    args: ['deal'],
    roles: ['admin', 'manager', 'rep'],
    kind: 'read',
    example: '/next "Harborline Goods renewal"',
  },
  {
    name: 'move',
    description: 'Propose moving a deal to another pipeline stage',
    template: 'Move {{0}} to {{1}}',
    args: ['target', 'stage'],
    roles: ['admin', 'manager', 'rep'],
    kind: 'write',
    example: '/move "Harborline Goods renewal" to Negotiation',
  },
  {
    name: 'new-lead',
    description: 'Propose a new lead from a first and last name',
    template: 'Create a lead named {{0}} {{1}}',
    args: ['first name', 'last name'],
    roles: ['admin', 'manager', 'rep'],
    kind: 'write',
    example: '/new-lead "Ada" "Lovelace" "Analytical Engines"',
  },
  {
    name: 'cron',
    description: 'Propose a recurring activity or reminder on a record',
    template: 'Create a recurring activity: {{args}}',
    args: ['schedule'],
    roles: ['admin', 'manager'],
    kind: 'write',
    example: '/cron every Monday review pipeline',
  },
  {
    name: 'model',
    description: 'Choose the AI provider and model for this session',
    template: 'Switch the AI model',
    args: [],
    roles: ['admin'],
    kind: 'ui',
    example: '/model',
    aliases: ['provider'],
  },
];

export function fallbackCommands(role: string | undefined): AiCommand[] {
  return FALLBACK_COMMANDS.filter((command) =>
    command.roles.includes(role ?? 'rep'),
  ).map((command) => ({
    ...command,
    args: [...command.args],
    roles: [...command.roles],
  }));
}

export function filterCommands(
  commands: AiCommand[],
  query: string,
): AiCommand[] {
  const needle = query.trim().toLowerCase();
  const matched = needle
    ? commands.filter(
        (command) =>
          command.name.toLowerCase().includes(needle) ||
          command.aliases?.some((alias) =>
            alias.toLowerCase().includes(needle),
          ),
      )
    : [...commands];

  return matched.sort((left, right) => {
    const leftPrefix = left.name.toLowerCase().startsWith(needle) ? 0 : 1;
    const rightPrefix = right.name.toLowerCase().startsWith(needle) ? 0 : 1;

    return leftPrefix - rightPrefix;
  });
}

export function parseInputCommand(
  input: string,
  commands: AiCommand[],
): ParsedInput | null {
  if (!input.startsWith('/')) {
    return null;
  }

  if (input.startsWith('//')) {
    return { kind: 'literal', message: input.slice(1) };
  }

  const match = input.match(/^\/([a-z][\w-]*)(?:\s+([\s\S]*))?$/i);

  if (!match) {
    return { kind: 'unknown', name: '' };
  }

  const name = match[1].toLowerCase();
  const command = commands.find(
    (entry) =>
      entry.name === name || entry.aliases?.includes(name) === true,
  );

  if (!command) {
    return { kind: 'unknown', name };
  }

  return {
    kind: 'command',
    command,
    args: parseArguments(command.name, match[2] ?? ''),
    usage: commandUsage(command),
  };
}

export function hasEnoughArguments(
  command: AiCommand,
  args: string[],
): boolean {
  return args.length >= command.args.length;
}

export function cronHint(input: string): string | null {
  const args = input.replace(/^\/cron(?:\s+|$)/i, '').trim();

  if (!args) {
    return 'Usage: /cron every Monday at 09:00 review pipeline for "Harborline"';
  }

  const daily = /\b(daily|every\s+day|each\s+day)\b/i.test(args);
  const weekly = /\b(?:every|each|weekly(?:\s+on)?)\s+(?:sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat)\b/i.test(
    args,
  );

  if (!daily && !weekly) {
    return 'Use a daily or weekly cadence, for example “every Monday at 09:00”';
  }

  return null;
}

export function commandUsage(command: AiCommand): string {
  return `/${command.name}${command.args
    .map((arg) => ` <${arg}>`)
    .join('')}`;
}

export function helpText(commands: AiCommand[]): string {
  return [
    'Available commands',
    ...commands.map(
      (command) => `${commandUsage(command)} — ${command.description}`,
    ),
  ].join('\n');
}

export function commandExamples(commands: AiCommand[]): string[] {
  return commands
    .filter(
      (command) =>
        command.example &&
        (command.kind === 'read' || command.kind === 'write'),
    )
    .map((command) => command.example as string)
    .slice(0, 4);
}

function parseArguments(name: string, raw: string): string[] {
  const tokens = tokenize(raw);

  if (name !== 'move') {
    return tokens;
  }

  const split = tokens.findIndex((token) => token.toLowerCase() === 'to');

  if (split > 0 && split < tokens.length - 1) {
    return [
      tokens.slice(0, split).join(' '),
      tokens.slice(split + 1).join(' '),
    ];
  }

  return tokens;
}

function tokenize(raw: string): string[] {
  const args: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(raw)) !== null) {
    const value = (match[1] ?? match[2] ?? match[3] ?? '').trim();

    if (value) {
      args.push(value);
    }
  }

  return args;
}
