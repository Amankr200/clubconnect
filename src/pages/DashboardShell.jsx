import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Info, MessageSquarePlus, SquareX } from 'lucide-react';
import { useAuth, ROLE_META } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import clubConnectLogo from '../assets/clubconnectlogo.png';
import { getMyVenueBookings, getVenueBookingInbox, decideVenueBooking, resubmitVenueBooking, updateVenueBookingPhoto } from '../api/venueBookings.js';
import {
  cancelEventRegistration,
  getMyEventRegistrations,
  getMyEventFeedback,
  submitEventFeedback,
} from '../api/eventRegistrations.js';
import AttendanceWindowEditor from '../components/AttendanceWindowEditor.jsx';
import AttendanceManagementPage from './AttendanceManagementPage.jsx';
import EventPassesPage from './EventPassesPage.jsx';
import VenueBookingModal from '../components/VenueBookingModal.jsx';
import AddSocietyModal from '../components/AddSocietyModal.jsx';
import AddUserModal from '../components/AddUserModal.jsx';
import UserManagementModal from '../components/UserManagementModal.jsx';
import { CertificateManagementPage, MyCertificatesPage } from './CertificatePages.jsx';
import './DashboardShell.css';

function IconAction({ label, tooltip, icon: Icon, onClick, disabled = false }) {
  return (
    <button
      className="registered-action-button"
      type="button"
      aria-label={label}
      title={tooltip}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
    >
      <Icon size={18} strokeWidth={2} aria-hidden="true" />
    </button>
  );
}

