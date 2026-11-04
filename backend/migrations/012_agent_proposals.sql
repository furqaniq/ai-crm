CREATE TABLE agent_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  prompt text NOT NULL,
  op text NOT NULL,
  entity text NOT NULL,
  record_id uuid,
  record_name text,
  before jsonb,
  after jsonb NOT NULL,
  payload jsonb NOT NULL,
  expected_updated_at timestamptz,
  status text NOT NULL DEFAULT 'pending',
  apply_result jsonb,
  resolved_interaction_id uuid REFERENCES ai_interactions (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  resolved_at timestamptz,
  CONSTRAINT agent_proposals_op CHECK (op IN ('create', 'update', 'move_stage')),
  CONSTRAINT agent_proposals_entity CHECK (entity IN ('lead', 'opportunity', 'activity', 'booking')),
  CONSTRAINT agent_proposals_status CHECK (
    status IN ('pending', 'applying', 'applied', 'dismissed', 'expired')
  )
);

CREATE INDEX agent_proposals_user_idx
  ON agent_proposals (user_id, created_at DESC);
CREATE INDEX agent_proposals_pending_idx
  ON agent_proposals (user_id, expires_at)
  WHERE status = 'pending';
