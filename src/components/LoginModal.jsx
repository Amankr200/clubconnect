import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { useAuth, ROLE_META } from '../context/AuthContext';
import StudentRegistrationModal from './StudentRegistrationModal.jsx';
import clubConnectLogo from '../assets/clubconnectlogo.png';
import './LoginModal.css';

const ROLE_IDS = [
  'principal',
  'dean',
  'hod',
  'faculty_coordinator',
  'student_coordinator',
  'student',
  'admin',
];

const ROLE_DEFAULT_CREDENTIALS = {
  principal: { email: 'principal@bpit.ac.in', password: 'Principal@123' },
  dean: { email: 'dean@bpit.ac.in', password: 'Dean@456' },
  hod: { email: 'hod@bpit.ac.in', password: 'Hod@123' },
  faculty_coordinator: { email: 'faculty.coord@bpit.ac.in', password: 'Faculty@123' },
  student_coordinator: { email: 'student.coord@bpit.ac.in', password: 'Student@123' },
  student: { email: 'aarav.sharma@bpit.ac.in', password: 'Student#001' },
  admin: { email: 'admin@bpit.ac.in', password: 'Admin@123' },
};

const AUTH_ROLES = ROLE_IDS.map((id) => ({
  id,
  ...ROLE_META[id],
  label: id === 'student' ? 'Regular Student' : ROLE_META[id].label,
}));

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getDefaultForm = (roleId) => ROLE_DEFAULT_CREDENTIALS[roleId] || { email: '', password: '' };

export default function LoginModal({ initialRole = 'student', onClose, onLoginSuccess }) {
  const { login } = useAuth();
  const [selectedRole, setSelectedRole] = useState(initialRole);
  const [form, setForm] = useState(() => getDefaultForm(initialRole));
  const [showPassword, setShowPassword] = useState(false);
  const [showRegistration, setShowRegistration] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const modalRef = useRef(null);
  const showRegistrationRef = useRef(showRegistration);
  showRegistrationRef.current = showRegistration;

  const selectedRoleData = AUTH_ROLES.find((role) => role.id === selectedRole) || AUTH_ROLES[5];
  const roleTextColor = ['student', 'student_coordinator', 'faculty_coordinator', 'admin'].includes(selectedRole)
    ? '#0F172A'
    : '#FFFFFF';

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => {
      modalRef.current?.querySelector(`[data-role-option="${initialRole}"]`)?.focus();
    });

    const handleKeyDown = (event) => {
      if (showRegistrationRef.current) return;
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !modalRef.current) return;

      const focusable = [...modalRef.current.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [initialRole, onClose]);

  const handleRoleSelect = (roleId) => {
    if (loading) return;
    setSelectedRole(roleId);
    setForm(getDefaultForm(roleId));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const email = form.email.trim();
    if (!email || !EMAIL_PATTERN.test(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!form.password) {
      setError('Enter your password.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const userData = await login(email, form.password, selectedRole);
      onLoginSuccess?.(
        `Welcome, ${userData.name}! Signed in as ${ROLE_META[userData.role]?.label ?? userData.role}`,
      );
    } catch (loginError) {
      setError(loginError.message || 'Sign in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="lp-root lp-auth-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading && !showRegistration) onClose();
      }}
    >
      <section
        ref={modalRef}
        className="lp-auth-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lp-auth-title"
        aria-describedby="lp-auth-description"
        style={{
          '--auth-role-color': selectedRoleData.color,
          '--auth-role-text': roleTextColor,
        }}
      >
        <header className="lp-auth-header">
          <div className="lp-auth-brand">
            <img src={clubConnectLogo} alt="" />
            <span>ClubConnect</span>
          </div>
          <button
            className="lp-auth-close"
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            disabled={loading}
          >
            <X size={19} />
          </button>
        </header>

        <div className="lp-auth-content">
          <h2 id="lp-auth-title">Welcome to ClubConnect</h2>
          <p id="lp-auth-description" className="lp-auth-description">
            Select your role to access your personalized workspace.
          </p>

          <div className="lp-auth-role-grid" role="group" aria-label="Choose your role">
            {AUTH_ROLES.map((role) => (
              <button
                key={role.id}
                className={`lp-auth-role${selectedRole === role.id ? ' is-selected' : ''}`}
                type="button"
                data-role-option={role.id}
                aria-pressed={selectedRole === role.id}
                disabled={loading}
                onClick={() => handleRoleSelect(role.id)}
                style={{ '--auth-option-color': role.color }}
              >
                <span className="lp-auth-role-emoji" aria-hidden="true">{role.emoji}</span>
                <span className="lp-auth-role-label">{role.id === 'student' ? 'Regular Student' : role.label}</span>
              </button>
            ))}
          </div>

          <p className="lp-auth-role-description">{selectedRoleData.description}</p>

          <form className="lp-auth-form" onSubmit={handleSubmit} noValidate>
            <div className="lp-auth-field">
              <label htmlFor="lp-auth-email">Email Address</label>
              <input
                id="lp-auth-email"
                type="email"
                placeholder="you@bpit.ac.in"
                autoComplete="email"
                value={form.email}
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                aria-invalid={Boolean(error && (!form.email.trim() || !EMAIL_PATTERN.test(form.email.trim())))}
                disabled={loading}
                required
              />
            </div>

            <div className="lp-auth-field">
              <label htmlFor="lp-auth-password">Password</label>
              <div className="lp-auth-password-wrap">
                <input
                  id="lp-auth-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  value={form.password}
                  onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                  aria-invalid={Boolean(error && !form.password)}
                  disabled={loading}
                  required
                />
                <button
                  className="lp-auth-password-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  disabled={loading}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && <p className="lp-auth-error" role="alert">{error}</p>}

            <button className="lp-auth-submit" type="submit" disabled={loading}>
              {loading ? <><span className="lp-auth-spinner" /> Signing in…</> : 'Sign In'}
            </button>
          </form>

          {selectedRole === 'student' && (
            <p className="lp-auth-register">
              New Student?{' '}
              <button
                type="button"
                onClick={() => setShowRegistration(true)}
                disabled={loading}
              >
                Create an Account
              </button>
            </p>
          )}
        </div>
      </section>

      {showRegistration && (
        <StudentRegistrationModal
          onClose={() => setShowRegistration(false)}
          onRegistered={(email) => {
            setForm((current) => ({ ...current, email, password: '' }));
            setError('');
            setShowPassword(false);
            setShowRegistration(false);
          }}
        />
      )}
    </div>
  );
}