function getStudentAttendanceLabel(status) {
  if (status === 'PRESENT') return 'Present';
  if (status === 'ATTENDANCE_WINDOW_CLOSED') return 'Absent';
  return 'Attendance Pending';
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result || '');
    reader.onerror = () => reject(new Error('Unable to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export default function DashboardShell({ onNavigateHome }) {
  const { user, token, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState('');
  const [isVenueModalOpen, setIsVenueModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState(null);
  const [isAddSocietyModalOpen, setIsAddSocietyModalOpen] = useState(false);
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);
  const [isUserManagementModalOpen, setIsUserManagementModalOpen] = useState(false);
  const manageableUserRoles = user?.role === 'admin'
    ? ['admin', 'student_coordinator', 'faculty_coordinator', 'hod', 'principal', 'dean']
    : ['hod', 'dean', 'principal'].includes(user?.role)
      ? ['student_coordinator', 'faculty_coordinator']
      : user?.role === 'faculty_coordinator'
        ? ['student_coordinator']
        : [];

  // Shared Data States
  const [inbox, setInbox] = useState([]);
  const [myRequests, setMyRequests] = useState([]);
  const [selectedNotes, setSelectedNotes] = useState({});
  const [selectedPhotoBookingId, setSelectedPhotoBookingId] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoFileName, setPhotoFileName] = useState('');
  const [photoUpdateError, setPhotoUpdateError] = useState('');
  const [photoUpdateSaving, setPhotoUpdateSaving] = useState(false);

  // Admin Data States
  const [societyRegs, setSocietyRegs] = useState([]);
  const [adminVenues, setAdminVenues] = useState([]);
  const [bugReports, setBugReports] = useState([]);
  const [weeklyEvents, setWeeklyEvents] = useState([]);
  const [eventRegistrations, setEventRegistrations] = useState([]);
  const [studentFeedbacks, setStudentFeedbacks] = useState([]);
  const [feedbackDraft, setFeedbackDraft] = useState({
    overallRating: '5',
    organisationRating: '5',
    contentRating: '5',
    writtenFeedback: '',
    suggestions: '',
  });
  const [feedbackSummary, setFeedbackSummary] = useState([]);
  const [feedbackResponses, setFeedbackResponses] = useState([]);
  const [selectedFeedbackEventId, setSelectedFeedbackEventId] = useState(null);
  const [feedbackInsightsLoading, setFeedbackInsightsLoading] = useState(false);
  const [feedbackInsightsError, setFeedbackInsightsError] = useState('');
  const [feedbackModalEvent, setFeedbackModalEvent] = useState(null);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [registrationError, setRegistrationError] = useState('');
  const [selectedRegisteredEvent, setSelectedRegisteredEvent] = useState(null);
  const [registeredEventsFilter, setRegisteredEventsFilter] = useState('all');
  const [registeredEventsSort, setRegisteredEventsSort] = useState('recent');
  const [registeredEventsSortOpen, setRegisteredEventsSortOpen] = useState(false);
  const registeredEventsSortRef = useRef(null);
  const activeEventRegistrations = eventRegistrations.filter(
    (registration) => registration.registrationStatus === 'REGISTERED',
  );
  const feedbackByEventId = useMemo(() => Object.fromEntries(
    (studentFeedbacks || []).map((entry) => [entry.eventId, entry])
  ), [studentFeedbacks]);
  const filteredRegisteredEvents = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const filtered = activeEventRegistrations.filter((registration) => {
      if (registeredEventsFilter === 'present') {
        return registration.attendanceStatus === 'PRESENT';
      }
      if (registeredEventsFilter === 'absent') {
        return registration.attendanceStatus === 'ATTENDANCE_WINDOW_CLOSED';
      }
      if (registeredEventsFilter === 'upcoming') {
        const eventDate = new Date(`${registration.date}T00:00:00`);
        return Number.isFinite(eventDate.getTime())
          && eventDate >= today
          && registration.attendanceStatus !== 'PRESENT'
          && registration.attendanceStatus !== 'ATTENDANCE_WINDOW_CLOSED';
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const aTime = a.registeredAt ? new Date(a.registeredAt).getTime() : 0;
      const bTime = b.registeredAt ? new Date(b.registeredAt).getTime() : 0;
      const aRegistrationTime = Number.isFinite(aTime) ? aTime : 0;
      const bRegistrationTime = Number.isFinite(bTime) ? bTime : 0;
      if (aRegistrationTime !== bRegistrationTime) {
        return registeredEventsSort === 'oldest'
          ? aRegistrationTime - bRegistrationTime
          : bRegistrationTime - aRegistrationTime;
      }
      return registeredEventsSort === 'oldest'
        ? Number(a.id) - Number(b.id)
        : Number(b.id) - Number(a.id);
    });
  }, [activeEventRegistrations, registeredEventsFilter, registeredEventsSort]);

  useEffect(() => {
    if (!registeredEventsSortOpen) return undefined;

    const handleOutsideClick = (event) => {
      if (registeredEventsSortRef.current && !registeredEventsSortRef.current.contains(event.target)) {
        setRegisteredEventsSortOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') setRegisteredEventsSortOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [registeredEventsSortOpen]);

  // Faculty & Society Data States
  const [mySociety, setMySociety] = useState({
    name: 'ACM',
    fullName: 'ACM Student Chapter',
    description: 'Premier computing society focusing on algorithms, hackathons, and software engineering.',
    vision: 'To foster innovation, creativity, and technical excellence.',
    mission: 'Organize workshops, hackathons, and community events.',
    banner: 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=800',
    logo: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=150',
    rating: 4.8,
    facultyCoordinator: { name: 'Dr. Ananya Sharma', email: 'ananya@bpit.ac.in' },
    studentCoordinators: [{ name: 'Aman Kumar', enrollmentNumber: '00123456', email: 'aman@bpit.ac.in' }],
  });
  const [clubs, setClubs] = useState([]);
  const [societyUpdateError, setSocietyUpdateError] = useState('');
  const [societyUpdateSuccess, setSocietyUpdateSuccess] = useState('');
  const [societyUpdateSaving, setSocietyUpdateSaving] = useState(false);
  const [societyLookupName, setSocietyLookupName] = useState('#Define');
  const [societyLookupStatus, setSocietyLookupStatus] = useState('idle');
  const [selectedEditFields, setSelectedEditFields] = useState([]);

  const [expandedBookingIds, setExpandedBookingIds] = useState(new Set());
  const MAX_PHOTO_SIZE_MB = 5;
  const MAX_PHOTO_SIZE_BYTES = MAX_PHOTO_SIZE_MB * 1024 * 1024;

  const toggleExpandBooking = (id) => {
    setExpandedBookingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getTodayDate = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const canUpdatePhoto = (booking) => booking.status === 'approved' && String(booking.date || '') >= getTodayDate();

  const handleApprovedBookingClick = (booking) => {
    if (!canUpdatePhoto(booking)) {
      return;
    }

    setSelectedPhotoBookingId((prev) => (prev === booking.id ? null : booking.id));
    setPhotoPreview('');
    setPhotoFileName('');
    setPhotoUpdateError('');
  };

  const handlePhotoSelection = (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      setPhotoPreview('');
      setPhotoFileName('');
      setPhotoUpdateError('');
      return;
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      setPhotoPreview('');
      setPhotoFileName('');
      setPhotoUpdateError(`Photo must be ${MAX_PHOTO_SIZE_MB} MB or smaller.`);
      event.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setPhotoPreview(String(reader.result || ''));
      setPhotoFileName(file.name);
      setPhotoUpdateError('');
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoUpdate = async () => {
    const booking = myRequests.find((item) => item.id === selectedPhotoBookingId);
    if (!booking) {
      return;
    }

    if (!photoPreview) {
      setPhotoUpdateError('Choose a new photo before saving.');
      return;
    }

    setPhotoUpdateSaving(true);
    setPhotoUpdateError('');

    try {
      await updateVenueBookingPhoto(token, booking.id, {
        photo: photoPreview,
        photoFileName,
      });
      setSelectedPhotoBookingId(null);
      setPhotoPreview('');
      setPhotoFileName('');
      await refreshData();
    } catch (error) {
      setPhotoUpdateError(error.message || 'Failed to update photo. Please try again.');
    } finally {
      setPhotoUpdateSaving(false);
    }
  };

  const normalizeSocietyRecord = (society) => ({
    name: society?.name || '',
    fullName: society?.fullName || '',
    description: society?.description || '',
    vision: society?.vision || '',
    mission: society?.mission || '',
    banner: society?.banner || '',
    logo: society?.logo || '',
    rating: society?.rating || 4.8,
    facultyCoordinator: society?.facultyCoordinator || { name: '', email: '' },
    studentCoordinators: Array.isArray(society?.studentCoordinators) && society.studentCoordinators.length > 0
      ? society.studentCoordinators.map((coordinator) => ({
          name: coordinator?.name || '',
          enrollmentNumber: coordinator?.enrollmentNumber || '',
          email: coordinator?.email || '',
        }))
      : [{ name: '', enrollmentNumber: '', email: '' }],
  });

  useEffect(() => {
    if (!societyLookupName.trim()) {
      setSocietyLookupStatus('idle');
      setSelectedEditFields([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSocietyLookupStatus('checking');
      setSocietyUpdateError('');
      setSocietyUpdateSuccess('');

      try {
        const response = await fetch(`/api/societies/${encodeURIComponent(societyLookupName.trim())}`);
        const data = await response.json().catch(() => ({}));

        if (!response.ok || !data.society) {
          setSocietyLookupStatus('not-found');
          setSelectedEditFields([]);
          return;
        }

        setMySociety((prev) => ({
          ...prev,
          ...normalizeSocietyRecord(data.society),
          name: data.society.name || prev.name,
        }));
        setSocietyLookupStatus('found');
      } catch (error) {
        setSocietyLookupStatus('not-found');
        setSelectedEditFields([]);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [societyLookupName]);

  useEffect(() => {
    const fetchClubs = async () => {
      try {
        const response = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/societies`);

        if (!response.ok) {
          throw new Error("Failed to fetch societies");
        }

        const data = await response.json();
        setClubs(data.societies || []);
      } catch (error) {
        console.error("Error fetching societies:", error);
        setClubs([]);
      }
    };

    fetchClubs();
  }, []);

  const getClubName = (clubId) => {
    return (
      clubs.find(
        (club) => String(club.id) === String(clubId)
      )?.name || "Unknown club"
    );
  };

  const toggleEditField = (field) => {
    setSelectedEditFields((prev) => (
      prev.includes(field) ? prev.filter((item) => item !== field) : [...prev, field]
    ));
  };

  const handleSocietyImageSelection = async (event, field) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      setSocietyUpdateError('Image must be 5 MB or smaller.');
      event.target.value = '';
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setMySociety((prev) => ({ ...prev, [field]: dataUrl }));
      setSocietyUpdateError('');
      setSocietyUpdateSuccess('');
    } catch (error) {
      setSocietyUpdateError(error.message || 'Unable to read selected image.');
    }
  };

  const updateStudentCoordinator = (index, field, value) => {
    setMySociety((prev) => ({
      ...prev,
      studentCoordinators: prev.studentCoordinators.map((coordinator, coordinatorIndex) => (
        coordinatorIndex === index ? { ...coordinator, [field]: value } : coordinator
      )),
    }));
  };

  const addStudentCoordinator = () => {
    setMySociety((prev) => ({
      ...prev,
      studentCoordinators: [...prev.studentCoordinators, { name: '', enrollmentNumber: '', email: '' }],
    }));
  };

  const removeStudentCoordinator = (index) => {
    setMySociety((prev) => ({
      ...prev,
      studentCoordinators: prev.studentCoordinators.filter((_, coordinatorIndex) => coordinatorIndex !== index),
    }));
  };

  const handleSaveSocietyUpdates = async () => {
    if (!token || !mySociety.name) {
      setSocietyUpdateError('Unable to save because the society identity is missing.');
      return;
    }

    if (selectedEditFields.length === 0) {
      setSocietyUpdateError('Select at least one field to update.');
      return;
    }

    setSocietyUpdateSaving(true);
    setSocietyUpdateError('');
    setSocietyUpdateSuccess('');

    try {
      const payload = {};
      if (selectedEditFields.includes('fullName')) payload.fullName = mySociety.fullName;
      if (selectedEditFields.includes('description')) payload.description = mySociety.description;
      if (selectedEditFields.includes('vision')) payload.vision = mySociety.vision;
      if (selectedEditFields.includes('mission')) payload.mission = mySociety.mission;
      if (selectedEditFields.includes('banner')) payload.banner = mySociety.banner;
      if (selectedEditFields.includes('logo')) payload.logo = mySociety.logo;
      if (selectedEditFields.includes('facultyCoordinator')) payload.facultyCoordinator = mySociety.facultyCoordinator || { name: '', email: '' };
      if (selectedEditFields.includes('studentCoordinators')) {
        payload.studentCoordinators = (mySociety.studentCoordinators || [])
          .filter((coordinator) => coordinator?.name?.trim() || coordinator?.enrollmentNumber?.trim() || coordinator?.email?.trim())
          .map((coordinator) => ({
            name: coordinator.name?.trim() || '',
            enrollmentNumber: coordinator.enrollmentNumber?.trim() || '',
            email: coordinator.email?.trim() || '',
          }));
      }

      const response = await fetch(`/api/societies/${encodeURIComponent(mySociety.name)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Failed to update society.');
      }

      setMySociety((prev) => ({
        ...prev,
        ...data.society,
        facultyCoordinator: data.society?.facultyCoordinator || prev.facultyCoordinator,
        studentCoordinators: data.society?.studentCoordinators || prev.studentCoordinators,
      }));
      setSocietyUpdateSuccess('Society details updated successfully.');
    } catch (error) {
      setSocietyUpdateError(error.message || 'Failed to update society.');
    } finally {
      setSocietyUpdateSaving(false);
    }
  };

  // 24h Story Publishing State
  const [storyTitle, setStoryTitle] = useState('');
  const [storyMediaUrl, setStoryMediaUrl] = useState('');
  const [storyMsg, setStoryMsg] = useState('');
  const [storyInputMode, setStoryInputMode] = useState('file');
  const [storyMediaType, setStoryMediaType] = useState('image');
  const [storyFilePreview, setStoryFilePreview] = useState('');

  const handleStoryFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVid = file.type.startsWith('video/');
    setStoryMediaType(isVid ? 'video' : 'image');
    const reader = new FileReader();
    reader.onload = () => {
      setStoryFilePreview(String(reader.result || ''));
      setStoryMediaUrl(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  // History Filter
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all', '3m', '6m'

  // Coordinator Assignment State (HOD)
  const [assignDept, setAssignDept] = useState('CSE');
  const [assignFaculty, setAssignFaculty] = useState('Dr. Ananya Sharma');
  const [assignStudent, setAssignStudent] = useState('Aman Kumar');
  const [assignMsg, setAssignMsg] = useState('');

  const meta = ROLE_META[user?.role] || {
    label: 'User',
    emoji: '👤',
    color: '#6366f1',
    description: 'Your personalized dashboard',
  };

  // Set default active tab based on role
  useEffect(() => {
    if (user?.role === 'admin') setActiveTab('registrations');
    else if (user?.role === 'student_coordinator') setActiveTab('my_bookings');
    else if (user?.role === 'faculty_coordinator') setActiveTab('approvals');
    else if (user?.role === 'hod') setActiveTab('dept_approvals');
    else if (user?.role === 'principal' || user?.role === 'principal_dean') setActiveTab('final_approvals');
    else if (user?.role === 'dean') setActiveTab('dean_overview');
    else if (user?.role === 'student') setActiveTab('student_overview');
  }, [user?.role]);

  // Fetch role-specific backend data
  const refreshData = async () => {
    if (!token) return;

    if (user?.role === 'student') {
      Promise.all([
        getMyEventRegistrations(token).catch(() => []),
        getMyEventFeedback(token).catch(() => ({ feedback: [] })),
      ])
        .then(([registrations, feedbackResponse]) => {
          setEventRegistrations(registrations || []);
          setStudentFeedbacks((feedbackResponse && Array.isArray(feedbackResponse.feedback)) ? feedbackResponse.feedback : []);
        })
        .catch(() => {
          setEventRegistrations([]);
          setStudentFeedbacks([]);
        });
    }

    if (['faculty_coordinator', 'hod', 'principal', 'principal_dean', 'dean'].includes(user?.role)) {
      getVenueBookingInbox(token).then((data) => setInbox(data.bookings || [])).catch(() => {});
    }

    if (['faculty_coordinator', 'hod', 'admin', 'principal', 'principal_dean', 'dean'].includes(user?.role)) {
      fetch(`${import.meta.env.VITE_API_URL || '/api'}/feedback/summary`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (response) => {
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.message || 'Unable to load feedback insights.');
          setFeedbackSummary(Array.isArray(data.summary) ? data.summary : []);
        })
        .catch(() => setFeedbackSummary([]));
    }

    if (['student_coordinator', 'faculty_coordinator', 'hod'].includes(user?.role)) {
      getMyVenueBookings(token).then((data) => setMyRequests(data.bookings || [])).catch(() => {});
    }

    if (user?.role === 'admin') {
      fetch(`${import.meta.env.VITE_API_URL || '/api'}/admin/society-registrations`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json()).then((d) => setSocietyRegs(d.registrations || [])).catch(() => {});

      fetch(`${import.meta.env.VITE_API_URL || '/api'}/admin/venues`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json()).then((d) => setAdminVenues(d.venues || [])).catch(() => {});

      fetch(`${import.meta.env.VITE_API_URL || '/api'}/bugs`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json()).then((d) => setBugReports(d.bugs || [])).catch(() => {});

      fetch(`${import.meta.env.VITE_API_URL || '/api'}/admin/weekly-events`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json()).then((d) => setWeeklyEvents(d.weeklyEvents || [])).catch(() => {});
    }
  };

  const handleCancelEventRegistration = async (registration) => {
    setRegistrationError('');
    try {
      await cancelEventRegistration(token, registration.id);
      await refreshData();
    } catch (error) {
      setRegistrationError(error.message);
    }
  };

  const loadFeedbackResponses = async (eventId) => {
    setSelectedFeedbackEventId(eventId);
    setFeedbackInsightsLoading(true);
    setFeedbackInsightsError('');

    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/events/${encodeURIComponent(eventId)}/feedback/responses`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to load feedback responses.');
      setFeedbackResponses(Array.isArray(data.responses) ? data.responses : []);
    } catch (error) {
      setFeedbackResponses([]);
      setFeedbackInsightsError(error.message || 'Unable to load feedback responses.');
    } finally {
      setFeedbackInsightsLoading(false);
    }
  };

  const openFeedbackForm = (registration) => {
    const existing = feedbackByEventId[registration.eventId];
    if (existing?.feedback) {
      setFeedbackDraft({
        overallRating: String(existing.feedback.overallRating || 5),
        organisationRating: String(existing.feedback.organisationRating || 5),
        contentRating: String(existing.feedback.contentRating || 5),
        writtenFeedback: existing.feedback.writtenFeedback || '',
        suggestions: existing.feedback.suggestions || '',
      });
    } else {
      setFeedbackDraft({
        overallRating: '5',
        organisationRating: '5',
        contentRating: '5',
        writtenFeedback: '',
        suggestions: '',
      });
    }
    setFeedbackModalEvent(registration);
    setFeedbackError('');
  };

  const handleFeedbackSubmit = async () => {
    if (!feedbackModalEvent) return;

    const payload = {
      overallRating: Number(feedbackDraft.overallRating),
      organisationRating: Number(feedbackDraft.organisationRating),
      contentRating: Number(feedbackDraft.contentRating),
      writtenFeedback: feedbackDraft.writtenFeedback,
      suggestions: feedbackDraft.suggestions,
    };

    if ([payload.overallRating, payload.organisationRating, payload.contentRating].some((value) => !Number.isInteger(value) || value < 1 || value > 5)) {
      setFeedbackError('Each rating must be an integer from 1 to 5.');
      return;
    }

    setFeedbackSubmitting(true);
    setFeedbackError('');

    try {
      await submitEventFeedback(token, feedbackModalEvent.eventId, payload);
      setFeedbackModalEvent(null);
      await refreshData();
    } catch (error) {
      setFeedbackError(error.message || 'Unable to submit feedback.');
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, [token, user?.role]);

  // Decision Handler
  const handleDecision = async (bookingId, decision) => {
    const notes = selectedNotes[bookingId] || '';
    await decideVenueBooking(token, bookingId, decision, notes);
    setSelectedNotes((prev) => ({ ...prev, [bookingId]: '' }));
    await refreshData();
  };

  // Resubmit Handler
  const handleResubmit = async (booking) => {
    await resubmitVenueBooking(token, booking.id, {
      ...booking,
      notes: selectedNotes[booking.id] || '',
    });
    setSelectedNotes((prev) => ({ ...prev, [booking.id]: '' }));
    await refreshData();
  };

  // Publish Story Handler
  const handlePublishStory = async (e) => {
    e.preventDefault();
    setStoryMsg('');
    const finalMedia = storyInputMode === 'file' ? storyFilePreview : storyMediaUrl;
    if (!finalMedia) {
      setStoryMsg('⚠️ Please select a photo or video file, or enter a media URL.');
      return;
    }

    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/stories`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: storyTitle,
          mediaUrl: finalMedia,
          mediaType: storyMediaType,
        }),
      });
      const contentType = res.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        throw new Error('Backend server needs restart. Please restart your backend terminal (npm start inside backend/).');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to publish story.');
      setStoryMsg('✅ Story published live on landing page for 24 hours!');
      setStoryTitle('');
      setStoryMediaUrl('');
      setStoryFilePreview('');
    } catch (err) {
      setStoryMsg(`⚠️ ${err.message}`);
    }
  };


  // CSV Export Handler
  const handleExportCSV = () => {
    const headers = ['Event Name', 'Host Club', 'Date', 'Time Slot', 'Venue', 'Status', 'Registered Count'];
    const rows = (myRequests.length > 0 ? myRequests : [
      { eventName: 'ACM Hackathon 2026', hostClub: 'ACM', date: '2026-06-15', timeSlots: [{ startTime: '10:00 AM', endTime: '04:00 PM' }], venueId: 1, status: 'approved', registrationCount: 250 },
      { eventName: 'DSA Bootcamp', hostClub: 'ACM', date: '2026-05-10', timeSlots: [{ startTime: '02:00 PM', endTime: '05:00 PM' }], venueId: 2, status: 'approved', registrationCount: 120 },
      { eventName: 'Web3 Tech Talk', hostClub: 'ACM', date: '2026-03-20', timeSlots: [{ startTime: '11:00 AM', endTime: '01:00 PM' }], venueId: 1, status: 'approved', registrationCount: 180 },
    ]).map((b) => [
      `"${b.eventName}"`,
      `"${b.hostClub}"`,
      `"${b.date}"`,
      `"${b.timeSlots?.[0]?.startTime || ''} - ${b.timeSlots?.[0]?.endTime || ''}"`,
      `"${b.venueName || 'Venue Not Disclosed'}"`,
      b.status,
      Number(b.registrationCount || 0),
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Event_History_${mySociety.name}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Toggle Admin Venue
  const handleToggleVenue = async (id, currentIsActive) => {
    await fetch(`${import.meta.env.VITE_API_URL || '/api'}/admin/venues/${id}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ isActive: !currentIsActive }),
    });
    refreshData();
  };

  // Toggle Bug Status
  const handleToggleBug = async (id, currentStatus) => {
    const nextStatus = currentStatus === 'open' ? 'resolved' : 'open';
    await fetch(`${import.meta.env.VITE_API_URL || '/api'}/bugs/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: nextStatus }),
    });
    refreshData();
  };

  // Approve Society Registration
  const handleApproveSociety = async (id) => {
    await fetch(`${import.meta.env.VITE_API_URL || '/api'}/admin/society-registrations/${id}/approve`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
    });
    refreshData();
  };

  // ── Profile dropdown state ──
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  // Close profile dropdown on outside click
  useEffect(() => {
    if (!profileOpen) return;
    const handleClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [profileOpen]);

  // Get initials from user name
  const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  };

  // Quick-action tabs per role for the profile dropdown
  const roleQuickActions = {
    admin: [
      { icon: '🏛️', label: 'Society Registrations', tab: 'registrations' },
      { icon: '📍', label: 'Venue Availability', tab: 'venues' },
      { icon: '🐛', label: 'Bug Reports', tab: 'bugs' },
      { icon: '📅', label: 'Weekly Events', tab: 'weekly' },
    ],
    student_coordinator: [
      { icon: '📅', label: 'My Event Requests', tab: 'my_bookings' },
      { icon: '📸', label: 'Publish 24h Story', tab: 'story' },
    ],
    faculty_coordinator: [
      { icon: '📋', label: 'Pending Approvals', tab: 'approvals' },
      { icon: '🏛️', label: 'Edit Society Page', tab: 'edit_society' },
      { icon: '📊', label: 'History & Analytics', tab: 'analytics' },
      { icon: '📜', label: 'Certificate Templates', tab: 'certificate_templates' },
      { icon: '📸', label: 'Publish 24h Story', tab: 'story' },
    ],
    hod: [
      { icon: '📋', label: 'Department Approvals', tab: 'dept_approvals' },
      { icon: '👥', label: 'Assign Coordinators', tab: 'assign' },
      { icon: '📈', label: 'Department Analytics', tab: 'dept_analytics' },
    ],
    principal: [
      { icon: '🎓', label: 'Final Approvals Queue', tab: 'final_approvals' },
      { icon: '📊', label: 'Feedback Insights', tab: 'feedback_insights' },
      { icon: '🏛️', label: 'College Analytics', tab: 'college_analytics' },
    ],
    principal_dean: [
      { icon: '🎓', label: 'Final Approvals Queue', tab: 'final_approvals' },
      { icon: '📊', label: 'Feedback Insights', tab: 'feedback_insights' },
      { icon: '🏛️', label: 'College Analytics', tab: 'college_analytics' },
    ],
    dean: [
      { icon: '🎓', label: 'Dean Overview', tab: 'dean_overview' },
      { icon: '📊', label: 'Feedback Insights', tab: 'feedback_insights' },
      { icon: '🏛️', label: 'College Analytics', tab: 'college_analytics' },
    ],
    student: [
      { icon: '🎒', label: 'Student Overview', tab: 'student_overview' },
    ],
  };
  const quickActions = roleQuickActions[user?.role] || [];

  return (
    <div className="dashboard-root" style={{ '--role-color': meta.color }}>
      {/* Glassmorphic Topbar */}
      <header className="dash-topbar">
        <div className="dash-brand" onClick={onNavigateHome}>
          <img src={clubConnectLogo} alt="ClubConnect Logo" className="dash-brand-icon-img" />
          <span className="dash-brand-name">ClubConnect</span>
        </div>

        <div className="dash-role-badge">
          <span>{meta.emoji}</span>
          <span>{meta.label}</span>
        </div>

        <div className="dash-topbar-right">
          {/* Theme Toggle */}
          <button
            className="theme-toggle-btn"
            onClick={toggleTheme}
            title={`Switch to ${theme === 'light' ? 'Dark' : 'Light'} Mode`}
          >
            {theme === 'light' ? '🌙 Dark' : '☀️ Light'}
          </button>

          {/* ── Profile Avatar + Dropdown ── */}
          <div className="dash-profile-wrap" ref={profileRef}>
            <button
              className="dash-profile-avatar-btn"
              onClick={() => setProfileOpen(v => !v)}
              aria-expanded={profileOpen}
              aria-label="Open user profile"
              id="profile-avatar-btn"
              style={{ '--role-color': meta.color }}
            >
              <span className="dash-avatar-initials" style={{ background: meta.color }}>
                {getInitials(user?.name)}
              </span>
              <span className="dash-avatar-caret" style={{ transform: profileOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▾</span>
            </button>

            {/* Dropdown Panel */}
            {profileOpen && (
              <div className="dash-profile-dropdown" role="menu">
                {/* User Identity */}
                <div className="dash-pd-identity">
                  <div className="dash-pd-avatar-lg" style={{ background: meta.color }}>
                    {getInitials(user?.name)}
                  </div>
                  <div className="dash-pd-info">
                    <span className="dash-pd-name">{user?.name}</span>
                    <span className="dash-pd-email">{user?.email}</span>
                    <span className="dash-pd-role-badge" style={{ background: `${meta.color}18`, color: meta.color, border: `1px solid ${meta.color}40` }}>
                      {meta.emoji} {meta.label}
                    </span>
                  </div>
                </div>

                <div className="dash-pd-divider" />

                {/* Quick Actions */}
                {quickActions.length > 0 && (
                  <>
                    <div className="dash-pd-section-label">Quick Actions</div>
                    <div className="dash-pd-actions">
                      {quickActions.map((action) => (
                        <button
                          key={action.tab}
                          className="dash-pd-action-btn"
                          onClick={() => { setActiveTab(action.tab); setProfileOpen(false); }}
                          role="menuitem"
                        >
                          <span className="dash-pd-action-icon">{action.icon}</span>
                          <span>{action.label}</span>
                        </button>
                      ))}
                    </div>
                    <div className="dash-pd-divider" />
                  </>
                )}

                {/* Navigation & Auth */}
                <div className="dash-pd-actions">
                  <button
                    className="dash-pd-action-btn"
                    onClick={() => { onNavigateHome(); setProfileOpen(false); }}
                    role="menuitem"
                  >
                    <span className="dash-pd-action-icon">🏠</span>
                    <span>Back to Landing</span>
                  </button>
                  <button
                    className="dash-pd-action-btn dash-pd-action-logout"
                    onClick={() => { logout(); setProfileOpen(false); }}
                    role="menuitem"
                    id="profile-logout-btn"
                  >
                    <span className="dash-pd-action-icon">🚪</span>
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Dashboard Layout: Sidebar + Main Content */}
      <div className="dash-layout-container">
        {/* Navigation Sidebar (Vertical Buttons on Left) */}
        <aside className="dash-sidebar" aria-label="Dashboard Navigation">
          <div className="dash-sidebar-header">
            <span className="dash-sidebar-title">NAVIGATION</span>
          </div>

          <nav className="dash-tabs-bar" aria-label="Dashboard views">
            {user?.role === 'admin' && (
              <>
                <button className={`dash-tab-btn ${activeTab === 'registrations' ? 'active' : ''}`} onClick={() => setActiveTab('registrations')}>
                  🏛️ Society Registrations
                </button>
                <button className="dash-tab-btn" onClick={() => setIsAddSocietyModalOpen(true)}>
                  ➕ Add New Society
                </button>
                <button className="dash-tab-btn" onClick={() => setIsAddUserModalOpen(true)}>
                  ➕ Add New User
                </button>
                <button className="dash-tab-btn" onClick={() => setIsUserManagementModalOpen(true)}>
                  👥 Update Users
                </button>
                <button className={`dash-tab-btn ${activeTab === 'venues' ? 'active' : ''}`} onClick={() => setActiveTab('venues')}>
                  📍 Venue Availability
                </button>
                <button className={`dash-tab-btn ${activeTab === 'bugs' ? 'active' : ''}`} onClick={() => setActiveTab('bugs')}>
                  🐛 Bug Reports ({bugReports.filter((b) => b.status === 'open').length})
                </button>
                <button className={`dash-tab-btn ${activeTab === 'weekly' ? 'active' : ''}`} onClick={() => setActiveTab('weekly')}>
                  📅 Weekly Events
                </button>
                <button className={`dash-tab-btn ${activeTab === 'attendance' ? 'active' : ''}`} onClick={() => setActiveTab('attendance')}>
                  📊 Attendance
                </button>
              </>
            )}

          {user?.role === 'student_coordinator' && (
              <>
                <button className={`dash-tab-btn ${activeTab === 'my_bookings' ? 'active' : ''}`} onClick={() => setActiveTab('my_bookings')}>
                  📅 My Event Requests
                </button>
                <button className={`dash-tab-btn ${activeTab === 'attendance_scanner' ? 'active' : ''}`} onClick={() => setActiveTab('attendance_scanner')}>
                  📷 Attendance Scanner
                </button>
                <button className="dash-tab-btn" onClick={() => { setSelectedPhotoBookingId(null); setEditingBooking(null); setIsVenueModalOpen(true); }}>
                  ➕ Request Event Approval
                </button>
                <button className={`dash-tab-btn ${activeTab === 'story' ? 'active' : ''}`} onClick={() => setActiveTab('story')}>
                  📸 Publish 24h Story
                </button>
              </>
            )}

          {user?.role === 'faculty_coordinator' && (
            <>
              <button className="dash-tab-btn" onClick={() => setIsAddUserModalOpen(true)}>
                ➕ Add User
              </button>
              <button className="dash-tab-btn" onClick={() => setIsUserManagementModalOpen(true)}>
                👥 Update Users
              </button>
              <button className={`dash-tab-btn ${activeTab === 'approvals' ? 'active' : ''}`} onClick={() => setActiveTab('approvals')}>
                📋 Pending Approvals ({inbox.filter((b) => b.currentReviewerRole === 'faculty_coordinator').length})
              </button>
              <button className={`dash-tab-btn ${activeTab === 'attendance_windows' ? 'active' : ''}`} onClick={() => setActiveTab('attendance_windows')}>
                ⏱ Attendance Windows
              </button>
              <button className={`dash-tab-btn ${activeTab === 'attendance' ? 'active' : ''}`} onClick={() => setActiveTab('attendance')}>
                📊 Attendance Management
              </button>
              <button className="dash-tab-btn" onClick={() => { setEditingBooking(null); setIsVenueModalOpen(true); }}>
                ➕ Book Department Event
              </button>
              <button className={`dash-tab-btn ${activeTab === 'edit_society' ? 'active' : ''}`} onClick={() => setActiveTab('edit_society')}>
                🏛️ Edit Society Page
              </button>
              <button className={`dash-tab-btn ${activeTab === 'analytics' ? 'active' : ''}`} onClick={() => setActiveTab('analytics')}>
                📊 History &amp; Analytics
              </button>
              <button className={`dash-tab-btn ${activeTab === 'feedback_insights' ? 'active' : ''}`} onClick={() => setActiveTab('feedback_insights')}>
                📣 Event Feedback
              </button>
              <button className={`dash-tab-btn ${activeTab === 'certificate_templates' ? 'active' : ''}`} onClick={() => setActiveTab('certificate_templates')}>
                📜 Certificate Templates
              </button>
              <button className={`dash-tab-btn ${activeTab === 'story' ? 'active' : ''}`} onClick={() => setActiveTab('story')}>
                📸 Publish 24h Story
              </button>
            </>
          )}

          {user?.role === 'hod' && (
            <>
              <button className="dash-tab-btn" onClick={() => setIsAddUserModalOpen(true)}>
                ➕ Add User
              </button>
              <button className="dash-tab-btn" onClick={() => setIsUserManagementModalOpen(true)}>
                👥 Update Users
              </button>
              <button className={`dash-tab-btn ${activeTab === 'dept_approvals' ? 'active' : ''}`} onClick={() => setActiveTab('dept_approvals')}>
                📋 Department Approvals
              </button>
              <button className="dash-tab-btn" onClick={() => { setEditingBooking(null); setIsVenueModalOpen(true); }}>
                ➕ Department Booking
              </button>
              <button className={`dash-tab-btn ${activeTab === 'assign' ? 'active' : ''}`} onClick={() => setActiveTab('assign')}>
                👥 Assign Coordinators
              </button>
              <button className={`dash-tab-btn ${activeTab === 'dept_analytics' ? 'active' : ''}`} onClick={() => setActiveTab('dept_analytics')}>
                📈 Department Analytics
              </button>
            </>
          )}

          {user?.role === 'principal' && (
            <>
              <button className="dash-tab-btn" onClick={() => setIsAddUserModalOpen(true)}>
                ➕ Add User
              </button>
              <button className="dash-tab-btn" onClick={() => setIsUserManagementModalOpen(true)}>
                👥 Update Users
              </button>
              <button className={`dash-tab-btn ${activeTab === 'final_approvals' ? 'active' : ''}`} onClick={() => setActiveTab('final_approvals')}>
                🎓 Final Approvals Queue ({inbox.filter((b) => b.currentReviewerRole === 'principal').length})
              </button>
              <button className={`dash-tab-btn ${activeTab === 'feedback_insights' ? 'active' : ''}`} onClick={() => setActiveTab('feedback_insights')}>
                📊 Feedback Insights
              </button>
              <button className={`dash-tab-btn ${activeTab === 'college_analytics' ? 'active' : ''}`} onClick={() => setActiveTab('college_analytics')}>
                🏛️ College &amp; Society Analytics
              </button>
            </>
          )}

          {/* ── Dean Tabs ── */}
          {user?.role === 'dean' && (
            <>
              <button className="dash-tab-btn" onClick={() => setIsAddUserModalOpen(true)}>
                ➕ Add User
              </button>
              <button className="dash-tab-btn" onClick={() => setIsUserManagementModalOpen(true)}>
                👥 Update Users
              </button>
              <button className={`dash-tab-btn ${activeTab === 'dean_overview' ? 'active' : ''}`} onClick={() => setActiveTab('dean_overview')}>
                📋 Dean Overview
              </button>
              <button className={`dash-tab-btn ${activeTab === 'feedback_insights' ? 'active' : ''}`} onClick={() => setActiveTab('feedback_insights')}>
                📊 Feedback Insights
              </button>
              <button className={`dash-tab-btn ${activeTab === 'college_analytics' ? 'active' : ''}`} onClick={() => setActiveTab('college_analytics')}>
                🏛️ College Analytics
              </button>
            </>
          )}

            {/* ── Student Tabs ── */}
            {user?.role === 'student' && (
              <>
                <button className={`dash-tab-btn ${activeTab === 'student_overview' ? 'active' : ''}`} onClick={() => setActiveTab('student_overview')}>
                  🎒 My Student Overview
                </button>
                <button className={`dash-tab-btn ${activeTab === 'event_passes' ? 'active' : ''}`} onClick={() => setActiveTab('event_passes')}>
                  🎟 My Event Passes
                </button>
                <button className={`dash-tab-btn ${activeTab === 'my_certificates' ? 'active' : ''}`} onClick={() => setActiveTab('my_certificates')}>
                  📜 My Certificates
                </button>
              </>
            )}
          </nav>
        </aside>

        {/* Main Dashboard Content Area */}
        <main className="dash-main-content">

        {/* ── ADMIN: Society Registrations ── */}
        {['faculty_coordinator', 'admin'].includes(user?.role) && activeTab === 'attendance' && (
          <AttendanceManagementPage token={token} canScan={user?.role === 'faculty_coordinator'} canManage={user?.role === 'faculty_coordinator'} />
        )}
        {user?.role === 'faculty_coordinator' && activeTab === 'certificate_templates' && (
          <CertificateManagementPage token={token} />
        )}
        {user?.role === 'student_coordinator' && activeTab === 'attendance_scanner' && (
          <AttendanceManagementPage token={token} canScan canManage={false} canViewDashboard={false} />
        )}

        {user?.role === 'admin' && activeTab === 'registrations' && (
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <h2 className="dash-card-title" style={{ marginBottom: '0.25rem' }}>🏛️ New Society Registration Approvals</h2>
                <p className="dash-card-subtitle" style={{ marginBottom: 0 }}>Review applications submitted by students and faculty, or directly add a new society to BPIT ClubConnect.</p>
              </div>
              <button className="btn-action-primary" style={{ padding: '0.65rem 1.25rem', fontSize: '0.9rem', whiteSpace: 'nowrap' }} onClick={() => setIsAddSocietyModalOpen(true)}>
                ➕ Add New Society
              </button>
            </div>
            <div className="dash-table-wrapper">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Society Name</th>
                    <th>Category</th>
                    <th>Requested By</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {societyRegs.length > 0 ? (
                    societyRegs.map((reg) => (
                      <tr key={reg.id}>
                        <td><strong>{reg.societyName}</strong></td>
                        <td>{reg.category}</td>
                        <td>{reg.requestedByName}</td>
                        <td>{reg.requestedByEmail}</td>
                        <td>
                          <span style={{ color: reg.status === 'approved' ? '#10b981' : '#f59e0b' }}>
                            {reg.status}
                          </span>
                        </td>
                        <td>
                          {reg.status === 'pending' && (
                            <button className="btn-action-primary" onClick={() => handleApproveSociety(reg.id)}>
                              Approve Society
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                        No pending society registrations found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── ADMIN: Venue Availability Override ── */}
        {user?.role === 'admin' && activeTab === 'venues' && (
          <div className="dash-card">
            <h2 className="dash-card-title">📍 Venue Availability Management</h2>
            <p className="dash-card-subtitle">Enable or disable venue availability for campus event bookings.</p>
            <div className="dash-table-wrapper">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Venue Name</th>
                    <th>Type</th>
                    <th>Location</th>
                    <th>Current Status</th>
                    <th>Toggle Availability</th>
                  </tr>
                </thead>
                <tbody>
                  {adminVenues.map((v) => (
                    <tr key={v.id}>
                      <td>#{v.id}</td>
                      <td><strong>{v.name}</strong></td>
                      <td>{v.type}</td>
                      <td>{v.location}</td>
                      <td>
                        <span style={{ color: v.isActive ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                          {v.isActive ? 'Available' : 'Unavailable / Maintenance'}
                        </span>
                      </td>
                      <td>
                        <button
                          className={v.isActive ? 'btn-action-danger' : 'btn-action-primary'}
                          onClick={() => handleToggleVenue(v.id, v.isActive)}
                        >
                          {v.isActive ? 'Mark Unavailable' : 'Make Available'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── ADMIN: Bug Reports Log ── */}
        {user?.role === 'admin' && activeTab === 'bugs' && (
          <div className="dash-card">
            <h2 className="dash-card-title">🐛 Reported Bugs Log</h2>
            <p className="dash-card-subtitle">All bugs submitted by users directly from the main landing page.</p>
            <div className="dash-table-wrapper">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Description</th>
                    <th>Reporter Email</th>
                    <th>Page URL</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bugReports.length > 0 ? (
                    bugReports.map((bug) => (
                      <tr key={bug.id}>
                        <td><strong>{bug.title}</strong></td>
                        <td>{bug.description}</td>
                        <td>{bug.userEmail}</td>
                        <td><span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{bug.pageUrl || 'Landing Page'}</span></td>
                        <td>
                          <span style={{ color: bug.status === 'open' ? '#f43f5e' : '#10b981', fontWeight: 600 }}>
                            {bug.status}
                          </span>
                        </td>
                        <td>
                          <button
                            className={bug.status === 'open' ? 'btn-action-primary' : 'btn-action-danger'}
                            onClick={() => handleToggleBug(bug.id, bug.status)}
                          >
                            {bug.status === 'open' ? 'Mark Resolved' : 'Reopen Bug'}
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No bug reports found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── ADMIN: Weekly Upcoming Events Table ── */}
        {user?.role === 'admin' && activeTab === 'weekly' && (
          <div className="dash-card">
            <h2 className="dash-card-title">📅 Tabular View of Upcoming Events for the Week</h2>
            <p className="dash-card-subtitle">Complete schedule of events approved or under review for this week.</p>
            <div className="dash-table-wrapper">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Event Name</th>
                    <th>Host Club</th>
                    <th>Date</th>
                    <th>Venue</th>
                    <th>Status</th>
                    <th>Coordinator</th>
                  </tr>
                </thead>
                <tbody>
                  {weeklyEvents.length > 0 ? (
                    weeklyEvents.map((evt) => (
                      <tr key={evt.id}>
                        <td><strong>{evt.eventName}</strong></td>
                        <td>{getClubName(evt.hostClub)}</td>
                        <td>{evt.date}</td>
                        <td>{evt.venueName || 'Venue Not Disclosed'}</td>
                        <td>
                          <span style={{ color: evt.status === 'approved' ? '#10b981' : '#f59e0b' }}>
                            {evt.status}
                          </span>
                        </td>
                        <td>{evt.requestedBy?.name}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No upcoming events scheduled for this week.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── STUDENT / FACULTY: 24h Story Publisher ── */}
        {['student_coordinator', 'faculty_coordinator'].includes(user?.role) && activeTab === 'story' && (
          <div className="dash-card">
            <h2 className="dash-card-title">📸 Publish 24-Hour Story on Landing Page</h2>
            <p className="dash-card-subtitle">Promote your society's upcoming event or announcement with high quality photos or videos. Stories automatically expire after 24 hours.</p>

            {storyMsg && <div style={{ marginBottom: '1rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#4ade80' }}>{storyMsg}</div>}

            <form onSubmit={handlePublishStory} style={{ maxWidth: '640px' }}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label className="dash-field-label">Story Headline / Title</label>
                <input
                  type="text"
                  className="dash-input"
                  placeholder="e.g. Hackathon 2026 Round 1 Results Out!"
                  required
                  value={storyTitle}
                  onChange={(e) => setStoryTitle(e.target.value)}
                />
              </div>

              {/* Mode Switcher */}
              <div style={{ marginBottom: '1.25rem', display: 'flex', gap: '0.75rem' }}>
                <button
                  type="button"
                  className={`dash-filter-chip ${storyInputMode === 'file' ? 'active' : ''}`}
                  onClick={() => setStoryInputMode('file')}
                  style={{ padding: '0.4rem 1rem' }}
                >
                  📁 Upload Photo / Video File
                </button>
                <button
                  type="button"
                  className={`dash-filter-chip ${storyInputMode === 'url' ? 'active' : ''}`}
                  onClick={() => setStoryInputMode('url')}
                  style={{ padding: '0.4rem 1rem' }}
                >
                  🔗 Paste Media URL
                </button>
              </div>

              {storyInputMode === 'file' ? (
                <div style={{ marginBottom: '1.25rem' }}>
                  <label className="dash-field-label">Select Photo or Video File</label>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className="dash-input"
                    onChange={handleStoryFileChange}
                    style={{ padding: '0.5rem' }}
                  />
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
                    Supports PNG, JPG, WEBP photos and MP4, WEBM videos.
                  </div>
                </div>
              ) : (
                <div style={{ marginBottom: '1.25rem' }}>
                  <label className="dash-field-label">Media Image / Video URL</label>
                  <input
                    type="url"
                    className="dash-input"
                    placeholder="https://images.unsplash.com/photo-..."
                    value={storyMediaUrl}
                    onChange={(e) => {
                      setStoryMediaUrl(e.target.value);
                      if (e.target.value.includes('.mp4') || e.target.value.includes('.webm')) {
                        setStoryMediaType('video');
                      } else {
                        setStoryMediaType('image');
                      }
                    }}
                  />
                </div>
              )}

              {/* Instant Media Preview */}
              {(storyFilePreview || (storyInputMode === 'url' && storyMediaUrl)) && (
                <div style={{ marginBottom: '1.25rem', padding: '0.75rem', borderRadius: '12px', background: 'var(--bg-light)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.5rem', color: 'var(--text-dark)' }}>
                    👁️ Instant Media Preview:
                  </div>
                  {storyMediaType === 'video' ? (
                    <video
                      src={storyInputMode === 'file' ? storyFilePreview : storyMediaUrl}
                      controls
                      autoPlay
                      muted
                      style={{ width: '100%', maxHeight: '240px', borderRadius: '8px', objectFit: 'cover' }}
                    />
                  ) : (
                    <img
                      src={storyInputMode === 'file' ? storyFilePreview : storyMediaUrl}
                      alt="Story preview"
                      style={{ width: '100%', maxHeight: '240px', borderRadius: '8px', objectFit: 'cover' }}
                    />
                  )}
                </div>
              )}

              <button type="submit" className="btn-action-primary" style={{ padding: '0.75rem 1.5rem', fontSize: '0.95rem' }}>
                🚀 Publish 24h Story (Photo / Video)
              </button>
            </form>
          </div>
        )}

        {/* ── FACULTY: Edit Society Page ── */}
        {user?.role === 'faculty_coordinator' && activeTab === 'edit_society' && (
          <div className="dash-card">
            <h2 className="dash-card-title">🏛️ Edit Society Page ({mySociety.name})</h2>
            <p className="dash-card-subtitle">Update public society details and coordinator information for the existing society record.</p>

            {societyUpdateError && <div style={{ marginBottom: '1rem', padding: '0.8rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' }}>{societyUpdateError}</div>}
            {societyUpdateSuccess && <div style={{ marginBottom: '1rem', padding: '0.8rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>{societyUpdateSuccess}</div>}

            <div style={{ marginBottom: '1.25rem' }}>
              <label className="dash-field-label">Society Name</label>
              <input
                type="text"
                className="dash-input"
                value={societyLookupName}
                onChange={(e) => setSocietyLookupName(e.target.value)}
                placeholder="Type society name and it will be checked instantly"
              />
              {societyLookupStatus === 'checking' && <div style={{ marginTop: '0.5rem', color: 'var(--text-muted)' }}>Checking society...</div>}
              {societyLookupStatus === 'found' && <div style={{ marginTop: '0.5rem', color: '#10b981' }}>Society found. Select the fields you want to change.</div>}
              {societyLookupStatus === 'not-found' && <div style={{ marginTop: '0.5rem', color: '#ef4444' }}>Society not found. Please enter a valid existing society name.</div>}
            </div>

            {societyLookupStatus === 'found' && (
              <div style={{ marginBottom: '1.25rem' }}>
                <label className="dash-field-label">Select fields to update</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                  {[
                    { key: 'fullName', label: 'Full Name' },
                    { key: 'description', label: 'Description' },
                    { key: 'vision', label: 'Vision' },
                    { key: 'mission', label: 'Mission' },
                    { key: 'banner', label: 'Banner' },
                    { key: 'logo', label: 'Logo' },
                    { key: 'facultyCoordinator', label: 'Faculty Coordinator' },
                    { key: 'studentCoordinators', label: 'Student Coordinators' },
                  ].map((option) => (
                    <label key={option.key} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: 'var(--bg-light)', padding: '0.45rem 0.7rem', borderRadius: '999px', border: '1px solid var(--border)' }}>
                      <input
                        type="checkbox"
                        checked={selectedEditFields.includes(option.key)}
                        onChange={() => toggleEditField(option.key)}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {societyLookupStatus === 'found' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
                <div>
                  {selectedEditFields.includes('fullName') && (
                    <>
                      <label className="dash-field-label">Society Full Name</label>
                      <input
                        type="text"
                        className="dash-input"
                        value={mySociety.fullName}
                        onChange={(e) => setMySociety({ ...mySociety, fullName: e.target.value })}
                        style={{ marginBottom: '1rem' }}
                      />
                    </>
                  )}

                  {selectedEditFields.includes('description') && (
                    <>
                      <label className="dash-field-label">Society Description</label>
                      <textarea
                        className="dash-textarea"
                        value={mySociety.description}
                        onChange={(e) => setMySociety({ ...mySociety, description: e.target.value })}
                        rows="4"
                        style={{ marginBottom: '1rem' }}
                      />
                    </>
                  )}

                  {selectedEditFields.includes('vision') && (
                    <>
                      <label className="dash-field-label">Society Vision</label>
                      <textarea
                        className="dash-textarea"
                        value={mySociety.vision}
                        onChange={(e) => setMySociety({ ...mySociety, vision: e.target.value })}
                        rows="3"
                        style={{ marginBottom: '1rem' }}
                      />
                    </>
                  )}

                  {selectedEditFields.includes('mission') && (
                    <>
                      <label className="dash-field-label">Society Mission</label>
                      <textarea
                        className="dash-textarea"
                        value={mySociety.mission}
                        onChange={(e) => setMySociety({ ...mySociety, mission: e.target.value })}
                        rows="3"
                        style={{ marginBottom: '1rem' }}
                      />
                    </>
                  )}
                </div>

                <div>
                  {selectedEditFields.includes('banner') && (
                    <>
                      <label className="dash-field-label">Upload Banner Image</label>
                      <input
                        type="file"
                        className="dash-input"
                        accept="image/png,image/jpeg,image/jpg"
                        onChange={(e) => handleSocietyImageSelection(e, 'banner')}
                        style={{ marginBottom: '0.75rem' }}
                      />
                    </>
                  )}

                  {selectedEditFields.includes('logo') && (
                    <>
                      <label className="dash-field-label">Upload Logo Image</label>
                      <input
                        type="file"
                        className="dash-input"
                        accept="image/png,image/jpeg,image/jpg"
                        onChange={(e) => handleSocietyImageSelection(e, 'logo')}
                        style={{ marginBottom: '1rem' }}
                      />
                    </>
                  )}

                  {selectedEditFields.includes('facultyCoordinator') && (
                    <>
                      <label className="dash-field-label">Faculty Coordinator</label>
                      <div style={{ display: 'grid', gap: '0.75rem', marginBottom: '1rem' }}>
                        <input
                          type="text"
                          className="dash-input"
                          placeholder="Name"
                          value={mySociety.facultyCoordinator?.name || ''}
                          onChange={(e) => setMySociety((prev) => ({ ...prev, facultyCoordinator: { ...prev.facultyCoordinator, name: e.target.value } }))}
                        />
                        <input
                          type="email"
                          className="dash-input"
                          placeholder="Email"
                          value={mySociety.facultyCoordinator?.email || ''}
                          onChange={(e) => setMySociety((prev) => ({ ...prev, facultyCoordinator: { ...prev.facultyCoordinator, email: e.target.value } }))}
                        />
                      </div>
                    </>
                  )}

                  {selectedEditFields.includes('studentCoordinators') && (
                    <>
                      <div style={{ marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="dash-field-label" style={{ marginBottom: 0 }}>Student Coordinators</label>
                        <button type="button" className="btn-outline" onClick={addStudentCoordinator}>+ Add</button>
                      </div>
                      <div style={{ display: 'grid', gap: '0.75rem' }}>
                        {(mySociety.studentCoordinators || []).map((coordinator, index) => (
                          <div key={`coordinator-${index}`} style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '0.75rem', background: 'var(--bg-light)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                              <strong>Coordinator #{index + 1}</strong>
                              {(mySociety.studentCoordinators || []).length > 1 && (
                                <button type="button" className="btn-outline" onClick={() => removeStudentCoordinator(index)}>Remove</button>
                              )}
                            </div>
                            <input
                              type="text"
                              className="dash-input"
                              placeholder="Name"
                              value={coordinator.name || ''}
                              onChange={(e) => updateStudentCoordinator(index, 'name', e.target.value)}
                              style={{ marginBottom: '0.6rem' }}
                            />
                            <input
                              type="text"
                              className="dash-input"
                              placeholder="Enrollment Number"
                              value={coordinator.enrollmentNumber || ''}
                              onChange={(e) => updateStudentCoordinator(index, 'enrollmentNumber', e.target.value)}
                              style={{ marginBottom: '0.6rem' }}
                            />
                            <input
                              type="email"
                              className="dash-input"
                              placeholder="Email"
                              value={coordinator.email || ''}
                              onChange={(e) => updateStudentCoordinator(index, 'email', e.target.value)}
                            />
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            <button className="btn-action-primary" onClick={handleSaveSocietyUpdates} disabled={societyUpdateSaving}>
              {societyUpdateSaving ? 'Saving...' : '💾 Save Society Page Updates'}
            </button>
          </div>
        )}

        {/* ── FACULTY: Analytics & CSV History Export ── */}
        {user?.role === 'faculty_coordinator' && activeTab === 'analytics' && (
          <div>
            <div className="dash-analytics-grid">
              <div className="dash-stat-box">
                <span className="dash-stat-label">Total Events Conducted</span>
                <span className="dash-stat-value">18 Events</span>
                <span className="dash-stat-desc">+22% vs previous semester</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Derived Society Rating</span>
                <span className="dash-stat-value">⭐ {mySociety.rating} / 5.0</span>
                <span className="dash-stat-desc">Based on feedback &amp; attendance</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Total Student Participation</span>
                <span className="dash-stat-value">1,420 Students</span>
                <span className="dash-stat-desc">Across all technical workshops</span>
              </div>
            </div>

            <div className="dash-card">
              <div className="dash-filter-bar">
                <div>
                  <h3 className="dash-card-title">📜 Previous Event History ({mySociety.name})</h3>
                  <p className="dash-card-subtitle" style={{ marginBottom: 0 }}>Filter history by date range and download full reports in CSV format.</p>
                </div>

                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <div className="dash-filter-buttons">
                    <button className={`dash-filter-chip ${historyFilter === 'all' ? 'active' : ''}`} onClick={() => setHistoryFilter('all')}>All Time</button>
                    <button className={`dash-filter-chip ${historyFilter === '3m' ? 'active' : ''}`} onClick={() => setHistoryFilter('3m')}>Last 3 Months</button>
                    <button className={`dash-filter-chip ${historyFilter === '6m' ? 'active' : ''}`} onClick={() => setHistoryFilter('6m')}>Last 6 Months</button>
                  </div>

                  <button className="dash-csv-btn" onClick={handleExportCSV}>
                    📥 Export to CSV
                  </button>
                </div>
              </div>

              <div className="dash-table-wrapper">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Event Name</th>
                      <th>Date &amp; Time</th>
                      <th>Venue</th>
                      <th>Attendance</th>
                      <th>Feedback Rating</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>ACM Hackathon 2026 Final</strong></td>
                      <td>2026-06-15 | 10:00 AM</td>
                      <td>Main Auditorium</td>
                      <td>250 Attendees</td>
                      <td>⭐ 4.9 / 5.0</td>
                    </tr>
                    <tr>
                      <td><strong>DSA &amp; Competitive Coding Bootcamp</strong></td>
                      <td>2026-05-10 | 02:00 PM</td>
                      <td>Seminar Hall A</td>
                      <td>120 Attendees</td>
                      <td>⭐ 4.7 / 5.0</td>
                    </tr>
                    <tr>
                      <td><strong>Web3 &amp; Blockchain Fundamentals</strong></td>
                      <td>2026-03-20 | 11:00 AM</td>
                      <td>Main Auditorium</td>
                      <td>180 Attendees</td>
                      <td>⭐ 4.8 / 5.0</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── HOD: Assign Coordinators ── */}
        {user?.role === 'hod' && activeTab === 'assign' && (
          <div className="dash-card">
            <h2 className="dash-card-title">👥 Assign Faculty &amp; Student Coordinators</h2>
            <p className="dash-card-subtitle">Assign official faculty and student leads for department societies.</p>

            {assignMsg && <div style={{ marginBottom: '1rem', padding: '0.75rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#4ade80' }}>{assignMsg}</div>}

            <div style={{ maxWidth: '500px' }}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label className="dash-field-label">Department / Society</label>
                <select
                  value={assignDept}
                  onChange={(e) => setAssignDept(e.target.value)}
                  className="dash-select"
                >
                  <option value="CSE">Computer Science &amp; Engineering (CSE)</option>
                  <option value="IT">Information Technology (IT)</option>
                  <option value="ECE">Electronics &amp; Communication (ECE)</option>
                </select>
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <label className="dash-field-label">Assigned Faculty Coordinator</label>
                <input
                  type="text"
                  value={assignFaculty}
                  onChange={(e) => setAssignFaculty(e.target.value)}
                  className="dash-input"
                />
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <label className="dash-field-label">Assigned Student Coordinator</label>
                <input
                  type="text"
                  value={assignStudent}
                  onChange={(e) => setAssignStudent(e.target.value)}
                  className="dash-input"
                />
              </div>

              <button
                className="btn-action-primary"
                onClick={() => {
                  setAssignMsg(`✅ Assigned ${assignFaculty} and ${assignStudent} for ${assignDept}!`);
                }}
              >
                💾 Confirm Coordinator Assignment
              </button>
            </div>
          </div>
        )}

        {/* ── FACULTY / HOD / PRINCIPAL: Venue Booking Approvals List ── */}
        {(activeTab === 'approvals' || activeTab === 'dept_approvals' || activeTab === 'final_approvals') && (
          <div className="dash-card">
            <h2 className="dash-card-title">📋 Venue Booking Approvals Queue</h2>
            <p className="dash-card-subtitle">Review venue booking requests awaiting approval. Click "View Full Details" to inspect the poster, description, and attendance info before adding your decision remarks.</p>

            {inbox.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                {inbox.map((booking) => {
                  const isExpanded = expandedBookingIds.has(booking.id);
                  return (
                    <div key={booking.id} className="dash-booking-card">
                      {/* Top Summary Header */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.35rem' }}>
                            <h3 className="dash-booking-title">{booking.eventName}</h3>
                            <span
                              style={{
                                background: 'rgba(245, 158, 11, 0.15)',
                                border: '1px solid rgba(245, 158, 11, 0.3)',
                                color: '#d97706',
                                padding: '0.2rem 0.6rem',
                                borderRadius: '9999px',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                              }}
                            >
                              ⏳ {booking.status}
                            </span>
                          </div>
                          <div className="dash-booking-meta">
                            <span>🏛️ <strong>Host Club:</strong> {getClubName(booking.hostClub)}</span>
                            <span>📍 <strong>Venue:</strong> {booking.venueName || 'Venue Not Disclosed'}</span>
                            <span>📅 <strong>Date &amp; Time:</strong> {booking.date} ({booking.timeSlots?.[0]?.startTime} - {booking.timeSlots?.[0]?.endTime})</span>
                            <span>👤 <strong>Requested By:</strong> {booking.requestedBy?.name} ({booking.requestedBy?.email})</span>
                          </div>
                        </div>

                        <button
                          onClick={() => toggleExpandBooking(booking.id)}
                          className="dash-btn-outline"
                        >
                          {isExpanded ? '▲ Hide Details' : '👁️ View Full Details'}
                        </button>
                      </div>

                      {/* Expandable Details Section */}
                      {isExpanded && (
                        <div
                          className="dash-booking-details-box"
                          style={{ gridTemplateColumns: booking.photo ? '180px 1fr' : '1fr' }}
                        >
                          {booking.photo && (
                            <div>
                              <img
                                src={booking.photo}
                                alt={booking.photoFileName || 'Event Poster'}
                                style={{ width: '100%', borderRadius: '10px', objectFit: 'cover', maxHeight: '200px', border: '1px solid var(--border)' }}
                              />
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem', textAlign: 'center' }}>
                                📄 {booking.photoFileName || 'Poster'}
                              </div>
                            </div>
                          )}

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.88rem' }}>
                            <div style={{ gridColumn: 'span 2' }}>
                              <strong style={{ color: 'var(--bpit-blue)' }}>Description:</strong>
                              <p style={{ margin: '0.25rem 0 0 0', color: 'var(--text-body)', lineHeight: '1.5' }}>{booking.description || 'No description provided.'}</p>
                            </div>

                            <div>
                              <strong style={{ color: 'var(--bpit-blue)' }}>Eligibility:</strong>
                              <div style={{ color: 'var(--text-secondary)' }}>{booking.eligibility || 'Open'}</div>
                            </div>

                            <div>
                              <strong style={{ color: 'var(--bpit-blue)' }}>Student Coordinators:</strong>
                              <div style={{ color: 'var(--text-secondary)' }}>{booking.studentCoordinators || 'N/A'}</div>
                            </div>

                            {booking.reviewTrail && booking.reviewTrail.length > 0 && (
                              <div className="dash-trail-box">
                                <strong style={{ color: '#d97706' }}>Review History &amp; Previous Notes:</strong>
                                <ul className="dash-trail-list">
                                  {booking.reviewTrail.map((trail, idx) => (
                                    <li key={idx}>
                                      <strong>{trail.role}</strong> [{trail.decision}]: "{trail.notes || 'No notes'}" — {new Date(trail.reviewedAt).toLocaleString()}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Review Remarks Textarea & Decision Action Row */}
                      <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                        <label className="dash-field-label">
                          ✏️ Decision Remarks / Notes for Requester (Write reason for disallowing or revision requirements here)
                        </label>
                        <textarea
                          rows="2"
                          className="dash-textarea"
                          placeholder="e.g. Disallowed due to time conflict with CSE Dept Seminar. Please change slot to afternoon."
                          value={selectedNotes[booking.id] || ''}
                          onChange={(e) => setSelectedNotes((prev) => ({ ...prev, [booking.id]: e.target.value }))}
                          style={{ marginBottom: '0.85rem' }}
                        />

                        <div style={{ display: 'flex', gap: '0.85rem' }}>
                          <button
                            className="btn-action-primary"
                            style={{ padding: '0.65rem 1.25rem', fontSize: '0.9rem' }}
                            onClick={() => handleDecision(booking.id, 'allow')}
                          >
                            ✅ Approve Request
                          </button>
                          <button
                            className="btn-action-warning"
                            style={{ padding: '0.65rem 1.25rem', fontSize: '0.9rem' }}
                            onClick={() => handleDecision(booking.id, 'disallow')}
                          >
                            ⚠️ Request Revision
                          </button>
                          <button
                            className="btn-action-danger"
                            style={{ padding: '0.65rem 1.25rem', fontSize: '0.9rem' }}
                            onClick={() => handleDecision(booking.id, 'disallow')}
                          >
                            ❌ Reject Request
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="dash-empty-state">
                🎉 No pending venue approvals currently awaiting your review!
              </div>
            )}
          </div>
        )}

        {user?.role === 'faculty_coordinator' && activeTab === 'attendance_windows' && (
          <div className="dash-card">
            <h2 className="dash-card-title">Attendance Windows</h2>
            <p className="dash-card-subtitle">Set when registered students can display their event pass QR. This does not record attendance.</p>
            {myRequests.length ? myRequests.map((booking) => (
              <section className="dash-booking-card" key={booking.id}>
                <h3 className="dash-booking-title">{booking.eventName}</h3>
                <p className="dash-booking-meta">{booking.date} · {booking.venueName || 'Venue to be announced'} · {booking.status}</p>
                <AttendanceWindowEditor
                  booking={booking}
                  token={token}
                  onUpdated={(updatedBooking) => setMyRequests((previous) => previous.map((item) => (
                    item.id === updatedBooking.id ? updatedBooking : item
                  )))}
                />
              </section>
            )) : <div className="dash-empty-state">No event requests found for this account.</div>}
          </div>
        )}

        {/* ── STUDENT: My Event Requests ── */}
        {user?.role === 'student_coordinator' && activeTab === 'my_bookings' && (
          <div className="dash-card">
            <h2 className="dash-card-title">📅 My Event Requests &amp; Status</h2>
            <p className="dash-card-subtitle">Track event approval requests sent to faculty coordinators and principal.</p>

            <div className="dash-table-wrapper">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Event Name</th>
                    <th>Venue</th>
                    <th>Date</th>
                    <th>Time Slots</th>
                    <th>Current Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {myRequests.length > 0 ? (
                    myRequests.map((b) => {
                      const isPhotoPanelOpen = selectedPhotoBookingId === b.id && canUpdatePhoto(b);

                      return (
                        <React.Fragment key={b.id}>
                          <tr
                            onClick={() => handleApprovedBookingClick(b)}
                            style={{ cursor: canUpdatePhoto(b) ? 'pointer' : 'default' }}
                          >
                            <td><strong>{b.eventName}</strong></td>
                            <td>{b.venueName || 'Venue Not Disclosed'}</td>
                            <td>{b.date}</td>
                            <td>{b.timeSlots?.[0]?.startTime} - {b.timeSlots?.[0]?.endTime}</td>
                            <td>
                              <span style={{ color: b.status === 'approved' ? '#10b981' : '#f59e0b', fontWeight: 600 }}>
                                {b.status}
                              </span>
                            </td>
                            <td>
                              {b.status === 'revision_requested' && (
                                <button
                                  className="btn-action-primary"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setEditingBooking(b);
                                    setIsVenueModalOpen(true);
                                  }}
                                >
                                  Resubmit Request
                                </button>
                              )}
                              {canUpdatePhoto(b) && b.status === 'approved' && (
                                <button
                                  className="btn-action-primary"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleApprovedBookingClick(b);
                                  }}
                                >
                                  Update Photo
                                </button>
                              )}
                            </td>
                          </tr>

                          {isPhotoPanelOpen && (
                            <tr>
                              <td colSpan="6">
                                <div style={{ display: 'grid', gap: '0.85rem', padding: '1rem', borderRadius: '12px', background: 'var(--bg-light)', border: '1px solid var(--border)' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                    <div>
                                      <div style={{ fontWeight: 700, color: 'var(--text-dark)' }}>Update approved event photo</div>
                                      <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>This option is available because the booking is approved and scheduled for today or later.</div>
                                    </div>
                                    <button
                                      className="btn-action-primary"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        handlePhotoUpdate();
                                      }}
                                      disabled={photoUpdateSaving}
                                    >
                                      {photoUpdateSaving ? 'Saving...' : 'Save Photo Update'}
                                    </button>
                                  </div>

                                  <div style={{ display: 'grid', gap: '0.75rem' }}>
                                    {b.photo && (
                                      <div style={{ display: 'grid', gap: '0.4rem' }}>
                                        <span style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', fontWeight: 600 }}>Current photo</span>
                                        <img src={b.photo} alt={b.photoFileName || b.eventName} style={{ width: '100%', maxWidth: '280px', borderRadius: '10px', objectFit: 'cover', border: '1px solid var(--border)' }} />
                                      </div>
                                    )}

                                    <div>
                                      <label className="dash-field-label" htmlFor={`photo-update-${b.id}`}>
                                        Choose replacement photo
                                      </label>
                                      <input
                                        id={`photo-update-${b.id}`}
                                        type="file"
                                        accept="image/*"
                                        onChange={handlePhotoSelection}
                                        onClick={(event) => {
                                          event.stopPropagation();
                                        }}
                                        style={{ width: '100%' }}
                                      />
                                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                                        Max photo size: {MAX_PHOTO_SIZE_MB} MB
                                      </div>
                                    </div>

                                    {photoPreview && (
                                      <div style={{ display: 'grid', gap: '0.35rem' }}>
                                        <span style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', fontWeight: 600 }}>New photo preview</span>
                                        <img src={photoPreview} alt={photoFileName || 'Selected new photo'} style={{ width: '100%', maxWidth: '280px', borderRadius: '10px', objectFit: 'cover', border: '1px solid var(--border)' }} />
                                        {photoFileName && <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{photoFileName}</span>}
                                      </div>
                                    )}

                                    {photoUpdateError && (
                                      <div style={{ color: '#ef4444', fontSize: '0.84rem' }}>{photoUpdateError}</div>
                                    )}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem 1rem' }}>
                        No event approval requests submitted yet. Click "Request Event Approval" above!
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── HOD / PRINCIPAL: Analytics ── */}
        {(activeTab === 'dept_analytics' || activeTab === 'college_analytics') && (
          <div>
            <div className="dash-analytics-grid">
              <div className="dash-stat-box">
                <span className="dash-stat-label">Total College Events</span>
                <span className="dash-stat-value">42 Conducted</span>
                <span className="dash-stat-desc">Across all 9 societies</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Venue Utilization Rate</span>
                <span className="dash-stat-value">84% Capacity</span>
                <span className="dash-stat-desc">Main Auditorium most requested</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Average Event Rating</span>
                <span className="dash-stat-value">⭐ 4.85 / 5.0</span>
                <span className="dash-stat-desc">Derived student satisfaction</span>
              </div>
            </div>

            <div className="dash-card">
              <h3 className="dash-card-title">📈 Society &amp; Department Performance Overview</h3>
              <p className="dash-card-subtitle">Real-time participation and approval metric summary.</p>
              <div className="dash-table-wrapper">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Society</th>
                      <th>Category</th>
                      <th>Events This Term</th>
                      <th>Total Footfall</th>
                      <th>Rating Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>ACM Chapter</strong></td>
                      <td>Technical</td>
                      <td>8 Events</td>
                      <td>1,240 Students</td>
                      <td>⭐ 4.8 / 5.0</td>
                    </tr>
                    <tr>
                      <td><strong>IEEE Student Branch</strong></td>
                      <td>Technical</td>
                      <td>6 Events</td>
                      <td>980 Students</td>
                      <td>⭐ 4.7 / 5.0</td>
                    </tr>
                    <tr>
                      <td><strong>Rotaract Club</strong></td>
                      <td>Cultural</td>
                      <td>10 Events</td>
                      <td>1,850 Students</td>
                      <td>⭐ 4.9 / 5.0</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── DEAN: Overview Panel ── */}
        {user?.role === 'dean' && activeTab === 'dean_overview' && (
          <div>
            <div className="dash-analytics-grid">
              <div className="dash-stat-box">
                <span className="dash-stat-label">Pending Policy Reviews</span>
                <span className="dash-stat-value">7 Items</span>
                <span className="dash-stat-desc">Requires your sign-off</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Academic Events This Term</span>
                <span className="dash-stat-value">34 Events</span>
                <span className="dash-stat-desc">Across all departments</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Active Societies</span>
                <span className="dash-stat-value">20 Clubs</span>
                <span className="dash-stat-desc">In 5 categories</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Student Participation</span>
                <span className="dash-stat-value">2,400+</span>
                <span className="dash-stat-desc">Students actively engaged</span>
              </div>
            </div>
            <div className="dash-card">
              <h2 className="dash-card-title">📋 Dean — Academic Affairs Overview</h2>
              <p className="dash-card-subtitle">
                Logged in as <strong>Dr. Sunita Verma</strong> · Academic Affairs Department ·{' '}
                <span style={{ color: '#2550B8', fontWeight: 700 }}>Dean</span>
              </p>
              <div className="dash-table-wrapper">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>Events Conducted</th>
                      <th>HOD</th>
                      <th>Approval Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { dept: 'CSE', events: 12, hod: 'Dr. A. Gupta', status: '✅ All Approved' },
                      { dept: 'ECE', events: 8, hod: 'Dr. R. Mehta', status: '⏳ 2 Pending' },
                      { dept: 'ME',  events: 5, hod: 'Prof. S. Kumar', status: '✅ All Approved' },
                      { dept: 'Civil', events: 3, hod: 'Dr. P. Sharma', status: '❌ 1 Rejected' },
                    ].map((row, i) => (
                      <tr key={i}>
                        <td><strong>{row.dept}</strong></td>
                        <td>{row.events} Events</td>
                        <td>{row.hod}</td>
                        <td>{row.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {['faculty_coordinator', 'hod', 'admin', 'principal', 'principal_dean', 'dean'].includes(user?.role) && activeTab === 'feedback_insights' && (
          <div className="dash-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
              <div>
                <h2 className="dash-card-title" style={{ marginBottom: '0.25rem' }}>📣 Event Feedback Insights</h2>
                <p className="dash-card-subtitle" style={{ marginBottom: 0 }}>Summary of eligible attendees, submissions, response rates and average ratings for the events you can review.</p>
              </div>
            </div>

            {feedbackInsightsError && <p role="alert" className="form-error">{feedbackInsightsError}</p>}

            {feedbackSummary.length ? (
              <div style={{ display: 'grid', gap: '1.25rem' }}>
                <div className="dash-table-wrapper">
                  <table className="dash-table">
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Date</th>
                        <th>Eligible</th>
                        <th>Submitted</th>
                        <th>Response Rate</th>
                        <th>Avg Overall</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {feedbackSummary.map((row) => (
                        <tr key={row.eventId}>
                          <td><strong>{row.eventName}</strong></td>
                          <td>{row.eventDate}</td>
                          <td>{row.eligibleAttendees}</td>
                          <td>{row.submissionCount}</td>
                          <td>{row.responseRate}%</td>
                          <td>{row.averageOverall ? `${row.averageOverall}/5` : '—'}</td>
                          <td>
                            <button className="btn-outline" type="button" onClick={() => loadFeedbackResponses(row.eventId)}>
                              View Responses
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {selectedFeedbackEventId && (
                  <div style={{ border: '1px solid var(--border)', borderRadius: '14px', padding: '1rem', background: 'var(--bg-light)' }}>
                    <h3 style={{ margin: '0 0 0.75rem' }}>Student Responses</h3>
                    {feedbackInsightsLoading ? <p>Loading responses...</p> : feedbackResponses.length ? (
                      <div style={{ display: 'grid', gap: '1rem' }}>
                        {feedbackResponses.map((response) => (
                          <div key={response.id} style={{ border: '1px solid var(--border)', borderRadius: '12px', padding: '1rem', background: 'var(--bg-card)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                              <strong>{response.studentName}</strong>
                              <span>{response.submittedAt ? new Date(response.submittedAt).toLocaleString() : '—'}</span>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                              <div><small>Overall</small><br />{response.overallRating}/5</div>
                              <div><small>Organisation</small><br />{response.organisationRating}/5</div>
                              <div><small>Content</small><br />{response.contentRating}/5</div>
                            </div>
                            {response.writtenFeedback && (
                              <div style={{ marginBottom: '0.5rem' }}>
                                <strong>Written feedback</strong>
                                <p style={{ margin: '0.35rem 0 0' }}>{response.writtenFeedback}</p>
                              </div>
                            )}
                            {response.suggestions && (
                              <div>
                                <strong>Suggestions</strong>
                                <p style={{ margin: '0.35rem 0 0' }}>{response.suggestions}</p>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>No feedback responses captured for this event yet.</p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p>No event feedback is available yet for the events you manage.</p>
            )}
          </div>
        )}

        {/* ── STUDENT: Overview Panel ── */}
        {user?.role === 'student' && activeTab === 'event_passes' && (
          <EventPassesPage token={token} />
        )}
        {user?.role === 'student' && activeTab === 'my_certificates' && (
          <MyCertificatesPage token={token} />
        )}

        {user?.role === 'student' && activeTab === 'student_overview' && (
          <div>
            <div className="dash-analytics-grid">
              <div className="dash-stat-box">
                <span className="dash-stat-label">Club Memberships</span>
                <span className="dash-stat-value">3 Clubs</span>
                <span className="dash-stat-desc">ACM, Rotaract, IEEE</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Events Attended</span>
                <span className="dash-stat-value">11 Events</span>
                <span className="dash-stat-desc">This academic year</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Certificates Earned</span>
                <button
                  className="dash-stat-value"
                  type="button"
                  onClick={() => setActiveTab('my_certificates')}
                  style={{ padding: 0, border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left' }}
                >
                  My Certificates
                </button>
                <span className="dash-stat-desc">View issued and downloadable certificates</span>
              </div>
              <div className="dash-stat-box">
                <span className="dash-stat-label">Registered Events</span>
                <span className="dash-stat-value">{activeEventRegistrations.length}</span>
                <span className="dash-stat-desc">Active registrations</span>
              </div>
            </div>

            <div className="dash-card">
              <h2 className="dash-card-title">My Registered Events</h2>
              <p className="dash-card-subtitle">Events you are currently registered for.</p>
              {registrationError && <p role="alert" className="form-error">{registrationError}</p>}
              <div className="registered-events-controls" aria-label="Registered events controls">
                <div className="dash-filter-buttons" aria-label="Filter registered events">
                  {[
                    ['all', 'All'],
                    ['upcoming', 'Upcoming'],
                    ['absent', 'Absent'],
                    ['present', 'Present'],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={`dash-filter-chip ${registeredEventsFilter === value ? 'active' : ''}`}
                      aria-pressed={registeredEventsFilter === value}
                      onClick={() => setRegisteredEventsFilter(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="registered-events-sort">
                  <span>Sort by</span>
                  <div
                    className="registered-events-sort-dropdown"
                    ref={registeredEventsSortRef}
                  >
                    <button
                      type="button"
                      className="registered-events-sort-trigger"
                      aria-haspopup="menu"
                      aria-expanded={registeredEventsSortOpen}
                      onClick={() => setRegisteredEventsSortOpen((open) => !open)}
                    >
                      <span>{registeredEventsSort === 'recent' ? 'Recently registered' : 'Oldest registration'}</span>
                      <span className="registered-events-sort-caret" aria-hidden="true">⌄</span>
                    </button>
                    {registeredEventsSortOpen && (
                      <div className="registered-events-sort-menu" role="menu">
                        {[
                          ['recent', 'Recently registered'],
                          ['oldest', 'Oldest registration'],
                        ].map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            role="menuitem"
                            className={`registered-events-sort-option ${registeredEventsSort === value ? 'active' : ''}`}
                            onClick={() => {
                              setRegisteredEventsSort(value);
                              setRegisteredEventsSortOpen(false);
                            }}
                          >
                            <span>{label}</span>
                            {registeredEventsSort === value && <span aria-hidden="true">✓</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="dash-table-wrapper registered-events-table">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Date</th>
                      <th>Venue</th>
                      <th>Status</th>
                      <th>Attendance</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRegisteredEvents.length ? filteredRegisteredEvents.map((registration) => (
                      <tr key={registration.id}>
                        <td><strong>{registration.title}</strong><br /><small>{registration.societyName}</small></td>
                        <td>{registration.date}</td>
                        <td>{registration.venue}</td>
                        <td>{registration.registrationStatus}</td>
                        <td>{getStudentAttendanceLabel(registration.attendanceStatus)}</td>
                        <td>
                          {(() => {
                            const attendanceMarked = registration.attendanceStatus === 'PRESENT';
                            const feedbackStatus = feedbackByEventId[registration.eventId];
                            const submitted = feedbackStatus?.feedbackStatus === 'SUBMITTED';
                            const expired = feedbackStatus?.feedbackStatus === 'EXPIRED';
                            const feedbackDisabled = !attendanceMarked || submitted || expired || !feedbackStatus?.canSubmitFeedback;
                            const feedbackTooltip = submitted
                              ? 'Feedback already submitted'
                              : expired
                                ? 'Feedback window expired'
                                : feedbackStatus?.feedbackStatus === 'FEEDBACK_PENDING'
                                  ? 'Feedback not available yet'
                                  : 'Submit Feedback';
                            return (
                              <div className="registered-action-row">
                                <IconAction
                                  label="View Details"
                                  tooltip="View Details"
                                  icon={Info}
                                  onClick={() => setSelectedRegisteredEvent(registration)}
                                />
                                {attendanceMarked ? (
                                  <IconAction
                                    label="Submit Feedback"
                                    tooltip={feedbackTooltip}
                                    icon={MessageSquarePlus}
                                    disabled={feedbackDisabled}
                                    onClick={() => openFeedbackForm(registration)}
                                  />
                                ) : (
                                  registration.registrationStatus === 'REGISTERED'
                                    && registration.attendanceStatus !== 'ATTENDANCE_WINDOW_CLOSED' && (
                                    <IconAction
                                      label="Cancel Registration"
                                      tooltip="Cancel Registration"
                                      icon={SquareX}
                                      onClick={() => handleCancelEventRegistration(registration)}
                                    />
                                  )
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan="6">No registered events match this filter.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="registered-events-mobile" aria-label="My registered events">
                {filteredRegisteredEvents.length ? filteredRegisteredEvents.map((registration) => {
                  const attendanceMarked = registration.attendanceStatus === 'PRESENT';
                  const feedbackStatus = feedbackByEventId[registration.eventId];
                  const submitted = feedbackStatus?.feedbackStatus === 'SUBMITTED';
                  const expired = feedbackStatus?.feedbackStatus === 'EXPIRED';
                  const feedbackDisabled = !attendanceMarked || submitted || expired || !feedbackStatus?.canSubmitFeedback;
                  const feedbackTooltip = submitted
                    ? 'Feedback already submitted'
                    : expired
                      ? 'Feedback window expired'
                      : feedbackStatus?.feedbackStatus === 'FEEDBACK_PENDING'
                        ? 'Feedback not available yet'
                        : 'Submit Feedback';
                  return (
                    <article className="registered-event-card" key={registration.id}>
                      <div className="registered-event-card-heading">
                        <h3>{registration.title}</h3>
                        <p>{registration.societyName}</p>
                      </div>
                      <dl className="registered-event-card-meta">
                        <div><dt>Date</dt><dd>{registration.date}</dd></div>
                        <div><dt>Venue</dt><dd>{registration.venue}</dd></div>
                        <div><dt>Registration</dt><dd>{registration.registrationStatus}</dd></div>
                        <div><dt>Attendance</dt><dd>{getStudentAttendanceLabel(registration.attendanceStatus)}</dd></div>
                      </dl>
                      <div className="registered-action-row registered-event-card-actions">
                        <IconAction label="View Details" tooltip="View Details" icon={Info} onClick={() => setSelectedRegisteredEvent(registration)} />
                        {attendanceMarked ? (
                          <IconAction label="Submit Feedback" tooltip={feedbackTooltip} icon={MessageSquarePlus} disabled={feedbackDisabled} onClick={() => openFeedbackForm(registration)} />
                        ) : registration.registrationStatus === 'REGISTERED' && registration.attendanceStatus !== 'ATTENDANCE_WINDOW_CLOSED' ? (
                          <IconAction label="Cancel Registration" tooltip="Cancel Registration" icon={SquareX} onClick={() => handleCancelEventRegistration(registration)} />
                        ) : null}
                      </div>
                    </article>
                  );
                }) : (
                  <div className="dash-empty-state">No registered events match this filter.</div>
                )}
              </div>
            </div>

            {selectedRegisteredEvent && (
              <div className="calendar-detail-modal" role="presentation" onClick={() => setSelectedRegisteredEvent(null)}>
                <div className="calendar-detail-dialog" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
                  <div className="calendar-detail-header">
                    <div>
                      <h3>{selectedRegisteredEvent.title}</h3>
                      <p>{selectedRegisteredEvent.societyName}</p>
                    </div>
                    <button className="calendar-detail-close" type="button" aria-label="Close event details" onClick={() => setSelectedRegisteredEvent(null)}>✕</button>
                  </div>
                  <div className="calendar-detail-body">
                    <div className="calendar-detail-section"><strong>Date</strong><span>{selectedRegisteredEvent.date}</span></div>
                    <div className="calendar-detail-section"><strong>Time</strong><span>{selectedRegisteredEvent.time}</span></div>
                    <div className="calendar-detail-section"><strong>Venue</strong><span>{selectedRegisteredEvent.venue}</span></div>
                    <div className="calendar-detail-section"><strong>Registration</strong><span>{selectedRegisteredEvent.registrationStatus}</span></div>
                    {(() => {
                      const feedbackStatus = feedbackByEventId[selectedRegisteredEvent.eventId];
                      return feedbackStatus ? (
                        <div className="calendar-detail-section">
                          <strong>Feedback</strong>
                          <span>{feedbackStatus.feedbackStatus === 'SUBMITTED' ? 'Submitted' : feedbackStatus.feedbackStatus === 'EXPIRED' ? 'Expired' : feedbackStatus.feedbackStatus === 'NOT_ELIGIBLE' ? 'Not Eligible' : 'Pending'}{feedbackStatus.feedbackDeadline ? ` · Deadline ${new Date(feedbackStatus.feedbackDeadline).toLocaleString()}` : ''}</span>
                        </div>
                      ) : null;
                    })()}
                  </div>
                </div>
              </div>
            )}

            {feedbackModalEvent && (
              <div className="calendar-detail-modal" role="presentation" onClick={() => setFeedbackModalEvent(null)}>
                <div className="calendar-detail-dialog" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
                  <div className="calendar-detail-header">
                    <div>
                      <h3>Event Feedback</h3>
                      <p>{feedbackModalEvent.title}</p>
                    </div>
                    <button className="calendar-detail-close" type="button" aria-label="Close feedback form" onClick={() => setFeedbackModalEvent(null)}>✕</button>
                  </div>
                  <div className="calendar-detail-body">
                    <div className="calendar-detail-section">
                      <strong>Overall event rating</strong>
                      <select value={feedbackDraft.overallRating} onChange={(event) => setFeedbackDraft({ ...feedbackDraft, overallRating: event.target.value })}>
                        {[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </div>
                    <div className="calendar-detail-section">
                      <strong>Organisation rating</strong>
                      <select value={feedbackDraft.organisationRating} onChange={(event) => setFeedbackDraft({ ...feedbackDraft, organisationRating: event.target.value })}>
                        {[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </div>
                    <div className="calendar-detail-section">
                      <strong>Content/activity rating</strong>
                      <select value={feedbackDraft.contentRating} onChange={(event) => setFeedbackDraft({ ...feedbackDraft, contentRating: event.target.value })}>
                        {[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}
                      </select>
                    </div>
                    <div className="calendar-detail-section">
                      <strong>Written feedback</strong>
                      <textarea value={feedbackDraft.writtenFeedback} onChange={(event) => setFeedbackDraft({ ...feedbackDraft, writtenFeedback: event.target.value })} rows="4" maxLength="2000" placeholder="Optional" />
                    </div>
                    <div className="calendar-detail-section">
                      <strong>Suggestions</strong>
                      <textarea value={feedbackDraft.suggestions} onChange={(event) => setFeedbackDraft({ ...feedbackDraft, suggestions: event.target.value })} rows="3" maxLength="1000" placeholder="Optional" />
                    </div>
                    {feedbackError && <p role="alert" className="form-error">{feedbackError}</p>}
                    <button className="btn-action-primary" type="button" disabled={feedbackSubmitting} onClick={handleFeedbackSubmit}>
                      {feedbackSubmitting ? 'Submitting...' : 'Submit feedback'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        </main>
      </div>

      {/* Venue Booking Request Modal */}
      <VenueBookingModal
        isOpen={isVenueModalOpen}
        token={token}
        booking={editingBooking}
        onClose={() => {
          setIsVenueModalOpen(false);
          setEditingBooking(null);
        }}
        onBookingSuccess={async () => {
          setIsVenueModalOpen(false);
          setEditingBooking(null);
          refreshData();
        }}
      />

      {/* Add New Society Modal */}
      <AddSocietyModal
        isOpen={isAddSocietyModalOpen}
        token={token}
        onClose={() => setIsAddSocietyModalOpen(false)}
        onSocietyCreated={async () => {
          refreshData();
        }}
      />

      <AddUserModal
        isOpen={isAddUserModalOpen}
        token={token}
        currentUser={user}
        currentUserRole={user?.role}
        allowedRoles={manageableUserRoles}
        onClose={() => setIsAddUserModalOpen(false)}
      />

      <UserManagementModal
        isOpen={isUserManagementModalOpen}
        token={token}
        currentUserId={user?.id}
        currentUser={user}
        currentUserRole={user?.role}
        allowedRoles={manageableUserRoles}
        onClose={() => setIsUserManagementModalOpen(false)}
      />
    </div>
  );
}
