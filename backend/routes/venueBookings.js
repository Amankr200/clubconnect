const express = require('express');
const venueBookingModel = require('../models/venueBookingModel');
const requireAuth = require('../middleware/requireAuth');
const {sendEventCreatedNotifications, markEventCreationNotificationSent} = require("../notifications/notifications.js");
const db = require('../db.js');
const userModel = require('../models/userModel');
const router = express.Router();

const ACTIVE_STATUSES = ['pending_faculty', 'pending_principal', 'approved'];

function normalizeSlots(slots) {
  if (!Array.isArray(slots)) {
    return [];
  }

  return slots
    .map((slot) => ({
      startTime: String(slot?.startTime || '').trim(),
      endTime: String(slot?.endTime || '').trim(),
    }))
    .filter((slot) => slot.startTime && slot.endTime);
}

function getAttendanceWindow(date, slots, startValue, endValue, fallback = {}) {
  const firstSlot = slots[0];
  const lastSlot = slots[slots.length - 1];
  const defaultStart = firstSlot?.startTime ? new Date(`${date}T${firstSlot.startTime}:00+05:30`) : null;
  const defaultEnd = lastSlot?.endTime ? new Date(`${date}T${lastSlot.endTime}:00+05:30`) : null;
  if (defaultEnd && !Number.isNaN(defaultEnd.getTime())) defaultEnd.setMinutes(defaultEnd.getMinutes() + 10);

  const start = startValue ? new Date(startValue) : (fallback.start || defaultStart);
  const end = endValue ? new Date(endValue) : (fallback.end || defaultEnd);
  if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return null;
  }
  return { start, end };
}

function getTodayDate() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function slotOverlaps(a, b) {
  return a.startTime < b.endTime && a.endTime > b.startTime;
}

function bookingOverlaps(existingBooking, venueId, date, startTime, endTime, excludeId = null) {
  if (String(existingBooking.id || existingBooking._id) === String(excludeId)) {
    return false;
  }

  if (existingBooking.venueId !== venueId || existingBooking.date !== date) {
    return false;
  }

  if (!ACTIVE_STATUSES.includes(existingBooking.status)) {
    return false;
  }

  const existingSlot = existingBooking.timeSlots?.[0];
  const existingDate = String(existingBooking.date || '').trim();

  if (!existingSlot || !existingDate || existingDate !== date) {
    return false;
  }

  return slotOverlaps(
    {
      startTime,
      endTime,
    },
    {
      startTime: existingSlot.startTime,
      endTime: existingSlot.endTime,
    }
  );
}

