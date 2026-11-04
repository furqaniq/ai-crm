CREATE TABLE notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body text NOT NULL,
  related_type text NOT NULL,
  related_id uuid NOT NULL,
  author_id uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notes_body_not_blank CHECK (btrim(body) <> ''),
  CONSTRAINT notes_related_type CHECK (related_type IN ('lead', 'opportunity'))
);

CREATE INDEX notes_related_idx
  ON notes (related_type, related_id, created_at DESC);

CREATE TYPE activity_type AS ENUM ('call', 'email', 'meeting', 'task');

CREATE TABLE activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type activity_type NOT NULL,
  subject text NOT NULL,
  notes text,
  due_at timestamptz,
  completed_at timestamptz,
  recurrence text,
  owner_id uuid REFERENCES users (id),
  related_type text NOT NULL,
  related_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT activities_subject_not_blank CHECK (btrim(subject) <> ''),
  CONSTRAINT activities_related_type CHECK (related_type IN ('lead', 'opportunity'))
);

CREATE INDEX activities_related_idx
  ON activities (related_type, related_id, created_at DESC);
CREATE INDEX activities_owner_idx ON activities (owner_id);
CREATE INDEX activities_due_idx ON activities (due_at)
  WHERE completed_at IS NULL;
