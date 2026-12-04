const db = require('../db');

function formatBooking(row) {
  if (!row) return null;
  return {
    _id: row.id,
    id: row.id,
    venueId: row.venue_id,
    venueName: row.venue_name,
    date: row.date,
    timeSlots: row.time_slots || [],
    capacity: row.capacity ?? null,
    registrationDeadline: row.registration_deadline || null,
    attendanceStartTime: row.attendance_start_time || null,
    attendanceEndTime: row.attendance_end_time || null,
    feedbackDeadlineHours: Number(row.feedback_deadline_hours ?? 48),
    registrationCount: Number(row.registration_count || 0),
    eventName: row.event_name,
    hostClub: row.host_club,
    hostDepartment: row.host_department || '',
    clubName: row.club_name,
    photo: row.photo,
    photoFileName: row.photo_file_name,
    description: row.description,
    eligibility: row.eligibility,
    studentCoordinators: row.student_coordinators,
    requestedBy: row.requested_by || {},
    assignedFacultyCoordinator: row.assigned_faculty_coordinator || {},
    assignedFacultyCoordinators: row.assigned_faculty_coordinators
      || (row.assigned_faculty_coordinator?.id ? [row.assigned_faculty_coordinator] : []),
    status: row.status,
    currentReviewerRole: row.current_reviewer_role,
    changeRequest: row.change_request || {},
    reviewTrail: row.review_trail || [],
    approvedAt: row.approved_at,
    requestedAt: row.requested_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function findPublicBookings(status = 'approved') {
  const result = await db.query(
    `
    SELECT
      vb.*,
      s.name AS club_name,
      v.name AS venue_name,
      (SELECT COUNT(*)::integer
        FROM event_registrations er
        WHERE er.event_id = vb.id AND er.registration_status = 'REGISTERED') AS registration_count
    FROM venue_bookings vb
    LEFT JOIN societies s
      ON vb.host_club = s.id
    LEFT JOIN venues v
      ON vb.venue_id = v.id
    WHERE vb.status = $1
    ORDER BY vb.date ASC, vb.created_at DESC
    `,
    [status]
  );
  return result.rows.map(formatBooking);
}

async function findAllActiveBookings() {
  const result = await db.query(
    `
    SELECT
      vb.*,
      s.name AS club_name,
      v.name AS venue_name
    FROM venue_bookings vb
    LEFT JOIN societies s
      ON vb.host_club = s.id
    LEFT JOIN venues v
      ON vb.venue_id = v.id
    WHERE vb.status IN ('pending_faculty', 'pending_principal', 'approved')
    `
  );
  return result.rows.map(formatBooking);
}

async function findAllBookings() {
  const result = await db.query(
    `
    SELECT
      vb.*,
      s.name AS club_name,
      v.name AS venue_name
    FROM venue_bookings vb
    LEFT JOIN societies s
      ON vb.host_club = s.id
    LEFT JOIN venues v
      ON vb.venue_id = v.id
    ORDER BY vb.created_at DESC
    `
  );
  return result.rows.map(formatBooking);
}

async function findById(id) {
  try {
    const result = await db.query(
      `
      SELECT
        vb.*,
        s.name AS club_name,
        v.name AS venue_name
      FROM venue_bookings vb
      LEFT JOIN societies s
        ON vb.host_club = s.id
      LEFT JOIN venues v
        ON vb.venue_id = v.id
      WHERE vb.id = $1
      `,
      [id]
    );
    return formatBooking(result.rows[0]);
  } catch (err) {
    return null;
  }
}

async function createBooking(data) {
  const {
    venueId,
    date,
    timeSlots,
    capacity = null,
    registrationDeadline = null,
    attendanceStartTime = null,
    attendanceEndTime = null,
    feedbackDeadlineHours = 48,
    eventName,
    hostClub,
    hostDepartment = '',
    photo = '',
    photoFileName = '',
    description,
    eligibility,
    studentCoordinators,
    requestedBy,
    assignedFacultyCoordinator = {},
    assignedFacultyCoordinators = [],
    status = 'pending_faculty',
    currentReviewerRole = 'faculty_coordinator',
    changeRequest = {},
    reviewTrail = [],
  } = data;

  const result = await db.query(
    `INSERT INTO venue_bookings (
      venue_id, date, time_slots, event_name, host_club, photo, photo_file_name,
      description, eligibility, student_coordinators,
      capacity, registration_deadline, attendance_start_time, attendance_end_time,
      feedback_deadline_hours, requested_by, assigned_faculty_coordinator,
      assigned_faculty_coordinators, host_department, status,
      current_reviewer_role, change_request, review_trail
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
      $18, $19, $20, $21, $22, $23
    ) RETURNING *`,
    [
      venueId,
      date,
      JSON.stringify(timeSlots),
      eventName,
      hostClub,
      photo,
      photoFileName,
      description,
      eligibility,
      studentCoordinators,
      capacity,
      registrationDeadline,
      attendanceStartTime,
      attendanceEndTime,
      feedbackDeadlineHours,
      JSON.stringify(requestedBy),
      JSON.stringify(assignedFacultyCoordinator),
      JSON.stringify(assignedFacultyCoordinators),
      hostDepartment,
      status,
      currentReviewerRole,
      JSON.stringify(changeRequest),
      JSON.stringify(reviewTrail),
    ]
  );

  return formatBooking(result.rows[0]);
}

async function updateBooking(id, fields) {
  const setClauses = [];
  const values = [];
  let index = 1;

  const map = {
    venueId: 'venue_id',
    date: 'date',
    timeSlots: 'time_slots',
    capacity: 'capacity',
    registrationDeadline: 'registration_deadline',
    attendanceStartTime: 'attendance_start_time',
    attendanceEndTime: 'attendance_end_time',
    feedbackDeadlineHours: 'feedback_deadline_hours',
    eventName: 'event_name',
    hostClub: 'host_club',
    hostDepartment: 'host_department',
    photo: 'photo',
    photoFileName: 'photo_file_name',
    description: 'description',
    eligibility: 'eligibility',
    studentCoordinators: 'student_coordinators',
    requestedBy: 'requested_by',
    assignedFacultyCoordinator: 'assigned_faculty_coordinator',
    assignedFacultyCoordinators: 'assigned_faculty_coordinators',
    status: 'status',
    currentReviewerRole: 'current_reviewer_role',
    changeRequest: 'change_request',
    reviewTrail: 'review_trail',
    approvedAt: 'approved_at',
  };

  for (const [key, val] of Object.entries(fields)) {
    if (map[key]) {
      const col = map[key];
      const isJson = [
        'time_slots',
        'requested_by',
        'assigned_faculty_coordinator',
        'assigned_faculty_coordinators',
        'change_request',
        'review_trail',
      ].includes(col);
      setClauses.push(`${col} = $${index}`);
      values.push(isJson ? JSON.stringify(val) : val);
      index++;
    }
  }

  setClauses.push(`updated_at = NOW()`);
  values.push(id);

  const queryText = `
    UPDATE venue_bookings
    SET ${setClauses.join(', ')}
    WHERE id = $${index}
    RETURNING *
  `;

  const result = await db.query(queryText, values);
  return formatBooking(result.rows[0]);
}

async function deleteBooking(id) {
  const result = await db.query('DELETE FROM venue_bookings WHERE id = $1 RETURNING *', [id]);
  return formatBooking(result.rows[0]);
}

module.exports = {
  findPublicBookings,
  findAllActiveBookings,
  findAllBookings,
  findById,
  createBooking,
  updateBooking,
  deleteBooking,
};