function toBookingResponse(booking) {
  return {
    id: booking.id,
    venueId: booking.venueId,
    venueName: booking.venueName,
    date: booking.date,
    timeSlots: booking.timeSlots,
    capacity: booking.capacity,
    registrationDeadline: booking.registrationDeadline,
    attendanceStartTime: booking.attendanceStartTime,
    attendanceEndTime: booking.attendanceEndTime,
    feedbackDeadlineHours: booking.feedbackDeadlineHours,
    registrationCount: booking.registrationCount,
    eventName: booking.eventName,
    hostClub: booking.hostClub,
    hostDepartment: booking.hostDepartment,
    photo: booking.photo,
    photoFileName: booking.photoFileName,
    description: booking.description,
    eligibility: booking.eligibility,
    studentCoordinators: booking.studentCoordinators,
    requestedBy: booking.requestedBy,
    assignedFacultyCoordinator: booking.assignedFacultyCoordinator,
    assignedFacultyCoordinators: booking.assignedFacultyCoordinators,
    status: booking.status,
    currentReviewerRole: booking.currentReviewerRole,
    changeRequest: booking.changeRequest,
    reviewTrail: booking.reviewTrail,
    approvedAt: booking.approvedAt,
    requestedAt: booking.requestedAt,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

async function findBookingOr404(req, res) {
  const booking = await venueBookingModel.findById(req.params.bookingId);
  if (!booking) {
    res.status(404).json({ message: 'Event approval request not found.' });
    return null;
  }

  return booking;
}

router.get("/", async (req, res) => {
  try {
    const result = await db.query(`
      SELECT id, name
      FROM societies
      ORDER BY name
    `);

    res.json(result.rows);
  } catch (error) {
    console.error("Error fetching societies:", error);
    res.status(500).json({
      error: "Failed to fetch societies",
    });
  }
});

router.get('/public', async (req, res) => {
  const status = String(req.query.status || 'approved');
  const bookings = await venueBookingModel.findPublicBookings(status);
  res.json({ bookings: bookings.map(toBookingResponse) });
});

router.get('/availability', async (req, res) => {
  const venueId = Number(req.query.venueId);
  const date = String(req.query.date || '').trim();

  if (!venueId || !date) {
    return res.status(400).json({ message: 'venueId and date are required.' });
  }

  const activeBookings = await venueBookingModel.findAllActiveBookings();
  const filtered = activeBookings.filter((b) => {
    if (b.venueId !== venueId) {
      return false;
    }

    return (b.timeSlots || []).some((slot) => String(slot.date || b.date || '').trim() === date);
  });
  return res.json({ bookings: filtered.map(toBookingResponse) });
});

router.use(requireAuth);

router.get('/mine', async (req, res) => {
  const allBookings = await venueBookingModel.findAllBookings();
  const bookings = allBookings.filter((b) => b.requestedBy?.id === req.user.id);
  res.json({ bookings: bookings.map(toBookingResponse) });
});

router.get('/inbox', async (req, res) => {
  const allBookings = await venueBookingModel.findAllBookings();
  let filtered = [];

  if (['faculty_coordinator', 'hod'].includes(req.user.role)) {
    filtered = allBookings.filter((b) => b.currentReviewerRole === 'faculty_coordinator'
      && (req.user.role === 'hod'
        || b.assignedFacultyCoordinators.some((coordinator) => coordinator.id === req.user.id)));
  } else if (['principal', 'dean'].includes(req.user.role)) {
    filtered = allBookings.filter((b) => b.currentReviewerRole === 'principal');
  } else {
    filtered = allBookings.filter((b) => b.requestedBy?.id === req.user.id);
  }

  res.json({ bookings: filtered.map(toBookingResponse) });
});

router.post('/', async (req, res) => {
  const allowedBookingRoles = ['student_coordinator', 'faculty_coordinator', 'hod', 'admin'];
  if (!allowedBookingRoles.includes(req.user.role)) {
    return res.status(403).json({ message: 'Not authorized to request event approval.' });
  }

  const venueId = Number(req.body?.venueId);
  const date = String(req.body?.date || '').trim();
  const eventName = String(req.body?.eventName || '').trim();
  const hostClub = Number(req.body?.hostClub);
  const photo = String(req.body?.photo || '').trim();
  const photoFileName = String(req.body?.photoFileName || '').trim();
  const description = String(req.body?.description || '').trim();
  const eligibility = String(req.body?.eligibility || '').trim();
  const capacity = req.body?.capacity == null || req.body.capacity === '' ? null : Number(req.body.capacity);
  const registrationDeadline = req.body?.registrationDeadline ? new Date(req.body.registrationDeadline) : null;
  const feedbackDeadlineHours = req.body?.feedbackDeadlineHours == null || req.body?.feedbackDeadlineHours === ''
    ? 48
    : Number(req.body.feedbackDeadlineHours);
  const studentCoordinators = String(req.body?.studentCoordinators || '').trim();
  const slots = normalizeSlots(req.body?.timeSlots);
  const attendanceWindow = getAttendanceWindow(
    date,
    slots,
    req.body?.attendanceStartTime,
    req.body?.attendanceEndTime,
  );

  if (!venueId || !date || !eventName || !hostClub || !description || !eligibility || !studentCoordinators || slots.length === 0) {
    return res.status(400).json({ message: 'venueId, date, eventName, hostClub, description, eligibility, studentCoordinators, and timeSlots are required.' });
  }
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) {
    return res.status(400).json({ message: 'capacity must be a positive whole number.' });
  }
  if (!Number.isInteger(feedbackDeadlineHours) || feedbackDeadlineHours < 1 || feedbackDeadlineHours > 720) {
    return res.status(400).json({ message: 'feedbackDeadlineHours must be an integer between 1 and 720.' });
  }
  if (registrationDeadline && Number.isNaN(registrationDeadline.getTime())) {
    return res.status(400).json({ message: 'registrationDeadline must be a valid date and time.' });
  }
  if (!attendanceWindow) {
    return res.status(400).json({ message: 'Attendance window must contain valid start and end times, with end after start.' });
  }

  if (['student_coordinator', 'faculty_coordinator'].includes(req.user.role)
    && !req.user.societyIds.some((id) => Number(id) === hostClub)) {
    return res.status(403).json({ message: 'You can only create events for societies assigned to your account.' });
  }
  if (req.user.role === 'faculty_coordinator' && !req.user.department) {
    return res.status(400).json({ message: 'Your account must have a department before creating an event.' });
  }

  const isStudentRequest = req.user.role === 'student_coordinator';
  const assignedFacultyCoordinators = isStudentRequest
    ? await userModel.findFacultyCoordinatorsForStudent(req.user.id)
    : (req.user.role === 'faculty_coordinator'
      ? [{ id: req.user.id, name: req.user.name, email: req.user.email }]
      : []);
  if (isStudentRequest && assignedFacultyCoordinators.length === 0) {
    return res.status(400).json({ message: 'No faculty coordinator has granted this account event-approval access.' });
  }

  const activeBookings = await venueBookingModel.findAllActiveBookings();
  const hasConflict = activeBookings.some((booking) => bookingOverlaps(booking, venueId, date, slots[0].startTime, slots[0].endTime));
  if (hasConflict) {
    return res.status(409).json({ message: 'event overlaps with another event' });
  }

  // Approval Routing:
  // Student -> assigned Faculty -> Principal. Faculty department events go to Principal.
  const isDeptOrHod = ['hod', 'faculty_coordinator'].includes(req.user.role);
  const initialStatus = isDeptOrHod ? 'pending_principal' : 'pending_faculty';
  const initialReviewerRole = isDeptOrHod ? 'principal' : 'faculty_coordinator';

  const booking = await venueBookingModel.createBooking({
    venueId,
    date,
    timeSlots: slots,
    eventName,
    hostClub,
    photo,
    photoFileName,
    description,
    eligibility,
    capacity,
    registrationDeadline,
    attendanceStartTime: attendanceWindow.start,
    attendanceEndTime: attendanceWindow.end,
    feedbackDeadlineHours,
    studentCoordinators,
    hostDepartment: req.user.role === 'faculty_coordinator' ? req.user.department : '',
    requestedBy: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    },
    assignedFacultyCoordinator: assignedFacultyCoordinators[0] || {},
    assignedFacultyCoordinators,
    status: initialStatus,
    currentReviewerRole: initialReviewerRole,
    reviewTrail: [],
    changeRequest: {
      fromRole: '',
      notes: '',
      updatedAt: null,
    },
  });

  return res.status(201).json({
    booking: toBookingResponse(booking),
    notification: {
      role: initialReviewerRole,
      message: `A new event approval request is waiting for ${initialReviewerRole === 'principal' ? 'Principal/Dean' : 'Faculty'} approval.`,
    },
  });
});

