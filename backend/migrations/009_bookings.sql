CREATE TYPE booking_status AS ENUM (
  'scheduled',
  'completed',
  'cancelled',
  'no_show'
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users (id),
  meeting_type text NOT NULL,
  duration integer NOT NULL,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  status booking_status NOT NULL DEFAULT 'scheduled',
  source text NOT NULL DEFAULT 'internal',
  lead_id uuid REFERENCES leads (id),
  opportunity_id uuid REFERENCES opportunities (id),
  prospect_name text,
  prospect_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_end_after_start CHECK (end_at > start_at),
  CONSTRAINT bookings_meeting_type CHECK (
    meeting_type IN ('discovery', 'demo', 'follow_up')
  ),
  CONSTRAINT bookings_duration_matches_type CHECK (
    (meeting_type = 'discovery' AND duration = 30)
    OR (meeting_type = 'demo' AND duration = 45)
    OR (meeting_type = 'follow_up' AND duration = 15)
  ),
  CONSTRAINT bookings_source CHECK (source IN ('internal', 'public')),
  CONSTRAINT bookings_public_prospect CHECK (
    source <> 'public'
    OR (
      prospect_name IS NOT NULL
      AND btrim(prospect_name) <> ''
      AND prospect_email IS NOT NULL
      AND btrim(prospect_email) <> ''
    )
  )
);

CREATE INDEX bookings_owner_start_idx
  ON bookings (owner_id, start_at, end_at);
CREATE INDEX bookings_status_idx ON bookings (status);
CREATE INDEX bookings_lead_idx ON bookings (lead_id);
CREATE INDEX bookings_opportunity_idx ON bookings (opportunity_id);
CREATE INDEX bookings_start_idx ON bookings (start_at);
