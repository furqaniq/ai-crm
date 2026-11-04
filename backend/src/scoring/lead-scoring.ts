export type ScoreBand = 'hot' | 'warm' | 'cold' | 'inactive';

export interface LeadScoreInput {
  lead: {
    company: string | null;
    email: string | null;
    phone: string | null;
    source: string;
    status: string;
    tags: string[];
    notes: string | null;
  };
  activity: {
    count: number;
    last_at: Date | string | null;
  };
  now: Date;
}

export interface LeadScoreResult {
  value: number;
  band: ScoreBand;
  reasons: string[];
}

const SOURCE_POINTS: Record<string, number> = {
  referral: 20,
  web: 16,
  outbound: 12,
  manual: 10,
  api: 8,
  import: 6,
};

const SOURCE_LABELS: Record<string, string> = {
  referral: 'referral',
  web: 'web form',
  outbound: 'outbound',
  manual: 'manual',
  api: 'API',
  import: 'import',
};

const STATUS_POINTS: Record<string, number> = {
  qualified: 6,
  converted: 4,
  contacted: 3,
};

const TAG_POINTS: Record<string, number> = {
  enterprise: 6,
  vip: 5,
  'high-value': 5,
  priority: 4,
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function scoreLead(input: LeadScoreInput): LeadScoreResult {
  const fit = fitFactor(input.lead);
  const engagement = engagementFactor(input.activity, input.now);
  const source = sourceFactor(input.lead.source);
  const value = valueFactor(input.lead);

  const total = Math.max(0, Math.min(100, fit.points + engagement.points + source.points + value.points));

  return {
    value: total,
    band: bandFor(total),
    reasons: [
      `Firmographic fit: ${fit.detail} (+${fit.points})`,
      `Engagement: ${engagement.detail} (+${engagement.points})`,
      `Source quality: ${source.detail} (+${source.points})`,
      `Value signal: ${value.detail} (+${value.points})`,
    ],
  };
}

export function bandFor(value: number): ScoreBand {
  if (value >= 80) return 'hot';
  if (value >= 60) return 'warm';
  if (value >= 40) return 'cold';
  return 'inactive';
}

function fitFactor(lead: LeadScoreInput['lead']): { points: number; detail: string } {
  const present: string[] = [];
  let points = 0;

  if (lead.company?.trim()) {
    points += 8;
    present.push('company');
  }
  if (lead.email?.trim()) {
    points += 8;
    present.push('email');
  }
  if (lead.phone?.trim()) {
    points += 7;
    present.push('phone');
  }
  if (lead.tags.length > 0) {
    points += 3;
    present.push('tags');
  }
  if (lead.notes?.trim()) {
    points += 4;
    present.push('notes');
  }

  return {
    points,
    detail: present.length > 0 ? present.join(', ') : 'no company, email, phone, tags, or notes',
  };
}

function engagementFactor(
  activity: LeadScoreInput['activity'],
  now: Date,
): { points: number; detail: string } {
  if (!activity.last_at || activity.count <= 0) {
    return { points: 0, detail: 'no activity logged yet' };
  }

  const last = new Date(activity.last_at);
  const days = Math.max(0, Math.floor((now.getTime() - last.getTime()) / DAY_MS));

  let points = 0;
  if (days <= 3) points = 30;
  else if (days <= 7) points = 24;
  else if (days <= 14) points = 16;
  else if (days <= 30) points = 8;

  const recency = points === 0 ? 'last activity over 30 days ago' : `last activity ${days} day${days === 1 ? '' : 's'} ago`;

  return {
    points,
    detail: `${recency}, ${activity.count} item${activity.count === 1 ? '' : 's'}`,
  };
}

function sourceFactor(source: string): { points: number; detail: string } {
  return {
    points: SOURCE_POINTS[source] ?? 4,
    detail: SOURCE_LABELS[source] ?? source,
  };
}

function valueFactor(lead: LeadScoreInput['lead']): { points: number; detail: string } {
  const signals: string[] = [];
  let points = STATUS_POINTS[lead.status] ?? 0;

  if (points > 0) {
    signals.push(`${lead.status} status`);
  }

  const tags = new Set(lead.tags.map((tag) => tag.toLowerCase()));

  for (const [tag, tagPoints] of Object.entries(TAG_POINTS)) {
    if (tags.has(tag)) {
      points += tagPoints;
      signals.push(tag);
    }
  }

  points = Math.min(20, points);

  return {
    points,
    detail: signals.length > 0 ? signals.join(', ') : 'no qualification or value tags',
  };
}