router.patch('/:bookingId/decision', async (req, res) => {
  if (!['faculty_coordinator', 'hod', 'principal', 'dean'].includes(req.user.role)) {
    return res.status(403).json({ message: 'Only faculty coordinators, HODs, and principals can review booking requests.' });
  }

  const decision = String(req.body?.decision || '').trim().toLowerCase();
  const notes = String(req.body?.notes || '').trim();
  if (!['allow', 'disallow'].includes(decision)) {
    return res.status(400).json({ message: 'decision must be allow or disallow.' });
  }

  const booking = await findBookingOr404(req, res);
  if (!booking) {
    return;
  }

  const isPrincipalRole = ['principal', 'dean'].includes(req.user.role);
  const isFacultyOrHodRole = ['faculty_coordinator', 'hod'].includes(req.user.role);
  if (req.user.role === 'faculty_coordinator'
    && (booking.currentReviewerRole !== 'faculty_coordinator'
      || !booking.assignedFacultyCoordinators.some((coordinator) => coordinator.id === req.user.id))) {
    return res.status(403).json({ message: 'This request is not assigned to your faculty account.' });
  }

  const reviewTrail = [...booking.reviewTrail, {
    role: req.user.role,
    decision,
    notes,
    reviewedBy: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
    },
    reviewedAt: new Date(),
  }];

  let status = booking.status;
  let currentReviewerRole = booking.currentReviewerRole;
  let changeRequest = booking.changeRequest;
  let approvedAt = booking.approvedAt;
  let emailNotification = null;
  let shouldNotify = false;

  if (decision === 'allow') {
    if (booking.currentReviewerRole === 'faculty_coordinator' && isFacultyOrHodRole) {
      // Student request approved by Faculty -> moves to Principal approval
      status = 'pending_principal';
      currentReviewerRole = 'principal';
    } else {
      // Principal approval (or override approval) -> Final Approval!
      status = 'approved';
      currentReviewerRole = null;
      approvedAt = new Date();

      shouldNotify = true; // Always notify students when event receives final approval
    }
    changeRequest = {
      fromRole: '',
      notes: '',
      updatedAt: null,
    };
  } else {
    status = 'revision_requested';
    currentReviewerRole = isFacultyOrHodRole ? 'student_coordinator' : 'faculty_coordinator';
    changeRequest = {
      fromRole: req.user.role,
      notes,
      updatedAt: new Date(),
    };
  }

  const updatedBooking = await venueBookingModel.updateBooking(booking.id, {
    status,
    currentReviewerRole,
    changeRequest,
    reviewTrail,
    approvedAt,
  });

  if (shouldNotify) {
    try {
      emailNotification = await sendEventCreatedNotifications(updatedBooking);
    } catch (error) {
      console.error('Failed to send approved event notifications:', error);
      emailNotification = { sent: 0, skipped: true, reason: 'notification-error' };
    }
  }

  return res.json({
    booking: toBookingResponse(updatedBooking),
    notification: {
      role: updatedBooking.currentReviewerRole || 'student_coordinator',
      message: decision === 'allow'
        ? (status === 'approved' ? 'Event approval request has received FINAL APPROVAL and is live!' : 'Event approval request moved to Principal approval.')
        : 'Event approval request was returned with requested changes.',
    },
      emailNotification,
  });
});

