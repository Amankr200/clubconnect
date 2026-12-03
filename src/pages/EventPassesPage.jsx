import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  getEventPass,
  getMyEventPasses,
  getTrustedDeviceStatus,
  registerTrustedDevice,
  createTrustedDeviceChallenge,
  issueQrCredential,
  revokeTrustedDevice,
} from '../api/eventPasses.js';
import {
  getLocalDevice,
  createAndStoreLocalDevice,
  setLocalDeviceId,
  clearLocalDevice,
  signChallenge,
} from '../utils/trustedDevice.js';
import './EventPassesPage.css';

function passStatusLabel(status) {
  if (status === 'active') return 'QR Active';
  if (status === 'closed') return 'Attendance Window Closed';
  return 'QR Not Available Yet';
}

export default function EventPassesPage({ token }) {
  const [passes, setPasses] = useState([]);
  const [selectedRegistrationId, setSelectedRegistrationId] = useState(null);
  const [selectedPass, setSelectedPass] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingPass, setLoadingPass] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [trustedDevice, setTrustedDevice] = useState(null);
  const [localDevice, setLocalDevice] = useState(null);
  const [credential, setCredential] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    getMyEventPasses(token)
      .then((result) => { if (active) setPasses(result); })
      .catch((loadError) => { if (active) setError(loadError.message || 'Unable to load event passes.'); })
      .finally(() => { if (active) setLoadingList(false); });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    let active = true;
    Promise.all([getTrustedDeviceStatus(token), getLocalDevice()])
      .then(([status, device]) => {
        if (!active) return;
        setTrustedDevice(status.device);
        setLocalDevice(device || null);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Unable to load trusted-device status.');
      });
    return () => { active = false; };
  }, [token, refreshTick]);

  useEffect(() => {
    if (!selectedRegistrationId) return undefined;
    let active = true;
    const loadPass = async () => {
      try {
        const result = await getEventPass(token, selectedRegistrationId);
        if (active) {
          setSelectedPass(result);
          setError('');
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load this event pass.');
      } finally {
        if (active) setLoadingPass(false);
      }
    };

    setLoadingPass(true);
    loadPass();
    return () => {
      active = false;
    };
  }, [token, selectedRegistrationId, selectedPass?.qrStatus]);

  useEffect(() => {
    if (!selectedRegistrationId) return undefined;
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, [selectedRegistrationId]);

  useEffect(() => {
    if (!selectedRegistrationId || !selectedPass?.qrActive || !trustedDevice?.id) return undefined;
    if (!localDevice?.privateKey || localDevice.deviceId !== trustedDevice.id) return undefined;

    let active = true;
    let timer = null;
    const refreshCredential = async () => {
      try {
        const challenge = await createTrustedDeviceChallenge(token, trustedDevice.id);
        const signature = await signChallenge(challenge.challenge);
        const result = await issueQrCredential(token, selectedRegistrationId, {
          deviceId: trustedDevice.id,
          challengeId: challenge.challengeId,
          challenge: challenge.challenge,
          signature,
        });
        if (!active) return;
        setCredential(result);
        setError('');
        const expires = new Date(result.expiresAt).getTime();
        const delay = Math.max(100, expires - Date.now() - 1200);
        timer = window.setTimeout(refreshCredential, delay);
      } catch (refreshError) {
        if (!active) return;
        if (refreshError.code === 'DEVICE_NOT_ACTIVE' || refreshError.code === 'CHALLENGE_REUSED') {
          setRefreshTick((tick) => tick + 1);
        } else {
          setError(refreshError.message || 'Unable to refresh the QR credential.');
        }
      }
    };
    refreshCredential();
    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [token, selectedRegistrationId, selectedPass?.qrActive, trustedDevice?.id, localDevice?.deviceId, refreshTick]);

  const enrolDevice = async () => {
    try {
      setLoadingPass(true);
      await clearLocalDevice();
      const local = await createAndStoreLocalDevice();
      const registered = await registerTrustedDevice(token, local.publicKeyJwk, local.deviceLabel);
      await setLocalDeviceId(registered.device.id);
      setLocalDevice(await getLocalDevice());
      setTrustedDevice(registered.device);
      setRefreshTick((tick) => tick + 1);
      setError('');
    } catch (registrationError) {
      setError(registrationError.message || 'Unable to register this trusted device.');
    } finally {
      setLoadingPass(false);
    }
  };

  const revokeDevice = async () => {
    if (!trustedDevice?.id) return;
    try {
      await revokeTrustedDevice(token, trustedDevice.id);
      await clearLocalDevice();
      setTrustedDevice(null);
      setLocalDevice(null);
      setCredential(null);
      setError('');
    } catch (revokeError) {
      setError(revokeError.message || 'Unable to revoke this trusted device.');
    }
  };

  const openPass = (registrationId) => {
    setError('');
    setSelectedPass(null);
    setSelectedRegistrationId(registrationId);
  };

  const isExpired = selectedPass?.attendanceEndTime
    ? now >= new Date(selectedPass.attendanceEndTime).getTime()
    : false;
  const credentialExpired = credential?.expiresAt
    ? now >= new Date(credential.expiresAt).getTime()
    : true;
  const isQrActive = Boolean(selectedPass?.qrActive && credential?.credential && !credentialExpired);
  const qrStatus = isExpired ? 'closed' : selectedPass?.qrStatus;
  const sortedPasses = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return [...passes].sort((a, b) => {
      const aDate = new Date(`${String(a.eventDate).slice(0, 10)}T00:00:00`);
      const bDate = new Date(`${String(b.eventDate).slice(0, 10)}T00:00:00`);
      const aTime = Number.isFinite(aDate.getTime()) ? aDate.getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = Number.isFinite(bDate.getTime()) ? bDate.getTime() : Number.MAX_SAFE_INTEGER;
      const aUpcoming = aTime >= today.getTime();
      const bUpcoming = bTime >= today.getTime();

      if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
      if (aUpcoming) return aTime - bTime;
      return bTime - aTime;
    });
  }, [passes]);

  if (selectedRegistrationId) {
    return (
      <section className="event-passes-page">
        <button className="btn-outline" type="button" onClick={() => { setSelectedRegistrationId(null); setSelectedPass(null); setError(''); }}>
          ← My Event Passes
        </button>
        {loadingPass && !selectedPass && <p role="status">Loading event pass…</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        {selectedPass && (
          <article className="dash-card event-pass-detail">
            <div className="event-pass-heading">
              <div>
                <h2 className="dash-card-title">{selectedPass.eventName}</h2>
                <p className="dash-card-subtitle">{selectedPass.societyName}</p>
              </div>
              <span className={`event-pass-status event-pass-status--${qrStatus || 'not_started'}`}>
                {passStatusLabel(qrStatus)}
              </span>
            </div>
            <dl className="event-pass-meta">
              <div><dt>Date</dt><dd>{selectedPass.eventDate}</dd></div>
              <div><dt>Venue</dt><dd>{selectedPass.venue}</dd></div>
              <div><dt>Registration</dt><dd>{selectedPass.registrationStatus}</dd></div>
              <div><dt>QR Window</dt><dd>{selectedPass.attendanceStartTime ? new Date(selectedPass.attendanceStartTime).toLocaleString() : 'Not configured'} – {selectedPass.attendanceEndTime ? new Date(selectedPass.attendanceEndTime).toLocaleString() : 'Not configured'}</dd></div>
            </dl>
            <div className="event-pass-qr" aria-live="polite">
              {isQrActive ? (
                <QRCodeSVG
                  value={JSON.stringify({
                    credential: credential.credential,
                    issuedAt: credential.issuedAt,
                    expiresAt: credential.expiresAt,
                  })}
                  size={240}
                  level="H"
                  title="Event pass QR code"
                />
              ) : (
                <p>{selectedPass?.qrActive ? 'Trusted-device authentication required or QR is refreshing…' : passStatusLabel(qrStatus)}</p>
              )}
              {selectedPass?.qrActive && (!trustedDevice || !localDevice?.privateKey || localDevice?.deviceId !== trustedDevice?.id) && (
                <button className="btn-action-primary" type="button" onClick={enrolDevice}>
                  Register or re-enrol this trusted device
                </button>
              )}
              {trustedDevice && (
                <button className="btn-outline" type="button" onClick={revokeDevice}>
                  Revoke trusted device
                </button>
              )}
            </div>
          </article>
        )}
      </section>
    );
  }

  return (
    <section className="event-passes-page">
      <header className="event-passes-header">
        <div>
          <h1>My Event Passes</h1>
          <p>Passes are available for active event registrations.</p>
        </div>
      </header>
      {error && <p role="alert" className="form-error">{error}</p>}
      {loadingList ? <p role="status">Loading event passes…</p> : sortedPasses.length ? (
        <div className="event-pass-list">
          {sortedPasses.map((pass) => (
            <article className="dash-card event-pass-row" key={pass.registrationId}>
              <div>
                <h2>{pass.eventName}</h2>
                <p>{pass.eventDate} · {pass.venue}</p>
              </div>
              <div className="event-pass-footer">
                <div className={`event-pass-status event-pass-status--${pass.qrStatus}`}>
                  {passStatusLabel(pass.qrStatus)}
                </div>
                <button className="btn-action-primary" type="button" onClick={() => openPass(pass.registrationId)}>
                  View Pass
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="dash-empty-state">No active RSVP registrations have event passes yet.</div>
      )}
    </section>
  );
}
