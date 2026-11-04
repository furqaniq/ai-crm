CREATE TABLE pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pipelines_name_not_blank CHECK (btrim(name) <> '')
);

CREATE UNIQUE INDEX pipelines_name_idx ON pipelines (lower(name));
CREATE UNIQUE INDEX pipelines_single_default_idx
  ON pipelines ((is_default))
  WHERE is_default;

CREATE TABLE stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pipeline_id uuid NOT NULL REFERENCES pipelines (id) ON DELETE CASCADE,
  name text NOT NULL,
  position integer NOT NULL,
  probability integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stages_name_not_blank CHECK (btrim(name) <> ''),
  CONSTRAINT stages_position_positive CHECK (position >= 1),
  CONSTRAINT stages_probability_range CHECK (probability BETWEEN 0 AND 100),
  CONSTRAINT stages_position_unique UNIQUE (pipeline_id, position)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE UNIQUE INDEX stages_name_idx ON stages (pipeline_id, lower(name));
CREATE INDEX stages_pipeline_idx ON stages (pipeline_id, position);