router.patch('/:bookingId/resubmit', async (req, res) => {
  const booking = await findBookingOr404(req, res);
  if (!booking) {
    return;
  }

  const canResubmitAsStudent = req.user.role === 'student_coordinator';
  const canResubmitAsFaculty = ['faculty_coordinator', 'hod'].includes(req.user.role);

  if (!canResubmitAsStudent && !canResubmitAsFaculty) {
    return res.status(403).json({ message: 'You cannot resubmit this request in its current state.' });
  }
  if (booking.requestedBy?.id !== req.user.id) {
    return res.status(403).json({ message: 'You can only resubmit your own event request.' });
  }

  const venueId = Number(req.body?.venueId || booking.venueId);
  const date = String(req.body?.date || booking.date || '').trim();
  const eventName = String(req.body?.eventName || booking.eventName).trim();
  const hostClub = Number(req.body?.hostClub || booking.hostClub);
  const photo = String(req.body?.photo || booking.photo || '').trim();
  const photoFileName = String(req.body?.photoFileName || booking.photoFileName || '').trim();
  const description = String(req.body?.description || booking.description || '').trim();
  const eligibility = String(req.body?.eligibility || booking.eligibility || '').trim();
  const capacity = req.body?.capacity == null || req.body.capacity === ''
    ? (booking.capacity ?? null)
    : Number(req.body.capacity);
  const registrationDeadline = req.body?.registrationDeadline
    ? new Date(req.body.registrationDeadline)
    : booking.registrationDeadline;
  const studentCoordinators = String(req.body?.studentCoordinators || booking.studentCoordinators || '').trim();
  const slots = normalizeSlots(req.body?.timeSlots || booking.timeSlots);
  const attendanceWindow = getAttendanceWindow(
    date,
    slots,
    req.body?.attendanceStartTime,
    req.body?.attendanceEndTime,
    { start: booking.attendanceStartTime, end: booking.attendanceEndTime },
  );

  if (!venueId || !date || !eventName || !hostClub || !description || !eligibility || !studentCoordinators || slots.length === 0) {
    return res.status(400).json({ message: 'venueId, date, eventName, hostClub, description, eligibility, studentCoordinators, and timeSlots are required.' });
  }
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1)) {
    return res.status(400).json({ message: 'capacity must be a positive whole number.' });
  }
  if (registrationDeadline && Number.isNaN(new Date(registrationDeadline).getTime())) {
    return res.status(400).json({ message: 'registrationDeadline must be a valid date and time.' });
  }
  if (!attendanceWindow) {
    return res.status(400).json({ message: 'Attendance window must contain valid start and end times, with end after start.' });
  }

  if (['student_coordinator', 'faculty_coordinator'].includes(req.user.role)
    && !req.user.societyIds.some((id) => Number(id) === hostClub)) {
    return res.status(403).json({ message: 'You can only create events for societies assigned to your account.' });
  }
  if (req.user.role === 'faculty_coordinator' && !req.user.department) {
    return res.status(400).json({ message: 'Your account must have a department before creating an event.' });
  }

  const assignedFacultyCoordinators = req.user.role === 'student_coordinator'
    ? await userModel.findFacultyCoordinatorsForStudent(req.user.id)
    : [{ id: req.user.id, name: req.user.name, email: req.user.email }];
  if (req.user.role === 'student_coordinator' && assignedFacultyCoordinators.length === 0) {
    return res.status(400).json({ message: 'No faculty coordinator has granted this account event-approval access.' });
  }

  const activeBookings = await venueBookingModel.findAllActiveBookings();
  const hasConflict = activeBookings.some((existingBooking) => bookingOverlaps(existingBooking, venueId, date, slots[0].startTime, slots[0].endTime, booking.id));

  if (hasConflict) {
    return res.status(409).json({ message: 'event overlaps with another event' });
  }

  const status = req.user.role === 'student_coordinator' ? 'pending_faculty' : 'pending_principal';
  const currentReviewerRole = req.user.role === 'student_coordinator' ? 'faculty_coordinator' : 'principal';
  const changeRequest = {
    fromRole: '',
    notes: '',
    updatedAt: null,
  };
  const reviewTrail = [...booking.reviewTrail, {
    role: req.user.role,
    decision: 'resubmitted',
    notes: String(req.body?.notes || '').trim(),
    reviewedBy: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
    },
    reviewedAt: new Date(),
  }];

  const updatedBooking = await venueBookingModel.updateBooking(booking.id, {
    venueId,
    date,
    timeSlots: slots,
    eventName,
    hostClub,
    photo,
    photoFileName,
    description,
    eligibility,
    capacity,
    registrationDeadline,
    attendanceStartTime: attendanceWindow.start,
    attendanceEndTime: attendanceWindow.end,
    studentCoordinators,
    hostDepartment: req.user.role === 'faculty_coordinator' ? req.user.department : booking.hostDepartment,
    assignedFacultyCoordinator: assignedFacultyCoordinators[0] || {},
    assignedFacultyCoordinators,
    status,
    currentReviewerRole,
    changeRequest,
    reviewTrail,
  });

  return res.json({
    booking: toBookingResponse(updatedBooking),
    notification: {
      role: updatedBooking.currentReviewerRole,
      message: 'Event approval request was resubmitted after changes.',
    },
  });
});

