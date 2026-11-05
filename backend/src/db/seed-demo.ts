import * as dotenv from 'dotenv';
import { Pool, PoolClient } from 'pg';
import { scoreLead } from '../scoring/lead-scoring';

dotenv.config();

const DAY_MS = 86_400_000;
const NOW = new Date();
const DRY_RUN = process.argv.includes('--dry-run');

type LeadSource = 'web' | 'referral' | 'outbound' | 'import' | 'api' | 'manual';
type LeadStatus = 'new' | 'contacted' | 'qualified' | 'converted' | 'unqualified';
type ActivityType = 'call' | 'email' | 'meeting' | 'task';
type OpportunityStatus = 'open' | 'won' | 'lost';
type BookingStatus = 'scheduled' | 'completed' | 'cancelled' | 'no_show';
type MeetingType = 'discovery' | 'demo' | 'follow_up';
type Ref = { kind: 'lead' | 'opportunity'; key: string };

interface LeadSeed {
  key: string;
  first: string;
  last: string;
  company: string;
  email: string;
  phone: string;
  domain: string;
  industry: string;
  size: string;
  source: LeadSource;
  status: LeadStatus;
  owner: string;
  tags: string[];
  notes: string;
  createdDaysAgo: number;
}

interface OpportunitySeed {
  key: string;
  leadKey: string;
  title: string;
  stage: string;
  value: number;
  status: OpportunityStatus;
  closeInDays: number;
  owner: string;
  createdDaysAgo: number;
  updatedDaysAgo: number;
  wonDaysAgo?: number;
  lostDaysAgo?: number;
  lostReason?: string;
}

interface ActivitySeed {
  type: ActivityType;
  subject: string;
  notes: string;
  ref: Ref;
  owner: string;
  dueAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  recurrence?: Record<string, unknown>;
}

interface NoteSeed {
  body: string;
  ref: Ref;
  author: string;
  createdDaysAgo: number;
}

interface BookingSeed {
  key: string;
  owner: string;
  meetingType: MeetingType;
  duration: number;
  startAt: Date;
  status: BookingStatus;
  source: 'internal' | 'public';
  ref?: Ref;
  prospectName?: string;
  prospectEmail?: string;
}

const OWNERS: Record<string, string> = {
  admin: 'admin@demo.com',
  manager: 'manager@demo.com',
  rep: 'rep@demo.com',
};

function at(dayOffset: number, hour = 9, minute = 0): Date {
  const date = new Date(NOW.getTime() + dayOffset * DAY_MS);
  date.setUTCHours(hour, minute, 0, 0);
  return date;
}

function dateKey(dayOffset: number): string {
  return at(dayOffset).toISOString().slice(0, 10);
}

