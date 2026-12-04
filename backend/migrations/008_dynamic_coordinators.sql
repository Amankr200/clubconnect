ALTER TABLE users
  ADD COLUMN IF NOT EXISTS society_ids INTEGER[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS faculty_coordinator_ids UUID[] NOT NULL DEFAULT '{}';

UPDATE users
SET society_ids = ARRAY[society_id]
WHERE society_id IS NOT NULL
  AND cardinality(society_ids) = 0;

UPDATE users AS student
SET faculty_coordinator_ids = COALESCE((
  SELECT array_agg(DISTINCT faculty.id)
  FROM users AS faculty
  JOIN societies AS society
    ON society.id = ANY(student.society_ids)
  WHERE faculty.role = 'faculty_coordinator'
    AND (
      LOWER(faculty.email) = LOWER(COALESCE(society.faculty_coordinator->>'email', ''))
      OR LOWER(faculty.name) = LOWER(COALESCE(society.faculty_coordinator->>'name', ''))
    )
), '{}'::uuid[])
WHERE student.role = 'student_coordinator'
  AND cardinality(student.faculty_coordinator_ids) = 0;

ALTER TABLE venue_bookings
  ADD COLUMN IF NOT EXISTS assigned_faculty_coordinators JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS host_department VARCHAR(100) NOT NULL DEFAULT '';

UPDATE venue_bookings
SET assigned_faculty_coordinators = jsonb_build_array(assigned_faculty_coordinator)
WHERE assigned_faculty_coordinators = '[]'::jsonb
  AND assigned_faculty_coordinator <> '{}'::jsonb;
