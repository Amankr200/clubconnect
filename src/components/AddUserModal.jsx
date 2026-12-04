import React, { useEffect, useState } from "react";
import "./AddUserModal.css";

const ROLES = [
  ["admin", "Platform Admin"],
  ["student_coordinator", "Student Coordinator"],
  ["faculty_coordinator", "Faculty Coordinator"],
  ["hod", "HOD"],
  ["principal", "Principal"],
  ["dean", "Dean"],
];

export default function AddUserModal({
  isOpen,
  onClose,
  token,
  onCoordinatorCreated,
  allowedRoles = ROLES.map(([value]) => value),
  currentUser,
  currentUserRole,
}) {
  const [societies, setSocieties] = useState([]);
  const [facultyCoordinators, setFacultyCoordinators] = useState([]);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "Select a role",
    department: "",
    societyIds: [],
    facultyCoordinatorIds: [],
  });
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const allowedSocietyIds = (currentUser?.societyIds
    || (currentUser?.societyId ? [currentUser.societyId] : [])).map(Number);
  const availableSocieties = currentUserRole === "faculty_coordinator"
    ? societies.filter((society) => allowedSocietyIds.includes(Number(society.id)))
    : societies;

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg("");
    fetch(`${import.meta.env.VITE_API_URL || "/api"}/societies`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Failed to load societies.");
        setSocieties(data.societies || []);
      })
      .catch((error) => setErrorMsg(error.message));
    if (currentUserRole !== "faculty_coordinator") {
      fetch(`${import.meta.env.VITE_API_URL || "/api"}/admin/users`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok)
            throw new Error(data.message || "Failed to load faculty coordinators.");
          setFacultyCoordinators(data.facultyCoordinators || []);
        })
        .catch((error) => setErrorMsg(error.message));
    }
  }, [isOpen, token, currentUserRole]);

  if (!isOpen) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setIsSubmitting(true);

    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || "/api"}/admin/users`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(form),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          `${data.message || "Failed to create user."}${
            data.errorCode ? ` (${data.errorCode})` : ""
          }`,
        );

      setSuccessMsg(
        data.reusedExistingUser
          ? `✓ ${data.message}`
          : `✓ ${data.user.name} was added as ${
              ROLES.find(([value]) => value === data.user.role)?.[1] || "user"
            }.`,
      );
      onCoordinatorCreated?.(data.user);
      setForm({
        name: "",
        email: "",
        password: "",
        role: allowedRoles[0] || "",
        department: "",
        societyIds: [],
        facultyCoordinatorIds: [],
      });
      setTimeout(onClose, 1200);
    } catch (error) {
      setErrorMsg(error.message || "Failed to create user.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="add-faculty-modal-overlay"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="add-faculty-modal-container"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="add-faculty-modal-header">
          <h2 className="add-faculty-modal-title">
            👥 Add User
          </h2>
          <button
            className="add-faculty-modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {errorMsg && (
          <div className="add-faculty-error-msg" role="alert">
            ⚠️ {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="add-faculty-success-msg">{successMsg}</div>
        )}

        <form onSubmit={handleSubmit}>
          <label className="add-faculty-form-label" htmlFor="faculty-name">
            Name
          </label>
          <input
            id="faculty-name"
            className="add-faculty-form-input"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
            disabled={isSubmitting}
          />

          <label className="add-faculty-form-label" htmlFor="faculty-email">
            Email
          </label>
          <input
            id="faculty-email"
            type="email"
            className="add-faculty-form-input"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
            disabled={isSubmitting}
          />

          <label className="add-faculty-form-label" htmlFor="faculty-password">
            Password <span>(required for new accounts; ignored for an existing student coordinator)</span>
          </label>
          <input
            id="faculty-password"
            type="password"
            className="add-faculty-form-input"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            disabled={isSubmitting}
          />

          <label className="add-faculty-form-label" htmlFor="faculty-role">
            Role
          </label>
          <select
            id="faculty-role"
            className="add-faculty-form-input"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            required
            disabled={isSubmitting}
          >
            <option value="">Select a role</option>
            {ROLES.filter(([value]) => allowedRoles.includes(value)).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>

          <label className="add-faculty-form-label" htmlFor="faculty-department">
            Department
          </label>
          <input
            id="faculty-department"
            className="add-faculty-form-input"
            value={form.department}
            onChange={(e) => setForm({ ...form, department: e.target.value })}
            required={form.role === "faculty_coordinator"}
            disabled={isSubmitting}
          />

          <label className="add-faculty-form-label" htmlFor="faculty-societies">
            Societies assigned to this coordinator
          </label>
          <select
            id="faculty-societies"
            className="add-faculty-form-input"
            multiple
            value={form.societyIds.map(String)}
            required={form.role === "student_coordinator" || form.role === "faculty_coordinator"}
            onChange={(e) =>
              setForm({
                ...form,
                societyIds: Array.from(e.target.selectedOptions, (option) =>
                  Number(option.value),
                ),
              })
            }
            disabled={isSubmitting || societies.length === 0}
          >
            {availableSocieties.map((society) => (
              <option key={society.id} value={society.id}>
                {society.name}
              </option>
            ))}
          </select>
          <small>Select multiple societies with Ctrl/Cmd-click.</small>

          {form.role === "student_coordinator" &&
            currentUserRole !== "faculty_coordinator" && (
              <>
                <label
                  className="add-faculty-form-label"
                  htmlFor="student-faculty-coordinators"
                >
                  Faculty coordinators who can review this student's events
                </label>
                <select
                  id="student-faculty-coordinators"
                  className="add-faculty-form-input"
                  multiple
                  value={form.facultyCoordinatorIds}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      facultyCoordinatorIds: Array.from(
                        e.target.selectedOptions,
                        (option) => option.value,
                      ),
                    })
                  }
                  disabled={isSubmitting}
                >
                  {facultyCoordinators.map((coordinator) => (
                    <option key={coordinator.id} value={coordinator.id}>
                      {coordinator.name} ({coordinator.department})
                    </option>
                  ))}
                </select>
              </>
            )}

          <button
            type="submit"
            className="add-faculty-submit-btn"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating account..." : "Create User"}
          </button>
        </form>
      </div>
    </div>
  );
}