const LEADS: LeadSeed[] = [
  {
    key: 'maya',
    first: 'Maya',
    last: 'Chen',
    company: 'Lumen Works',
    email: 'maya.chen@lumenworks.com',
    phone: '+1 415 555 0142',
    domain: 'lumenworks.com',
    industry: 'Software',
    size: '201-500',
    source: 'referral',
    status: 'converted',
    owner: 'rep',
    tags: ['enterprise', 'priority'],
    notes: 'Warm intro from their VP of RevOps. Consolidating two regional CRMs; procurement wants a phased rollout.',
    createdDaysAgo: 52,
  },
  {
    key: 'daniel',
    first: 'Daniel',
    last: 'Ortiz',
    company: 'Meridian Health',
    email: 'daniel.ortiz@meridianhealth.io',
    phone: '+1 512 555 0188',
    domain: 'meridianhealth.io',
    industry: 'Healthcare',
    size: '1,001-5,000',
    source: 'web',
    status: 'converted',
    owner: 'manager',
    tags: ['enterprise', 'high-value'],
    notes: 'Downloaded the compliance guide. Wants a two-clinic pilot before the Q4 rollout decision.',
    createdDaysAgo: 47,
  },
  {
    key: 'priya',
    first: 'Priya',
    last: 'Nair',
    company: 'Cobalt Logistics',
    email: 'priya.nair@cobaltlogistics.com',
    phone: '+1 312 555 0119',
    domain: 'cobaltlogistics.com',
    industry: 'Logistics',
    size: '501-1,000',
    source: 'outbound',
    status: 'converted',
    owner: 'rep',
    tags: ['priority'],
    notes: 'Fleet ops is replacing three spreadsheets. Needs route-level visibility and ETA exception alerts.',
    createdDaysAgo: 41,
  },
  {
    key: 'nora',
    first: 'Nora',
    last: 'Blake',
    company: 'Alder & Finch',
    email: 'nora.blake@alderfinch.co',
    phone: '+1 646 555 0136',
    domain: 'alderfinch.co',
    industry: 'Legal',
    size: '51-200',
    source: 'referral',
    status: 'converted',
    owner: 'manager',
    tags: ['vip', 'high-value'],
    notes: 'Renewal conversation started early. Partner team is happy with adoption and wants a two-year price hold.',
    createdDaysAgo: 36,
  },
  {
    key: 'ethan',
    first: 'Ethan',
    last: 'Brooks',
    company: 'Solstice Energy',
    email: 'ethan.brooks@solsticeenergy.com',
    phone: '+1 720 555 0164',
    domain: 'solsticeenergy.com',
    industry: 'Energy',
    size: '1,001-5,000',
    source: 'manual',
    status: 'converted',
    owner: 'rep',
    tags: ['enterprise'],
    notes: 'Field ops rollout signed off. Expansion depends on the winter service window.',
    createdDaysAgo: 33,
  },
  {
    key: 'amara',
    first: 'Amara',
    last: 'Okafor',
    company: 'Harborview Hotels',
    email: 'amara.okafor@harborviewhotels.com',
    phone: '+1 305 555 0177',
    domain: 'harborviewhotels.com',
    industry: 'Hospitality',
    size: '201-500',
    source: 'web',
    status: 'qualified',
    owner: 'rep',
    tags: ['priority'],
    notes: 'Evaluating guest messaging across 12 properties. Asked for a hospitality case study.',
    createdDaysAgo: 28,
  },
  {
    key: 'lucas',
    first: 'Lucas',
    last: 'Meyer',
    company: 'Greenline Foods',
    email: 'lucas.meyer@greenlinefoods.com',
    phone: '+1 503 555 0153',
    domain: 'greenlinefoods.com',
    industry: 'Food & beverage',
    size: '501-1,000',
    source: 'outbound',
    status: 'converted',
    owner: 'manager',
    tags: ['high-value'],
    notes: 'Supplier onboarding is the bottleneck. Procurement wants a portal before peak season.',
    createdDaysAgo: 26,
  },
  {
    key: 'sofia',
    first: 'Sofia',
    last: 'Alvarez',
    company: 'BrightPath Education',
    email: 'sofia.alvarez@brightpathedu.org',
    phone: '+1 617 555 0121',
    domain: 'brightpathedu.org',
    industry: 'Education',
    size: '51-200',
    source: 'import',
    status: 'unqualified',
    owner: 'rep',
    tags: [],
    notes: 'Budget cycle moved to next fiscal year. No current champion; revisit in two quarters.',
    createdDaysAgo: 24,
  },
  {
    key: 'noah',
    first: 'Noah',
    last: 'Kim',
    company: 'Atlas Robotics',
    email: 'noah.kim@atlasrobotics.ai',
    phone: '+1 206 555 0190',
    domain: 'atlasrobotics.ai',
    industry: 'Robotics',
    size: '51-200',
    source: 'web',
    status: 'new',
    owner: 'rep',
    tags: ['priority'],
    notes: 'Requested pricing for a 25-seat team. No discovery call booked yet.',
    createdDaysAgo: 18,
  },
  {
    key: 'isla',
    first: 'Isla',
    last: 'Morgan',
    company: 'Northstar Studio',
    email: 'isla.morgan@northstarstudio.design',
    phone: '+1 212 555 0108',
    domain: 'northstarstudio.design',
    industry: 'Design',
    size: '11-50',
    source: 'referral',
    status: 'contacted',
    owner: 'manager',
    tags: ['smb'],
    notes: 'Small design studio. Interested in a lightweight pipeline and a public booking link.',
    createdDaysAgo: 16,
  },
  {
    key: 'ravi',
    first: 'Ravi',
    last: 'Patel',
    company: 'Beacon Financial',
    email: 'ravi.patel@beaconfinancial.com',
    phone: '+1 617 555 0144',
    domain: 'beaconfinancial.com',
    industry: 'Financial services',
    size: '501-1,000',
    source: 'api',
    status: 'contacted',
    owner: 'admin',
    tags: ['enterprise'],
    notes: 'API lead from the partner marketplace. Security review is the first gate.',
    createdDaysAgo: 14,
  },
  {
    key: 'grace',
    first: 'Grace',
    last: 'Liu',
    company: 'Juniper Retail',
    email: 'grace.liu@juniperretail.com',
    phone: '+1 415 555 0196',
    domain: 'juniperretail.com',
    industry: 'Retail',
    size: '201-500',
    source: 'web',
    status: 'contacted',
    owner: 'rep',
    tags: ['vip'],
    notes: 'Retail pilot across eight stores. Asked for a weekly pipeline review.',
    createdDaysAgo: 11,
  },
  {
    key: 'omar',
    first: 'Omar',
    last: 'Haddad',
    company: 'Redwood Legal',
    email: 'omar.haddad@redwoodlegal.com',
    phone: '+1 646 555 0183',
    domain: 'redwoodlegal.com',
    industry: 'Legal',
    size: '51-200',
    source: 'outbound',
    status: 'qualified',
    owner: 'manager',
    tags: ['high-value'],
    notes: 'Needs matter-level reporting and strict client confidentiality controls.',
    createdDaysAgo: 9,
  },
  {
    key: 'hana',
    first: 'Hana',
    last: 'Suzuki',
    company: 'Kite & Co',
    email: 'hana.suzuki@kiteandco.jp',
    phone: '+81 3 5555 0122',
    domain: 'kiteandco.jp',
    industry: 'Consumer goods',
    size: '11-50',
    source: 'referral',
    status: 'new',
    owner: 'rep',
    tags: [],
    notes: 'Introduced by a current customer in Osaka. Timezone overlap is limited to mornings.',
    createdDaysAgo: 6,
  },
  {
    key: 'marcus',
    first: 'Marcus',
    last: 'Reed',
    company: 'Foundry Works',
    email: 'marcus.reed@foundryworks.com',
    phone: '+1 414 555 0174',
    domain: 'foundryworks.com',
    industry: 'Manufacturing',
    size: '501-1,000',
    source: 'import',
    status: 'unqualified',
    owner: 'admin',
    tags: [],
    notes: 'Duplicate of an existing manufacturing account. Marked unqualified during import cleanup.',
    createdDaysAgo: 3,
  },
];

