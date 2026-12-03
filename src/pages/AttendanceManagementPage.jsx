import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserQRCodeReader } from '@zxing/browser';
import { Download, ScanLine, Search, UserCheck, UserSearch, UserX } from 'lucide-react';
import {
  downloadAttendanceExport,
  getAttendanceEvents,
  getEventAttendance,
  getAttendanceTeam,
  getEligibleScanners,
  grantAttendanceScanner,
  revokeAttendanceScanner,
  scanAttendance,
  updateAttendance,
} from '../api/attendance.js';
import './AttendanceManagementPage.css';

const FILTERS = ['All', 'Present', 'Absent'];
const EXPORT_FORMATS = ['csv', 'xlsx', 'pdf'];
const MANUAL_ATTENDANCE_REASONS = [
  'Online event',
  "Student's QR code not working",
  'Internet or connectivity issue',
  'Camera or device issue',
  'Event organizer requested correction',
  'Other attendance issue',
];

function parseQrCredential(text) {
  try {
    const payload = JSON.parse(text);
    return typeof payload?.credential === 'string' ? payload.credential : '';
  } catch {
    return '';
  }
}

function attendanceLabel(participant) {
  if (participant.registrationStatus !== 'REGISTERED') return 'Not Applicable';
  return participant.attendanceStatus ? 'Present' : 'Absent';
}

