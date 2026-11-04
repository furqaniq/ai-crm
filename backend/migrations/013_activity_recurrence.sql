ALTER TABLE activities
  ALTER COLUMN recurrence TYPE jsonb
  USING CASE WHEN recurrence IS NULL THEN NULL ELSE recurrence::jsonb END;

ALTER TABLE activities
  ADD CONSTRAINT activities_recurrence_object
  CHECK (recurrence IS NULL OR jsonb_typeof(recurrence) = 'object');