const OPPORTUNITIES: OpportunitySeed[] = [
  {
    key: 'lumen-analytics',
    leadKey: 'maya',
    title: 'Lumen Works analytics rollout',
    stage: 'Proposal',
    value: 48000,
    status: 'open',
    closeInDays: 28,
    owner: 'rep',
    createdDaysAgo: 30,
    updatedDaysAgo: 4,
  },
  {
    key: 'lumen-warehouse',
    leadKey: 'maya',
    title: 'Lumen Works data warehouse add-on',
    stage: 'New',
    value: 18000,
    status: 'open',
    closeInDays: 60,
    owner: 'rep',
    createdDaysAgo: 12,
    updatedDaysAgo: 2,
  },
  {
    key: 'meridian-pilot',
    leadKey: 'daniel',
    title: 'Meridian Health pilot expansion',
    stage: 'Negotiation',
    value: 72000,
    status: 'open',
    closeInDays: 18,
    owner: 'manager',
    createdDaysAgo: 26,
    updatedDaysAgo: 3,
  },
  {
    key: 'cobalt-fleet',
    leadKey: 'priya',
    title: 'Cobalt Logistics fleet visibility',
    stage: 'Qualified',
    value: 36000,
    status: 'open',
    closeInDays: 45,
    owner: 'rep',
    createdDaysAgo: 20,
    updatedDaysAgo: 6,
  },
  {
    key: 'alder-renewal',
    leadKey: 'nora',
    title: 'Alder & Finch annual renewal',
    stage: 'Closing',
    value: 21500,
    status: 'open',
    closeInDays: 9,
    owner: 'manager',
    createdDaysAgo: 18,
    updatedDaysAgo: 1,
  },
  {
    key: 'solstice-rollout',
    leadKey: 'ethan',
    title: 'Solstice Energy field ops rollout',
    stage: 'Closing',
    value: 64000,
    status: 'won',
    closeInDays: -3,
    owner: 'rep',
    createdDaysAgo: 32,
    updatedDaysAgo: 6,
    wonDaysAgo: 6,
  },
  {
    key: 'greenline-portal',
    leadKey: 'lucas',
    title: 'Greenline Foods supplier portal',
    stage: 'Proposal',
    value: 27000,
    status: 'open',
    closeInDays: 33,
    owner: 'manager',
    createdDaysAgo: 19,
    updatedDaysAgo: 8,
  },
  {
    key: 'brightpath-pilot',
    leadKey: 'sofia',
    title: 'BrightPath learning platform pilot',
    stage: 'New',
    value: 15000,
    status: 'lost',
    closeInDays: -12,
    owner: 'rep',
    createdDaysAgo: 21,
    updatedDaysAgo: 10,
    lostDaysAgo: 10,
    lostReason: 'Budget deferred to the next fiscal year and no executive sponsor.',
  },
];