function formatTimestamp(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

export default function AttendanceManagementPage({ token, canScan, canManage = canScan, canViewDashboard = true }) {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [attendance, setAttendance] = useState(null);
  const [team, setTeam] = useState([]);
  const [eligibleScanners, setEligibleScanners] = useState([]);
  const [selectedScannerId, setSelectedScannerId] = useState('');
  const [teamSearch, setTeamSearch] = useState('');
  const [teamLoading, setTeamLoading] = useState(false);
  const [activeView, setActiveView] = useState(canScan ? 'scanner' : 'dashboard');
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState('');
  const [manualReasons, setManualReasons] = useState({});
  const videoRef = useRef(null);
  const scannerRef = useRef(null);
  const busyRef = useRef(false);
  const shouldResumeScannerRef = useRef(false);
  const resumeTimerRef = useRef(null);

  useEffect(() => () => window.clearTimeout(resumeTimerRef.current), []);

  const loadAttendance = async (eventId = selectedEventId) => {
    if (!eventId) {
      setAttendance(null);
      return;
    }
    const result = await getEventAttendance(token, eventId);
    setAttendance(result);
  };

  useEffect(() => {
    let active = true;
    if (!canViewDashboard) {
      setLoading(false);
      return () => { active = false; };
    }
    getAttendanceEvents(token)
      .then((result) => {
        if (!active) return;
        setEvents(result);
        if (result.length) setSelectedEventId((current) => current || result[0].id);
      })
      .catch((loadError) => { if (active) setError(loadError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canViewDashboard, token]);

  useEffect(() => {
    let active = true;
    if (!canViewDashboard || !selectedEventId) {
      setAttendance(null);
      return () => { active = false; };
    }
    getEventAttendance(token, selectedEventId)
      .then((result) => { if (active) setAttendance(result); })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [canViewDashboard, token, selectedEventId]);

  useEffect(() => {
    if (!canViewDashboard || activeView !== 'dashboard' || !selectedEventId) return undefined;
    let active = true;
    const refreshAttendance = async () => {
      try {
        const result = await getEventAttendance(token, selectedEventId);
        if (active) setAttendance(result);
      } catch (refreshError) {
        if (active) setError(refreshError.message || 'Unable to refresh attendance.');
      }
    };
    const interval = window.setInterval(refreshAttendance, 10000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [activeView, canViewDashboard, selectedEventId, token]);

  useEffect(() => {
    let active = true;
    if (!canManage || activeView !== 'team' || !selectedEventId) return undefined;
    setSelectedScannerId('');
    setTeamSearch('');
    setTeamLoading(true);
    Promise.all([
      getAttendanceTeam(token, selectedEventId),
      getEligibleScanners(token, selectedEventId),
    ]).then(([members, candidates]) => {
      if (!active) return;
      setTeam(members);
      setEligibleScanners(candidates);
    }).catch((teamError) => {
      if (active) setError(teamError.message || 'Unable to load the attendance team.');
    }).finally(() => {
      if (active) setTeamLoading(false);
    });
    return () => { active = false; };
  }, [activeView, canManage, selectedEventId, token]);

  useEffect(() => {
    if (!scanning || !canScan || activeView !== 'scanner') return undefined;
    let disposed = false;
    busyRef.current = false;
    setError('');
    const reader = new BrowserQRCodeReader();
    scannerRef.current = reader;

    reader.decodeFromVideoDevice(undefined, videoRef.current, async (result) => {
      if (!result || busyRef.current) return;
      busyRef.current = true;
      setScanning(false);
      const credential = parseQrCredential(result.getText());
      if (!credential) {
        setError('This QR code does not contain a valid ClubConnect event pass.');
        busyRef.current = false;
        resumeTimerRef.current = window.setTimeout(() => {
          if (shouldResumeScannerRef.current) setScanning(true);
        }, 1800);
        return;
      }

      setScanBusy(true);
      try {
        const response = await scanAttendance(token, credential);
        setScanResult(response.attendance);
        setError('');
        if (canViewDashboard && response.attendance.eventId) setSelectedEventId(response.attendance.eventId);
      } catch (scanError) {
        setError(scanError.message || 'Unable to mark attendance.');
      } finally {
        setScanBusy(false);
        busyRef.current = false;
        resumeTimerRef.current = window.setTimeout(() => {
          if (shouldResumeScannerRef.current) setScanning(true);
        }, 1800);
      }
    }).then((controls) => {
      if (disposed) controls.stop();
      else scannerRef.current = controls;
    }).catch((cameraError) => {
      if (!disposed) {
        setError(cameraError.message || 'Camera access is unavailable. Check browser permissions.');
        setScanning(false);
      }
    });

    return () => {
      disposed = true;
      scannerRef.current?.stop?.();
      scannerRef.current = null;
    };
  }, [activeView, canScan, canViewDashboard, scanning, token]);

  const filteredParticipants = useMemo(() => {
    const participants = attendance?.participants || [];
    const normalized = search.trim().toLowerCase();
    return participants.filter((participant) => {
      if (filter === 'Present' && !(participant.registrationStatus === 'REGISTERED' && participant.attendanceStatus)) return false;
      if (filter === 'Absent' && !(participant.registrationStatus === 'REGISTERED' && !participant.attendanceStatus)) return false;
      if (!normalized) return true;
      return participant.studentName.toLowerCase().includes(normalized)
        || participant.enrollmentNumber.toLowerCase().includes(normalized);
    });
  }, [attendance, filter, search]);

  const handleManualUpdate = async (participant, attendanceStatus) => {
    setError('');
    const reason = manualReasons[participant.attendanceId]?.trim();
    if (!reason) {
      setError('Select a reason before correcting attendance.');
      return;
    }
    try {
      await updateAttendance(token, participant.attendanceId, attendanceStatus, reason);
      setManualReasons((current) => ({ ...current, [participant.attendanceId]: '' }));
      await loadAttendance();
    } catch (updateError) {
      setError(updateError.message || 'Unable to update attendance.');
    }
  };

  const handleExport = async (format) => {
    if (!selectedEventId) return;
    setExporting(format);
    setError('');
    try {
      const { blob, filename } = await downloadAttendanceExport(token, selectedEventId, format);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError.message || 'Unable to export attendance.');
    } finally {
      setExporting('');
    }
  };

  const startScanner = () => {
    shouldResumeScannerRef.current = true;
    setScanResult(null);
    setError('');
    setScanning(true);
  };

  const stopScanner = () => {
    shouldResumeScannerRef.current = false;
    window.clearTimeout(resumeTimerRef.current);
    setScanning(false);
  };

  const handleGrantScanner = async () => {
    if (!selectedScannerId || !selectedEventId) return;
    setError('');
    setTeamLoading(true);
    try {
      await grantAttendanceScanner(token, selectedEventId, selectedScannerId);
      const [members, candidates] = await Promise.all([
        getAttendanceTeam(token, selectedEventId),
        getEligibleScanners(token, selectedEventId),
      ]);
      setTeam(members);
      setEligibleScanners(candidates);
      setSelectedScannerId('');
      setTeamSearch('');
    } catch (grantError) {
      setError(grantError.message || 'Unable to authorize this scanner.');
    } finally {
      setTeamLoading(false);
    }
  };

  const handleRevokeScanner = async (permissionId) => {
    setError('');
    setTeamLoading(true);
    try {
      await revokeAttendanceScanner(token, selectedEventId, permissionId);
      const [members, candidates] = await Promise.all([
        getAttendanceTeam(token, selectedEventId),
        getEligibleScanners(token, selectedEventId),
      ]);
      setTeam(members);
      setEligibleScanners(candidates);
      setSelectedScannerId((current) => candidates.some((candidate) => candidate.id === current)
        ? current
        : '');
    } catch (revokeError) {
      setError(revokeError.message || 'Unable to revoke scanner access.');
    } finally {
      setTeamLoading(false);
    }
  };

  const searchQuery = teamSearch.trim().toLowerCase();
  const visibleCandidates = searchQuery
    ? eligibleScanners.filter((candidate) => (
      candidate.email.toLowerCase().includes(searchQuery)
      || (candidate.enrollmentNumber || '').includes(searchQuery)
    ))
    : [];
  const selectedScanner = eligibleScanners.find((candidate) => candidate.id === selectedScannerId);

  return (
    <section className="attendance-management">
      <header className="attendance-page-header">
        <div>
          <h1>Attendance Management</h1>
          <p>Scan event passes and review attendance records.</p>
        </div>
        {canScan && canViewDashboard && (
          <div className="attendance-view-tabs" role="tablist" aria-label="Attendance views">
            <button type="button" className={activeView === 'scanner' ? 'active' : ''} onClick={() => { shouldResumeScannerRef.current = true; setActiveView('scanner'); }}>
              <ScanLine size={17} /> Scanner
            </button>
            <button type="button" className={activeView === 'dashboard' ? 'active' : ''} onClick={() => { stopScanner(); setActiveView('dashboard'); }}>
              Attendance Dashboard
            </button>
            {canManage && <button type="button" className={activeView === 'team' ? 'active' : ''} onClick={() => { stopScanner(); setActiveView('team'); }}>
              Attendance Team
            </button>}
          </div>
        )}
      </header>

      {error && <p className="attendance-message attendance-message--error" role="alert">{error}</p>}
      {scanResult && (
        <p className="attendance-message attendance-message--success" role="status">
          Present recorded for <strong>{scanResult.studentName}</strong> at {scanResult.eventName}.
        </p>
      )}

      {canScan && activeView === 'scanner' && (
        <div className="attendance-scanner-layout">
          <div className="dash-card attendance-scanner-panel">
            <h2 className="dash-card-title">Scan Event Pass</h2>
            <p className="dash-card-subtitle">Allow camera access and scan the student's active ClubConnect QR pass.</p>
            <video ref={videoRef} className="attendance-camera" muted playsInline />
            <div className="attendance-scanner-actions">
              {!scanning ? (
                <button className="btn-action-primary" type="button" onClick={startScanner} disabled={scanBusy}>
                  <ScanLine size={17} /> {scanBusy ? 'Validating…' : 'Open Scanner'}
                </button>
              ) : (
                <button className="btn-outline" type="button" onClick={stopScanner}>Stop Camera</button>
              )}
            </div>
          </div>
          <div className="dash-card attendance-scan-guidance">
            <h2 className="dash-card-title">Scan Result</h2>
            {scanBusy ? <p role="status">Validating pass with the server…</p> : scanResult ? (
              <dl>
                <div><dt>Student</dt><dd>{scanResult.studentName}</dd></div>
                <div><dt>Event</dt><dd>{scanResult.eventName}</dd></div>
                <div><dt>Venue</dt><dd>{scanResult.venue}</dd></div>
                <div><dt>Attendance</dt><dd>Present</dd></div>
                <div><dt>Marked at</dt><dd>{formatTimestamp(scanResult.attendanceTime)}</dd></div>
              </dl>
            ) : <p>Scan a student's active event pass to record attendance.</p>}
          </div>
        </div>
      )}

      {canViewDashboard && (activeView === 'dashboard' || activeView === 'team') && (
        <div className="attendance-event-picker">
          <label htmlFor="attendance-event">Event</label>
          <select id="attendance-event" value={selectedEventId} onChange={(event) => setSelectedEventId(event.target.value)}>
            <option value="">Select an assigned approved event</option>
            {events.map((event) => <option value={event.id} key={event.id}>{event.eventName} · {event.eventDate}</option>)}
          </select>
        </div>
      )}

      {canManage && activeView === 'team' && (
        <div className="dash-card attendance-team-card">
          <div className="attendance-table-heading">
            <div>
              <h2 className="dash-card-title">Attendance Team</h2>
              <p className="dash-card-subtitle">Authorize student coordinators to scan passes for this event only.</p>
            </div>
          </div>
          {!selectedEventId ? <p>Select an event you manage to view its scanners.</p> : teamLoading ? <p role="status">Loading attendance team…</p> : (
            <>
              <div className="attendance-team-add">
                <div className="attendance-team-search">
                  <label className="attendance-search">
                    <input
                      type="search"
                      value={teamSearch}
                      onChange={(event) => {
                        setTeamSearch(event.target.value);
                        setSelectedScannerId('');
                      }}
                      placeholder="Search by email or enrollment number"
                      autoComplete="off"
                      aria-label="Search coordinators by email or enrollment number"
                      aria-expanded={Boolean(searchQuery && !selectedScannerId)}
                      aria-controls={searchQuery && !selectedScannerId ? 'attendance-scanner-search-results' : undefined}
                    />
                    <UserSearch size={16} className="attendance-search-icon" aria-hidden="true" />
                  </label>
                  {searchQuery && !selectedScannerId && (
                    <div className="attendance-team-search-results" id="attendance-scanner-search-results" role="listbox" aria-label="Eligible student coordinators">
                      {visibleCandidates.length ? visibleCandidates.map((candidate) => (
                        <button
                          type="button"
                          className="attendance-team-search-result"
                          key={candidate.id}
                          role="option"
                          aria-selected="false"
                          onClick={() => setSelectedScannerId(candidate.id)}
                        >
                          <span>{candidate.name}</span>
                          <small>
                            {candidate.email}
                            {candidate.enrollmentNumber && ` · ${candidate.enrollmentNumber}`}
                          </small>
                        </button>
                      )) : <p className="attendance-team-search-empty">No eligible coordinators found.</p>}
                    </div>
                  )}
                  {selectedScanner && (
                    <p className="attendance-team-selected" role="status">
                      Selected: {selectedScanner.name} · {selectedScanner.email}
                      {selectedScanner.enrollmentNumber && ` · ${selectedScanner.enrollmentNumber}`}
                    </p>
                  )}
                </div>
                <button type="button" className="btn-action-primary" disabled={!selectedScannerId} onClick={handleGrantScanner}>Add Scanner</button>
              </div>
              <div className="dash-table-wrapper">
                <table className="dash-table">
                  <thead><tr><th>Coordinator</th><th>Status</th><th>Authorized By</th><th>Granted</th><th>Revoked</th><th>Action</th></tr></thead>
                  <tbody>
                    {team.length ? team.map((member) => (
                      <tr key={member.permissionId}>
                        <td>{member.name}<br /><small>{member.email}</small></td>
                        <td>{member.active ? 'Active' : 'Revoked'}</td>
                        <td>{member.grantedByName || 'Faculty coordinator'}</td>
                        <td>{formatTimestamp(member.grantedAt)}</td>
                        <td>{formatTimestamp(member.revokedAt)}</td>
                        <td>{member.active && <button type="button" className="btn-outline" onClick={() => handleRevokeScanner(member.permissionId)}>Revoke Access</button>}</td>
                      </tr>
                    )) : <tr><td colSpan="6">No scanner access has been granted for this event.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {canViewDashboard && (!canScan || activeView === 'dashboard') && (
        <>
          {loading ? <p role="status">Loading attendance events…</p> : attendance ? (
            <>
              <div className="attendance-summary-grid">
                <div className="dash-stat-box"><span className="dash-stat-label">Registered</span><strong>{attendance.registeredCount}</strong></div>
                <div className="dash-stat-box"><span className="dash-stat-label">Present</span><strong>{attendance.presentCount}</strong></div>
                <div className="dash-stat-box"><span className="dash-stat-label">Absent</span><strong>{attendance.absentCount}</strong></div>
                <div className="dash-stat-box"><span className="dash-stat-label">Attendance</span><strong>{attendance.attendancePercentage}%</strong></div>
              </div>

              <div className="dash-card attendance-participants">
                <div className="attendance-table-heading">
                  <div>
                    <h2 className="dash-card-title">{attendance.event.eventName}</h2>
                    <p className="dash-card-subtitle">{attendance.event.eventDate} · {attendance.event.venue}</p>
                  </div>
                  <div className="attendance-export-actions" aria-label="Export attendance">
                    {EXPORT_FORMATS.map((format) => (
                      <button key={format} className="btn-outline" type="button" onClick={() => handleExport(format)} disabled={Boolean(exporting)} title={`Export ${format.toUpperCase()}`}>
                        <Download size={15} /> {exporting === format ? 'Preparing…' : format.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="attendance-table-controls">
                  <div className="attendance-filter-tabs" role="group" aria-label="Filter attendance">
                    {FILTERS.map((item) => (
                      <button type="button" className={filter === item ? 'active' : ''} key={item} onClick={() => setFilter(item)}>{item}</button>
                    ))}
                  </div>
                  <label className="attendance-search">
                    <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or enrollment" />
                    <Search size={16} className="attendance-search-icon" aria-hidden="true" />
                  </label>
                </div>

                <div className="dash-table-wrapper">
                  <table className="dash-table attendance-table">
                    <thead><tr>
                      <th>Student Name</th><th>Enrollment Number</th><th>Branch</th><th>Section</th>
                      <th>Registration</th><th>Attendance</th><th>Attendance Time</th><th>Marked By</th>
                      {canManage && <th>Manual Override</th>}
                    </tr></thead>
                    <tbody>
                      {filteredParticipants.length ? filteredParticipants.map((participant) => (
                        <tr key={participant.attendanceId}>
                          <td>{participant.studentName}</td>
                          <td>{participant.enrollmentNumber}</td>
                          <td>{participant.branch || '—'}</td>
                          <td>{participant.section || '—'}</td>
                          <td>{participant.registrationStatus}</td>
                          <td>{attendanceLabel(participant)}</td>
                          <td>{formatTimestamp(participant.attendanceTime)}</td>
                          <td>{participant.markedBy || '—'}</td>
                          {canManage && <td>
                            {participant.registrationStatus === 'REGISTERED' ? (
                              <div className="attendance-row-actions">
                                <select
                                  value={manualReasons[participant.attendanceId] || ''}
                                  onChange={(event) => setManualReasons((current) => ({ ...current, [participant.attendanceId]: event.target.value }))}
                                  aria-label={`Correction reason for ${participant.studentName}`}
                                >
                                  <option value="">Select a reason</option>
                                  {MANUAL_ATTENDANCE_REASONS.map((reason) => (
                                    <option key={reason} value={reason}>{reason}</option>
                                  ))}
                                </select>
                                <button type="button" className="attendance-icon-button attendance-icon-button--present" title="Mark Present" aria-label={`Mark ${participant.studentName} present`} disabled={participant.attendanceStatus} onClick={() => handleManualUpdate(participant, true)}><UserCheck size={17} /></button>
                                <button type="button" className="attendance-icon-button attendance-icon-button--absent" title="Mark Absent" aria-label={`Mark ${participant.studentName} absent`} disabled={!participant.attendanceStatus} onClick={() => handleManualUpdate(participant, false)}><UserX size={17} /></button>
                              </div>
                            ) : '—'}
                          </td>}
                        </tr>
                      )) : <tr><td colSpan={canManage ? 9 : 8}>No participants match this filter.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : !events.length ? <div className="dash-empty-state">No approved events are available.</div> : null}
        </>
      )}
    </section>
  );
}
