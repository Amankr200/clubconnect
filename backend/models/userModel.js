const db = require('../db');

function formatUser(row) {
  if (!row) return null;
  return {
    _id: row.id,
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    department: row.department || '',
    parent: row.parent ?? null,
    societyId: row.society_id || null,
    societyIds: row.society_ids || (row.society_id ? [row.society_id] : []),
    facultyCoordinatorIds: row.faculty_coordinator_ids || [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function findByEmail(email) {
  const result = await db.query(
    'SELECT * FROM users WHERE LOWER(email) = LOWER($1)',
    [email.trim()]
  );
  return formatUser(result.rows[0]);
}

async function findById(id) {
  if (!id) return null;
  const result = await db.query(
    'SELECT * FROM users WHERE id::text = $1',
    [String(id)]
  );
  return formatUser(result.rows[0]);
}

async function createUser({
  name,
  email,
  passwordHash,
  role,
  department = '',
  societyId = null,
  societyIds = societyId ? [societyId] : [],
  facultyCoordinatorIds = [],
}) {
  const result = await db.query(
    `INSERT INTO users (
       name, email, password_hash, role, department, society_id, society_ids,
       faculty_coordinator_ids, parent
     )
     VALUES (
       $1::varchar(255),
       $2::varchar(255),
       $3::varchar(255),
       $4::varchar(50),
       $5::varchar(100),
       $6::integer,
       $7::integer[],
       $8::uuid[],
       CASE WHEN $4::varchar(50) = 'faculty_coordinator' THEN (
         SELECT COALESCE(jsonb_agg(to_jsonb(id)), '[]'::jsonb)
         FROM users
         WHERE role = 'principal'
       ) ELSE NULL END)
     RETURNING *`,
    [
      name,
      email.toLowerCase().trim(),
      passwordHash,
      role,
      department,
      societyIds[0] ?? societyId,
      societyIds,
      facultyCoordinatorIds,
    ]
  );
  return formatUser(result.rows[0]);
}

async function findAllUsers() {
  const result = await db.query('SELECT * FROM users ORDER BY name ASC');
  return result.rows.map(formatUser);
}

async function updateUser(id, {
  name,
  email,
  passwordHash,
  role,
  department = '',
  societyId = null,
  societyIds = societyId ? [societyId] : [],
  facultyCoordinatorIds = [],
}) {
  const result = await db.query(
    `UPDATE users
     SET name = $1::varchar(255),
         email = $2::varchar(255),
         password_hash = COALESCE($3::varchar(255), password_hash),
         role = $4::varchar(50),
         department = $5::varchar(100),
         society_id = $6::integer,
         society_ids = $7::integer[],
         faculty_coordinator_ids = $8::uuid[],
         parent = CASE WHEN $4::varchar(50) = 'faculty_coordinator' THEN (
           SELECT COALESCE(jsonb_agg(to_jsonb(id)), '[]'::jsonb)
           FROM users
           WHERE role = 'principal'
         ) ELSE NULL END,
         updated_at = NOW()
     WHERE id = $9::uuid
     RETURNING *`,
    [
      name,
      email.toLowerCase().trim(),
      passwordHash,
      role,
      department,
      societyIds[0] ?? societyId,
      societyIds,
      facultyCoordinatorIds,
      id,
    ]
  );
  return formatUser(result.rows[0]);
}

async function findUsersByIds(ids, role = null) {
  if (!ids.length) return [];
  const result = await db.query(
    `SELECT * FROM users
     WHERE id = ANY($1::uuid[])
       AND ($2::varchar IS NULL OR role = $2::varchar)`,
    [ids, role]
  );
  return result.rows.map(formatUser);
}

async function findFacultyCoordinatorsForStudent(studentId) {
  const result = await db.query(
    `SELECT faculty.id, faculty.name, faculty.email
     FROM users AS student
     JOIN users AS faculty
       ON faculty.id = ANY(student.faculty_coordinator_ids)
     WHERE student.id = $1
       AND student.role = 'student_coordinator'
       AND faculty.role = 'faculty_coordinator'
     ORDER BY faculty.name ASC`,
    [studentId]
  );
  return result.rows;
}

async function hasAssignedStudents(facultyCoordinatorId) {
  const result = await db.query(
    `SELECT EXISTS (
       SELECT 1
       FROM users
       WHERE role = 'student_coordinator'
         AND $1 = ANY(faculty_coordinator_ids)
     ) AS has_students`,
    [facultyCoordinatorId]
  );
  return result.rows[0].has_students;
}

async function deleteUser(id) {
  const result = await db.query(
    'DELETE FROM users WHERE id = $1 RETURNING id',
    [id]
  );
  return result.rows[0] || null;
}

module.exports = {
  findByEmail,
  findById,
  createUser,
  findAllUsers,
  findUsersByIds,
  findFacultyCoordinatorsForStudent,
  hasAssignedStudents,
  updateUser,
  deleteUser,
};