const ACTIVITIES: ActivitySeed[] = [
  {
    type: 'call',
    subject: 'Discovery call with Maya',
    notes: 'Mapped the two regional teams and the current CRM handoff. Procurement is the next step.',
    ref: { kind: 'lead', key: 'maya' },
    owner: 'rep',
    dueAt: at(-10, 15),
    completedAt: at(-10, 15),
    createdAt: at(-10, 15),
  },
  {
    type: 'task',
    subject: 'Send analytics implementation plan',
    notes: 'Include the phased 40-seat rollout and the legal review milestone.',
    ref: { kind: 'opportunity', key: 'lumen-analytics' },
    owner: 'rep',
    dueAt: at(1, 10),
    completedAt: null,
    createdAt: at(-2, 10),
  },
  {
    type: 'email',
    subject: 'Follow up after Meridian intake demo',
    notes: 'Daniel asked for the security appendix and two pilot success metrics.',
    ref: { kind: 'lead', key: 'daniel' },
    owner: 'manager',
    dueAt: at(-8, 11),
    completedAt: at(-8, 11),
    createdAt: at(-8, 11),
  },
  {
    type: 'meeting',
    subject: 'Technical validation workshop',
    notes: 'Review SSO, audit logs, and the clinic intake integration.',
    ref: { kind: 'opportunity', key: 'meridian-pilot' },
    owner: 'manager',
    dueAt: at(3, 14),
    completedAt: null,
    createdAt: at(-1, 14),
  },
  {
    type: 'call',
    subject: 'Fleet discovery with Priya',
    notes: 'Cobalt wants ETA exceptions surfaced before dispatch closes the route.',
    ref: { kind: 'lead', key: 'priya' },
    owner: 'rep',
    dueAt: at(-14, 9),
    completedAt: at(-14, 9),
    createdAt: at(-14, 9),
  },
  {
    type: 'task',
    subject: 'Confirm TMS integration requirements',
    notes: 'Waiting on the Cobalt platform team for API limits and sandbox access.',
    ref: { kind: 'opportunity', key: 'cobalt-fleet' },
    owner: 'rep',
    dueAt: at(-1, 16),
    completedAt: null,
    createdAt: at(-4, 16),
  },
  {
    type: 'email',
    subject: 'Renewal terms recap',
    notes: 'Sent the two-year price hold and partner workspace add-on summary.',
    ref: { kind: 'lead', key: 'nora' },
    owner: 'manager',
    dueAt: at(-3, 12),
    completedAt: at(-3, 12),
    createdAt: at(-3, 12),
  },
  {
    type: 'task',
    subject: 'Prepare renewal order form',
    notes: 'Alder & Finch legal wants the revised data processing addendum attached.',
    ref: { kind: 'opportunity', key: 'alder-renewal' },
    owner: 'manager',
    dueAt: at(2, 9),
    completedAt: null,
    createdAt: at(-1, 9),
  },
  {
    type: 'meeting',
    subject: 'Field ops rollout review',
    notes: 'Signed off the winter service window and the field technician training plan.',
    ref: { kind: 'opportunity', key: 'solstice-rollout' },
    owner: 'rep',
    dueAt: at(-15, 13),
    completedAt: at(-15, 13),
    createdAt: at(-15, 13),
  },
  {
    type: 'call',
    subject: 'Qualify Harborview account',
    notes: 'Confirm the 12-property scope and the guest messaging decision timeline.',
    ref: { kind: 'lead', key: 'amara' },
    owner: 'rep',
    dueAt: at(-2, 10),
    completedAt: null,
    createdAt: at(-2, 10),
  },
  {
    type: 'email',
    subject: 'Send hospitality case study',
    notes: 'Shared the boutique hotel rollout story and the 30-day activation timeline.',
    ref: { kind: 'lead', key: 'amara' },
    owner: 'rep',
    dueAt: at(-6, 11),
    completedAt: at(-6, 11),
    createdAt: at(-6, 11),
  },
  {
    type: 'meeting',
    subject: 'Supplier portal scoping',
    notes: 'Procurement wants SSO, supplier self-serve, and a peak-season readiness checklist.',
    ref: { kind: 'opportunity', key: 'greenline-portal' },
    owner: 'manager',
    dueAt: at(-9, 14),
    completedAt: at(-9, 14),
    createdAt: at(-9, 14),
  },
  {
    type: 'email',
    subject: 'Supplier onboarding follow-up',
    notes: 'Lucas confirmed the portal is the top priority for the operations team.',
    ref: { kind: 'lead', key: 'lucas' },
    owner: 'manager',
    dueAt: at(-5, 10),
    completedAt: at(-5, 10),
    createdAt: at(-5, 10),
  },
  {
    type: 'task',
    subject: 'Share implementation timeline',
    notes: 'Greenline needs a four-week path to the supplier pilot.',
    ref: { kind: 'opportunity', key: 'greenline-portal' },
    owner: 'manager',
    dueAt: at(4, 11),
    completedAt: null,
    createdAt: at(-3, 11),
  },
  {
    type: 'email',
    subject: 'Re-engage after budget deferral',
    notes: 'Check whether BrightPath has a new fiscal-year sponsor before the next term.',
    ref: { kind: 'lead', key: 'sofia' },
    owner: 'rep',
    dueAt: at(14, 9),
    completedAt: null,
    createdAt: at(-3, 9),
  },
  {
    type: 'call',
    subject: 'First discovery call with Noah',
    notes: 'Atlas Robotics wants a 25-seat rollout and a lightweight admin experience.',
    ref: { kind: 'lead', key: 'noah' },
    owner: 'rep',
    dueAt: at(1, 15),
    completedAt: null,
    createdAt: at(-1, 15),
  },
  {
    type: 'task',
    subject: 'Send studio portfolio follow-up',
    notes: 'Isla asked for the booking-link setup guide and a sample pipeline.',
    ref: { kind: 'lead', key: 'isla' },
    owner: 'manager',
    dueAt: at(-2, 12),
    completedAt: at(-2, 12),
    createdAt: at(-2, 12),
  },
  {
    type: 'email',
    subject: 'Security review kickoff',
    notes: 'Ravi needs the questionnaire, SOC 2 summary, and data residency note.',
    ref: { kind: 'lead', key: 'ravi' },
    owner: 'admin',
    dueAt: at(-4, 10),
    completedAt: at(-4, 10),
    createdAt: at(-4, 10),
  },
  {
    type: 'task',
    subject: 'Weekly retail pipeline review',
    notes: 'Review Juniper store rollout progress and flag any blocked locations.',
    ref: { kind: 'lead', key: 'grace' },
    owner: 'rep',
    dueAt: at(2, 9),
    completedAt: null,
    createdAt: at(-2, 9),
    recurrence: { cadence: 'weekly', day: 1, time: '09:00', timezone: 'UTC' },
  },
  {
    type: 'call',
    subject: 'Security review prep with Omar',
    notes: 'Walk through matter-level permissions and the client confidentiality model.',
    ref: { kind: 'lead', key: 'omar' },
    owner: 'manager',
    dueAt: at(3, 15),
    completedAt: null,
    createdAt: at(-1, 15),
  },
  {
    type: 'email',
    subject: 'Intro to Kite & Co',
    notes: 'Shared the Osaka customer introduction and asked about their morning availability.',
    ref: { kind: 'lead', key: 'hana' },
    owner: 'rep',
    dueAt: at(-2, 8),
    completedAt: at(-2, 8),
    createdAt: at(-2, 8),
  },
  {
    type: 'email',
    subject: 'Import cleanup confirmation',
    notes: 'Marcus confirmed Foundry Works is already covered by another team.',
    ref: { kind: 'lead', key: 'marcus' },
    owner: 'admin',
    dueAt: at(-3, 10),
    completedAt: at(-3, 10),
    createdAt: at(-3, 10),
  },
];

