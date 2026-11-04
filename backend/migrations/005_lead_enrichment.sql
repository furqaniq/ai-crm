ALTER TABLE leads ADD COLUMN company_domain text;
ALTER TABLE leads ADD COLUMN industry text;
ALTER TABLE leads ADD COLUMN company_size text;

CREATE TABLE ai_interactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  kind text NOT NULL,
  prompt text NOT NULL,
  response jsonb,
  action_taken text,
  related_type text NOT NULL,
  related_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ai_interactions_related_idx
  ON ai_interactions (related_type, related_id, created_at DESC);
CREATE INDEX ai_interactions_user_idx ON ai_interactions (user_id, created_at DESC);
