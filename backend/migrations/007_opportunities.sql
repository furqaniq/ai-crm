CREATE TYPE opportunity_status AS ENUM ('open', 'won', 'lost');

CREATE TABLE opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES leads (id),
  pipeline_id uuid NOT NULL REFERENCES pipelines (id),
  stage_id uuid NOT NULL REFERENCES stages (id),
  title text NOT NULL,
  value numeric(14, 2) NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  probability integer NOT NULL DEFAULT 0,
  probability_overridden boolean NOT NULL DEFAULT false,
  expected_close_date date,
  owner_id uuid REFERENCES users (id),
  status opportunity_status NOT NULL DEFAULT 'open',
  lost_reason text,
  won_at timestamptz,
  lost_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT opportunities_title_not_blank CHECK (btrim(title) <> ''),
  CONSTRAINT opportunities_value_non_negative CHECK (value >= 0),
  CONSTRAINT opportunities_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT opportunities_probability_range CHECK (probability BETWEEN 0 AND 100),
  CONSTRAINT opportunities_lost_reason_length CHECK (
    lost_reason IS NULL OR char_length(lost_reason) <= 500
  ),
  CONSTRAINT opportunities_lost_reason_required CHECK (
    status <> 'lost' OR (lost_reason IS NOT NULL AND btrim(lost_reason) <> '')
  )
);

CREATE INDEX opportunities_pipeline_idx ON opportunities (pipeline_id);
CREATE INDEX opportunities_stage_idx ON opportunities (stage_id);
CREATE INDEX opportunities_owner_idx ON opportunities (owner_id);
CREATE INDEX opportunities_status_idx ON opportunities (status);
CREATE INDEX opportunities_lead_idx ON opportunities (lead_id);
CREATE INDEX opportunities_close_date_idx ON opportunities (expected_close_date);
CREATE INDEX opportunities_open_idx
  ON opportunities (pipeline_id, stage_id, updated_at DESC)
  WHERE status = 'open';