const NOTES: NoteSeed[] = [
  {
    body: 'Maya is consolidating two regional CRMs. Legal review is complete; procurement wants a phased rollout.',
    ref: { kind: 'lead', key: 'maya' },
    author: 'rep',
    createdDaysAgo: 9,
  },
  {
    body: 'Analytics rollout scoped to 40 seats. Security questionnaire returned with only two open questions.',
    ref: { kind: 'opportunity', key: 'lumen-analytics' },
    author: 'rep',
    createdDaysAgo: 5,
  },
  {
    body: 'Pilot success metrics: 15-minute patient intake and a two-clinic dashboard for the operations lead.',
    ref: { kind: 'lead', key: 'daniel' },
    author: 'manager',
    createdDaysAgo: 7,
  },
  {
    body: 'Cobalt needs route-level ETA and exception alerts. TMS integration is the gating item for the proposal.',
    ref: { kind: 'opportunity', key: 'cobalt-fleet' },
    author: 'rep',
    createdDaysAgo: 4,
  },
  {
    body: 'Renewal includes the partner workspace add-on. Nora asked for a two-year price hold and a January start.',
    ref: { kind: 'opportunity', key: 'alder-renewal' },
    author: 'manager',
    createdDaysAgo: 2,
  },
  {
    body: 'Signed the field ops rollout. Winter service window starts in three weeks; training is the next milestone.',
    ref: { kind: 'opportunity', key: 'solstice-rollout' },
    author: 'rep',
    createdDaysAgo: 6,
  },
  {
    body: 'Procurement wants SSO and supplier self-serve before peak season. Four-week pilot is feasible.',
    ref: { kind: 'opportunity', key: 'greenline-portal' },
    author: 'manager',
    createdDaysAgo: 3,
  },
  {
    body: 'Budget deferred to the next fiscal year. No current champion; keep the account warm with a quarterly check-in.',
    ref: { kind: 'lead', key: 'sofia' },
    author: 'rep',
    createdDaysAgo: 10,
  },
  {
    body: 'Harborview is comparing us with two hospitality-focused tools. The case study is the next step.',
    ref: { kind: 'lead', key: 'amara' },
    author: 'rep',
    createdDaysAgo: 5,
  },
  {
    body: 'Redwood needs matter-level reporting and a client confidentiality review before the security workshop.',
    ref: { kind: 'lead', key: 'omar' },
    author: 'manager',
    createdDaysAgo: 4,
  },
];

