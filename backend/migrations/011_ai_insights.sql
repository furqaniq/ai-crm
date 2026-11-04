CREATE TYPE insight_severity AS ENUM ('info', 'warning', 'critical');

CREATE TABLE ai_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  message text NOT NULL,
  severity insight_severity NOT NULL,
  related_type text NOT NULL,
  related_id uuid NOT NULL,
  related_at timestamptz NOT NULL,
  batch_id uuid NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_insights_type_not_blank CHECK (btrim(type) <> ''),
  CONSTRAINT ai_insights_message_not_blank CHECK (btrim(message) <> ''),
  CONSTRAINT ai_insights_related_type CHECK (related_type IN ('lead', 'opportunity'))
);

CREATE UNIQUE INDEX ai_insights_identity_idx
  ON ai_insights (type, related_type, related_id);
CREATE INDEX ai_insights_batch_idx
  ON ai_insights (batch_id, related_at DESC);
CREATE INDEX ai_insights_related_idx
  ON ai_insights (related_type, related_id);
