CREATE TYPE lead_source AS ENUM (
  'web',
  'referral',
  'outbound',
  'import',
  'api',
  'manual'
);

CREATE TYPE lead_status AS ENUM (
  'new',
  'contacted',
  'qualified',
  'converted',
  'unqualified'
);

CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  company text,
  email text,
  phone text,
  source lead_source NOT NULL DEFAULT 'manual',
  status lead_status NOT NULL DEFAULT 'new',
  owner_id uuid REFERENCES users (id),
  tags text[] NOT NULL DEFAULT '{}',
  notes text,
  score integer,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leads_first_name_not_blank CHECK (btrim(first_name) <> ''),
  CONSTRAINT leads_last_name_not_blank CHECK (btrim(last_name) <> '')
);

CREATE INDEX leads_owner_idx ON leads (owner_id);
CREATE INDEX leads_status_idx ON leads (status);
CREATE INDEX leads_source_idx ON leads (source);
CREATE INDEX leads_created_at_idx ON leads (created_at DESC);
CREATE INDEX leads_tags_idx ON leads USING gin (tags);
CREATE INDEX leads_active_idx ON leads (created_at DESC) WHERE archived_at IS NULL;
