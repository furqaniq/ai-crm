import { Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { Actor, Role } from '../policy/policy';

export type CommandKind = 'ui' | 'read' | 'write';

export interface CommandEntry {
  name: string;
  description: string;
  template: string;
  args: string[];
  roles: Role[];
  kind: CommandKind;
  example?: string;
  aliases?: string[];
}

interface CommandDefinition extends CommandEntry {
  minArgs: number;
}

export interface ResolvedCommand {
  command: string;
  prompt: string;
  raw: string;
}

const EVERYONE: Role[] = ['admin', 'manager', 'rep'];
const LEADERS: Role[] = ['admin', 'manager'];

const COMMANDS: CommandDefinition[] = [
  {
    name: 'help',
    description: 'List every command available to your role',
    template: 'List available commands',
    args: [],
    roles: EVERYONE,
    kind: 'ui',
    minArgs: 0,
    example: '/help',
  },
  {
    name: 'clear',
    description: 'Clear the conversation in this browser',
    template: 'Clear the conversation',
    args: [],
    roles: EVERYONE,
    kind: 'ui',
    minArgs: 0,
    example: '/clear',
  },
  {
    name: 'find',
    description: 'Find leads or deals by name, company, or title',
    template: 'Find CRM leads or deals matching: {{args}}',
    args: ['query'],
    roles: EVERYONE,
    kind: 'read',
    minArgs: 1,
    example: '/find "Harborline"',
  },
  {
    name: 'summarize',
    description: 'Summarize a named lead or deal with recent context',
    template: 'Summarize the lead or opportunity named {{args}}',
    args: ['record'],
    roles: EVERYONE,
    kind: 'read',
    minArgs: 1,
    example: '/summarize "Harborline Goods renewal"',
  },
  {
    name: 'draft',
    description: 'Draft a follow-up message for a lead or deal',
    template: 'Draft a follow-up email or message for {{args}}',
    args: ['record'],
    roles: EVERYONE,
    kind: 'read',
    minArgs: 1,
    example: '/draft "Harborline Goods renewal"',
  },
  {
    name: 'score',
    description: 'Explain the deterministic score for a lead',
    template: 'Explain the lead score for {{args}}',
    args: ['lead'],
    roles: EVERYONE,
    kind: 'read',
    minArgs: 1,
  },
  {
    name: 'next',
    description: 'Recommend the next best action for a deal',
    template: 'What is the next best action for {{args}}?',
    args: ['deal'],
    roles: EVERYONE,
    kind: 'read',
    minArgs: 1,
    example: '/next "Harborline Goods renewal"',
  },
  {
    name: 'move',
    description: 'Propose moving a deal to another pipeline stage',
    template: 'Move {{0}} to {{1}}',
    args: ['target', 'stage'],
    roles: EVERYONE,
    kind: 'write',
    minArgs: 2,
    example: '/move "Harborline Goods renewal" to Negotiation',
  },
  {
    name: 'new-lead',
    description: 'Propose a new lead from a first and last name',
    template: 'Create a lead named {{0}} {{1}}',
    args: ['first name', 'last name'],
    roles: EVERYONE,
    kind: 'write',
    minArgs: 2,
    example: '/new-lead "Ada" "Lovelace" "Analytical Engines"',
  },
  {
    name: 'cron',
    description: 'Propose a recurring activity or reminder on a record',
    template: 'Create a recurring activity: {{args}}',
    args: ['schedule'],
    roles: LEADERS,
    kind: 'write',
    minArgs: 1,
    example: '/cron every Monday review pipeline',
  },
  {
    name: 'model',
    description: 'Choose the AI provider and model for this session',
    template: 'Switch the AI model',
    args: [],
    roles: ['admin'],
    kind: 'ui',
    minArgs: 0,
    example: '/model',
    aliases: ['provider'],
  },
];

@Injectable()
export class AiCommandsService {
  registry(actor: Actor): CommandEntry[] {
    return COMMANDS.filter((command) => command.roles.includes(actor.role)).map(
      ({ minArgs: _minArgs, ...entry }) => ({
        ...entry,
        args: [...entry.args],
        roles: [...entry.roles],
        ...(entry.aliases ? { aliases: [...entry.aliases] } : {}),
      }),
    );
  }

  resolve(actor: Actor, message: string): ResolvedCommand | null {
    if (message.startsWith('//')) {
      return {
        command: '',
        prompt: message.slice(1),
        raw: message,
      };
    }

    if (!message.startsWith('/')) {
      return null;
    }

    const match = message.match(/^\/([a-z][\w-]*)(?:\s+([\s\S]*))?$/i);

    if (!match) {
      throw unknownCommand();
    }

    const name = match[1].toLowerCase();
    const command = COMMANDS.find(
      (entry) =>
        entry.name === name || entry.aliases?.includes(name) === true,
    );

    if (!command) {
      throw unknownCommand();
    }

    if (!command.roles.includes(actor.role)) {
      throw new ApiError(
        403,
        'forbidden_command',
        'You do not have access to this command',
      );
    }

    if (command.kind === 'ui') {
      throw new ApiError(
        400,
        'command_not_sendable',
        'This command is handled directly in the composer',
      );
    }

    const args = parseArguments(command.name, match[2] ?? '');

    if (args.length < command.minArgs) {
      throw new ApiError(
        400,
        'command_arguments',
        `Usage: ${usage(command)}`,
        { args: usage(command) },
      );
    }

    return {
      command: command.name,
      prompt: renderPrompt(command, args),
      raw: message,
    };
  }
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

function renderPrompt(command: CommandDefinition, args: string[]): string {
  if (command.name === 'new-lead') {
    const company = args.slice(2).join(' ');

    return `Create a lead named ${args[0]} ${args[1]}${
      company ? ` with company ${company}` : ''
    }`;
  }

  return command.template.replace(
    /\{\{(\w+)\}\}/g,
    (placeholder, key: string) => {
      if (key === 'args') {
        return args.join(' ');
      }

      const index = Number(key);
      return Number.isInteger(index) ? (args[index] ?? '') : placeholder;
    },
  );
}

function usage(command: CommandDefinition): string {
  return `/${command.name}${command.args
    .map((arg) => ` <${arg}>`)
    .join('')}`;
}

function unknownCommand(): ApiError {
  return new ApiError(400, 'unknown_command', 'Unknown command — try /help');
}
