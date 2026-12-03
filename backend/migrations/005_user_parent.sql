ALTER TABLE users
  ADD COLUMN IF NOT EXISTS parent JSONB DEFAULT NULL;

UPDATE users AS faculty
SET parent = (
  SELECT COALESCE(jsonb_agg(to_jsonb(principal.id)), '[]'::jsonb)
  FROM users AS principal
  WHERE principal.role = 'principal'
)
WHERE faculty.role = 'faculty_coordinator';

CREATE INDEX IF NOT EXISTS users_parent_gin_idx
  ON users USING GIN (parent);