const BOOKINGS: BookingSeed[] = [
  {
    key: 'lumen-discovery',
    owner: 'rep',
    meetingType: 'discovery',
    duration: 30,
    startAt: at(2, 10),
    status: 'scheduled',
    source: 'internal',
    ref: { kind: 'opportunity', key: 'lumen-analytics' },
  },
  {
    key: 'alder-demo',
    owner: 'manager',
    meetingType: 'demo',
    duration: 45,
    startAt: at(4, 14),
    status: 'scheduled',
    source: 'internal',
    ref: { kind: 'opportunity', key: 'alder-renewal' },
  },
  {
    key: 'meridian-follow-up',
    owner: 'manager',
    meetingType: 'follow_up',
    duration: 15,
    startAt: at(1, 9, 30),
    status: 'scheduled',
    source: 'internal',
    ref: { kind: 'opportunity', key: 'meridian-pilot' },
  },
  {
    key: 'cobalt-discovery',
    owner: 'rep',
    meetingType: 'discovery',
    duration: 30,
    startAt: at(-5, 11),
    status: 'completed',
    source: 'internal',
    ref: { kind: 'opportunity', key: 'cobalt-fleet' },
  },
  {
    key: 'solstice-demo',
    owner: 'rep',
    meetingType: 'demo',
    duration: 45,
    startAt: at(-12, 15),
    status: 'completed',
    source: 'internal',
    ref: { kind: 'opportunity', key: 'solstice-rollout' },
  },
  {
    key: 'greenline-follow-up',
    owner: 'manager',
    meetingType: 'follow_up',
    duration: 15,
    startAt: at(-3, 16),
    status: 'cancelled',
    source: 'internal',
    ref: { kind: 'opportunity', key: 'greenline-portal' },
  },
  {
    key: 'brightpath-demo',
    owner: 'rep',
    meetingType: 'demo',
    duration: 45,
    startAt: at(-8, 13),
    status: 'no_show',
    source: 'internal',
    ref: { kind: 'lead', key: 'sofia' },
  },
  {
    key: 'beacon-discovery',
    owner: 'admin',
    meetingType: 'discovery',
    duration: 30,
    startAt: at(6, 11),
    status: 'scheduled',
    source: 'internal',
    ref: { kind: 'lead', key: 'ravi' },
  },
  {
    key: 'elena-discovery',
    owner: 'manager',
    meetingType: 'discovery',
    duration: 30,
    startAt: at(5, 10, 30),
    status: 'scheduled',
    source: 'public',
    prospectName: 'Elena Rossi',
    prospectEmail: 'elena.rossi@northwind.example',
  },
  {
    key: 'owen-demo',
    owner: 'admin',
    meetingType: 'demo',
    duration: 45,
    startAt: at(0, 15, 30),
    status: 'scheduled',
    source: 'public',
    prospectName: 'Owen Clarke',
    prospectEmail: 'owen.clarke@example.com',
  },
];

async function getOrCreateLead(
  client: PoolClient,
  lead: LeadSeed,
  ownerIds: Map<string, string>,
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    'SELECT id FROM leads WHERE email = $1 ORDER BY created_at ASC LIMIT 1',
    [lead.email],
  );

  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const ownerId = required(ownerIds, lead.owner, `owner ${lead.owner}`);
  const createdAt = at(-lead.createdDaysAgo, 9);
  const updatedAt = at(-Math.max(0, lead.createdDaysAgo - 3), 10);
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO leads (
       first_name, last_name, company, email, phone, company_domain,
       industry, company_size, source, status, owner_id, tags, notes,
       created_at, updated_at
     )
     VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9::lead_source,
       $10::lead_status, $11, $12, $13, $14, $15
     )
     RETURNING id`,
    [
      lead.first,
      lead.last,
      lead.company,
      lead.email,
      lead.phone,
      lead.domain,
      lead.industry,
      lead.size,
      lead.source,
      lead.status,
      ownerId,
      lead.tags,
      lead.notes,
      createdAt,
      updatedAt,
    ],
  );

  return inserted.rows[0].id;
}

async function getOrCreateOpportunity(
  client: PoolClient,
  opportunity: OpportunitySeed,
  leadIds: Map<string, string>,
  ownerIds: Map<string, string>,
  stages: Map<string, { id: string; pipeline_id: string; probability: number }>,
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    'SELECT id FROM opportunities WHERE title = $1 ORDER BY created_at ASC LIMIT 1',
    [opportunity.title],
  );

  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const stage = required(stages, opportunity.stage, `stage ${opportunity.stage}`);
  const leadId = required(leadIds, opportunity.leadKey, `lead ${opportunity.leadKey}`);
  const ownerId = required(ownerIds, opportunity.owner, `owner ${opportunity.owner}`);
  const probability =
    opportunity.status === 'won'
      ? 100
      : opportunity.status === 'lost'
        ? 0
        : stage.probability;
  const createdAt = at(-opportunity.createdDaysAgo, 10);
  const updatedAt = at(-opportunity.updatedDaysAgo, 12);

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO opportunities (
       lead_id, pipeline_id, stage_id, title, value, currency, probability,
       expected_close_date, owner_id, status, lost_reason, won_at, lost_at,
       created_at, updated_at
     )
     VALUES (
       $1, $2, $3, $4, $5, 'USD', $6, $7, $8, $9::opportunity_status,
       $10, $11, $12, $13, $14
     )
     RETURNING id`,
    [
      leadId,
      stage.pipeline_id,
      stage.id,
      opportunity.title,
      opportunity.value,
      probability,
      dateKey(opportunity.closeInDays),
      ownerId,
      opportunity.status,
      opportunity.lostReason ?? null,
      opportunity.wonDaysAgo === undefined ? null : at(-opportunity.wonDaysAgo, 12),
      opportunity.lostDaysAgo === undefined ? null : at(-opportunity.lostDaysAgo, 12),
      createdAt,
      updatedAt,
    ],
  );

  return inserted.rows[0].id;
}

