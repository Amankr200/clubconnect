ALTER TABLE users
  ADD COLUMN IF NOT EXISTS parent JSONB DEFAULT NULL;

UPDATE users
SET parent = to_jsonb('principal'::text)
WHERE role = 'faculty_coordinator';