router.patch('/:bookingId/attendance-window', async (req, res) => {
  if (req.user.role !== 'faculty_coordinator') {
    return res.status(403).json({ message: 'Only faculty coordinators can edit attendance windows.' });
  }

  const booking = await findBookingOr404(req, res);
  if (!booking) return;

  const attendanceStartTime = new Date(req.body?.attendanceStartTime);
  const attendanceEndTime = new Date(req.body?.attendanceEndTime);
  if (Number.isNaN(attendanceStartTime.getTime())
    || Number.isNaN(attendanceEndTime.getTime())
    || attendanceEndTime <= attendanceStartTime) {
    return res.status(400).json({ message: 'Attendance window must contain valid start and end times, with end after start.' });
  }

  const updatedBooking = await venueBookingModel.updateBooking(booking.id, {
    attendanceStartTime,
    attendanceEndTime,
  });
  return res.json({ booking: toBookingResponse(updatedBooking) });
});

router.patch('/:bookingId/photo', async (req, res) => {
  const booking = await findBookingOr404(req, res);
  if (!booking) {
    return;
  }

  if (req.user.id !== booking.requestedBy?.id) {
    return res.status(403).json({ message: 'You can only update photos for your own booking requests.' });
  }

  if (booking.status !== 'approved') {
    return res.status(400).json({ message: 'Photo updates are only available for approved bookings.' });
  }

  if (String(booking.date || '') < getTodayDate()) {
    return res.status(400).json({ message: 'Photo updates are only available for today or future bookings.' });
  }

  const photo = String(req.body?.photo || '').trim();
  const photoFileName = String(req.body?.photoFileName || '').trim();

  if (!photo) {
    return res.status(400).json({ message: 'photo is required.' });
  }

  const updatedBooking = await venueBookingModel.updateBooking(booking.id, {
    photo,
    photoFileName,
  });

  return res.json({
    booking: toBookingResponse(updatedBooking),
    message: 'Event\'s poster photo updated successfully.',
  });
});

module.exports = router;