async function insertActivity(
  client: PoolClient,
  activity: ActivitySeed,
  leadIds: Map<string, string>,
  opportunityIds: Map<string, string>,
  ownerIds: Map<string, string>,
): Promise<void> {
  const relatedId =
    activity.ref.kind === 'lead'
      ? required(leadIds, activity.ref.key, `lead ${activity.ref.key}`)
      : required(opportunityIds, activity.ref.key, `opportunity ${activity.ref.key}`);
  const existing = await client.query(
    `SELECT 1 FROM activities
     WHERE subject = $1 AND related_type = $2 AND related_id = $3`,
    [activity.subject, activity.ref.kind, relatedId],
  );

  if (existing.rowCount) {
    return;
  }

  await client.query(
    `INSERT INTO activities (
       type, subject, notes, due_at, completed_at, recurrence, owner_id,
       related_type, related_id, created_at, updated_at
     )
     VALUES (
       $1::activity_type, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11
     )`,
    [
      activity.type,
      activity.subject,
      activity.notes,
      activity.dueAt,
      activity.completedAt,
      activity.recurrence ? JSON.stringify(activity.recurrence) : null,
      required(ownerIds, activity.owner, `owner ${activity.owner}`),
      activity.ref.kind,
      relatedId,
      activity.createdAt,
      activity.completedAt ?? activity.createdAt,
    ],
  );
}

async function insertNote(
  client: PoolClient,
  note: NoteSeed,
  leadIds: Map<string, string>,
  opportunityIds: Map<string, string>,
  ownerIds: Map<string, string>,
): Promise<void> {
  const relatedId =
    note.ref.kind === 'lead'
      ? required(leadIds, note.ref.key, `lead ${note.ref.key}`)
      : required(opportunityIds, note.ref.key, `opportunity ${note.ref.key}`);
  const createdAt = at(-note.createdDaysAgo, 13);
  const existing = await client.query(
    `SELECT 1 FROM notes
     WHERE body = $1 AND related_type = $2 AND related_id = $3`,
    [note.body, note.ref.kind, relatedId],
  );

  if (existing.rowCount) {
    return;
  }

  await client.query(
    `INSERT INTO notes (body, related_type, related_id, author_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5)`,
    [
      note.body,
      note.ref.kind,
      relatedId,
      required(ownerIds, note.author, `owner ${note.author}`),
      createdAt,
    ],
  );
}

async function insertBooking(
  client: PoolClient,
  booking: BookingSeed,
  leadIds: Map<string, string>,
  opportunityIds: Map<string, string>,
  ownerIds: Map<string, string>,
): Promise<void> {
  const leadId =
    booking.ref?.kind === 'lead'
      ? required(leadIds, booking.ref.key, `lead ${booking.ref.key}`)
      : null;
  const opportunityId =
    booking.ref?.kind === 'opportunity'
      ? required(opportunityIds, booking.ref.key, `opportunity ${booking.ref.key}`)
      : null;
  const duplicate = leadId
    ? await client.query(
        `SELECT 1 FROM bookings
         WHERE lead_id = $1 AND meeting_type = $2 AND status = $3::booking_status`,
        [leadId, booking.meetingType, booking.status],
      )
    : opportunityId
      ? await client.query(
          `SELECT 1 FROM bookings
           WHERE opportunity_id = $1 AND meeting_type = $2 AND status = $3::booking_status`,
          [opportunityId, booking.meetingType, booking.status],
        )
      : await client.query(
          `SELECT 1 FROM bookings
           WHERE prospect_email = $1 AND meeting_type = $2`,
          [booking.prospectEmail, booking.meetingType],
        );

  if (duplicate.rowCount) {
    return;
  }

  const endAt = new Date(booking.startAt.getTime() + booking.duration * 60_000);
  const createdAt = new Date(booking.startAt.getTime() - 7 * DAY_MS);

  await client.query(
    `INSERT INTO bookings (
       owner_id, meeting_type, duration, start_at, end_at, status, source,
       lead_id, opportunity_id, prospect_name, prospect_email, created_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6::booking_status, $7, $8, $9, $10, $11, $12, $13)`,
    [
      required(ownerIds, booking.owner, `owner ${booking.owner}`),
      booking.meetingType,
      booking.duration,
      booking.startAt,
      endAt,
      booking.status,
      booking.source,
      leadId,
      opportunityId,
      booking.prospectName ?? null,
      booking.prospectEmail ?? null,
      createdAt,
      createdAt,
    ],
  );
}

async function updateLeadScores(
  client: PoolClient,
  leadIds: Map<string, string>,
): Promise<void> {
  for (const lead of LEADS) {
    const leadId = required(leadIds, lead.key, `lead ${lead.key}`);
    const activities = ACTIVITIES.filter(
      (activity) => activity.ref.kind === 'lead' && activity.ref.key === lead.key,
    );
    const lastAt = activities.reduce<Date | null>((latest, activity) => {
      if (!latest || activity.createdAt > latest) {
        return activity.createdAt;
      }
      return latest;
    }, null);
    const result = scoreLead({
      lead: {
        company: lead.company,
        email: lead.email,
        phone: lead.phone,
        source: lead.source,
        status: lead.status,
        tags: lead.tags,
        notes: lead.notes,
      },
      activity: {
        count: activities.length,
        last_at: lastAt,
      },
      now: NOW,
    });

    await client.query('UPDATE leads SET score = $1 WHERE id = $2', [
      result.value,
      leadId,
    ]);
  }
}

async function seedDemo(client: PoolClient) {
  const users = await client.query<{ id: string; email: string }>(
    'SELECT id, email FROM users WHERE email = ANY($1::text[])',
    [Object.values(OWNERS)],
  );
  const ownerByEmail = new Map(users.rows.map((row) => [row.email, row.id]));
  const ownerIds = new Map<string, string>();

  for (const [alias, email] of Object.entries(OWNERS)) {
    ownerIds.set(alias, required(ownerByEmail, email, `user ${email}`));
  }

  const stageRows = await client.query<{
    id: string;
    name: string;
    pipeline_id: string;
    probability: number;
  }>(
    `SELECT s.id, s.name, s.pipeline_id, s.probability
     FROM stages s
     JOIN pipelines p ON p.id = s.pipeline_id
     WHERE p.is_default = true`,
  );
  const stages = new Map(
    stageRows.rows.map((row) => [
      row.name,
      { id: row.id, pipeline_id: row.pipeline_id, probability: row.probability },
    ]),
  );

  for (const name of ['New', 'Qualified', 'Proposal', 'Negotiation', 'Closing']) {
    required(stages, name, `stage ${name}`);
  }

  const leadIds = new Map<string, string>();
  for (const lead of LEADS) {
    leadIds.set(lead.key, await getOrCreateLead(client, lead, ownerIds));
  }

  const opportunityIds = new Map<string, string>();
  for (const opportunity of OPPORTUNITIES) {
    opportunityIds.set(
      opportunity.key,
      await getOrCreateOpportunity(client, opportunity, leadIds, ownerIds, stages),
    );
  }

  for (const activity of ACTIVITIES) {
    await insertActivity(client, activity, leadIds, opportunityIds, ownerIds);
  }

  for (const note of NOTES) {
    await insertNote(client, note, leadIds, opportunityIds, ownerIds);
  }

  for (const booking of BOOKINGS) {
    await insertBooking(client, booking, leadIds, opportunityIds, ownerIds);
  }

  await updateLeadScores(client, leadIds);

  const counts = await client.query<{
    leads: number;
    opportunities: number;
    activities: number;
    notes: number;
    bookings: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM leads) AS leads,
       (SELECT count(*)::int FROM opportunities) AS opportunities,
       (SELECT count(*)::int FROM activities) AS activities,
       (SELECT count(*)::int FROM notes) AS notes,
       (SELECT count(*)::int FROM bookings) AS bookings`,
  );

  return counts.rows[0];
}

function required<T>(map: Map<string, T>, key: string, label: string): T {
  const value = map.get(key);

  if (!value) {
    throw new Error(`Missing ${label}`);
  }

  return value;
}

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const counts = await seedDemo(client);

    if (DRY_RUN) {
      await client.query('ROLLBACK');
    } else {
      await client.query('COMMIT');
    }

    console.log(
      `Demo data ${DRY_RUN ? 'validated and rolled back' : 'committed'}: ` +
        `${counts.leads} leads, ${counts.opportunities} opportunities, ` +
        `${counts.activities} activities, ${counts.notes} notes, ${counts.bookings} bookings.`,
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
