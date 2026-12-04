import React, { useEffect, useState } from "react";
import "./UserManagementModal.css";

const ROLES = [
  ["admin", "Platform Admin"],
  ["student_coordinator", "Student Coordinator"],
  ["faculty_coordinator", "Faculty Coordinator"],
  ["hod", "HOD"],
  ["principal", "Principal"],
  ["dean", "Dean"],
];

const emptyForm = {
  name: "",
  email: "",
  password: "",
  role: "",
  department: "",
  societyIds: [],
  facultyCoordinatorIds: [],
};

export default function UserManagementModal({
  isOpen,
  onClose,
  token,
  currentUserId,
  currentUser,
  currentUserRole,
  allowedRoles = ROLES.map(([value]) => value),
}) {
  const [users, setUsers] = useState([]);
  const [societies, setSocieties] = useState([]);
  const [facultyCoordinators, setFacultyCoordinators] = useState([]);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const allowedSocietyIds = (currentUser?.societyIds
    || (currentUser?.societyId ? [currentUser.societyId] : [])).map(Number);
  const availableSocieties = currentUserRole === "faculty_coordinator"
    ? societies.filter((society) => allowedSocietyIds.includes(Number(society.id)))
    : societies;

  const allowedRolesKey = allowedRoles.join(",");
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg("");
    setSuccessMsg("");
    setIsLoading(true);
    const roleFilter = allowedRolesKey.split(",");
    Promise.all([
      fetch(`${import.meta.env.VITE_API_URL || "/api"}/admin/users`, {
        headers: { Authorization: `Bearer ${token}` },
      }).then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Failed to load users.");
        setUsers((data.users || []).filter((user) => roleFilter.includes(user.role)));
        setFacultyCoordinators(data.facultyCoordinators || []);
      }),
      fetch(`${import.meta.env.VITE_API_URL || "/api"}/societies`).then(
        async (response) => {
          const data = await response.json();
          if (!response.ok)
            throw new Error(data.message || "Failed to load societies.");
          setSocieties(data.societies || []);
        },
      ),
    ])
      .catch((error) => setErrorMsg(error.message))
      .finally(() => setIsLoading(false));
  }, [isOpen, token, allowedRolesKey]);

  if (!isOpen) return null;

  const startEditing = (user) => {
    setEditingUser(user);
    setForm({
      name: user.name,
      email: user.email,
      password: "",
      role: user.role,
      department: user.department || "",
      societyIds: user.societyIds || (user.societyId ? [user.societyId] : []),
      facultyCoordinatorIds: user.facultyCoordinatorIds || [],
    });
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleUpdate = async (event) => {
    event.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || "/api"}/admin/users/${editingUser.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(form),
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Failed to update user.");
      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.id === data.user.id ? data.user : user,
        ),
      );
      setEditingUser(null);
      setSuccessMsg("User updated successfully.");
    } catch (error) {
      setErrorMsg(error.message);
    }
  };

  const handleDelete = async (user) => {
    if (
      user.id === currentUserId ||
      !window.confirm(`Delete ${user.name}'s account?`)
    )
      return;
    setErrorMsg("");
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || "/api"}/admin/users/${user.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Failed to delete user.");
      setUsers((currentUsers) =>
        currentUsers.filter((item) => item.id !== user.id),
      );
      setSuccessMsg("User deleted successfully.");
    } catch (error) {
      setErrorMsg(error.message);
    }
  };

  return (
    <div
      className="user-management-overlay"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="user-management-container"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="user-management-header">
          <div>
            <h2>👥 Update Users</h2>
            <p>Modify or delete existing user accounts.</p>
          </div>
          <button
            className="user-management-close"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {errorMsg && (
          <div className="user-management-error" role="alert">
            ⚠️ {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="user-management-success">{successMsg}</div>
        )}

        {editingUser ? (
          <form className="user-management-form" onSubmit={handleUpdate}>
            <h3>Edit {editingUser.name}</h3>
            <label>
              Name
              <input
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                required
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={form.email}
                onChange={(event) =>
                  setForm({ ...form, email: event.target.value })
                }
                required
              />
            </label>
            <label>
              New password <span>(leave blank to keep current)</span>
              <input
                type="password"
                minLength="8"
                value={form.password}
                onChange={(event) =>
                  setForm({ ...form, password: event.target.value })
                }
              />
            </label>
            <label>
              Role
              <select
                value={form.role}
                onChange={(event) =>
                  setForm({ ...form, role: event.target.value })
                }
              >
                {ROLES.filter(([value]) => allowedRoles.includes(value)).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <span>Select multiple societies with Ctrl/Cmd-click.</span>
            </label>
            <label>
              Department
              <input
                value={form.department}
                onChange={(event) =>
                  setForm({ ...form, department: event.target.value })
                }
                required={form.role === "faculty_coordinator"}
              />
            </label>
            <label>
              Societies
              <select
                multiple
                required={form.role === "student_coordinator" || form.role === "faculty_coordinator"}
                value={form.societyIds.map(String)}
                onChange={(event) =>
                  setForm({
                    ...form,
                    societyIds: Array.from(event.target.selectedOptions, (option) =>
                      Number(option.value),
                    ),
                  })
                }
              >
                {availableSocieties.map((society) => (
                  <option key={society.id} value={society.id}>
                    {society.name}
                  </option>
                ))}
              </select>
              <span>Select multiple faculty coordinators with Ctrl/Cmd-click.</span>
            </label>
            {form.role === "student_coordinator" &&
              currentUserRole !== "faculty_coordinator" && (
                <label>
                  Faculty coordinators with access
                  <select
                    multiple
                    required
                    value={form.facultyCoordinatorIds}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        facultyCoordinatorIds: Array.from(
                          event.target.selectedOptions,
                          (option) => option.value,
                        ),
                      })
                    }
                  >
                    {facultyCoordinators.map((coordinator) => (
                      <option key={coordinator.id} value={coordinator.id}>
                        {coordinator.name} ({coordinator.department})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            <div className="user-management-form-actions">
              <button type="button" onClick={() => setEditingUser(null)}>
                Cancel
              </button>
              <button type="submit">Save changes</button>
            </div>
          </form>
        ) : (
          <div className="user-management-table-wrapper">
            {isLoading ? (
              <p>Loading users...</p>
            ) : (
              <table className="user-management-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Department</th>
                    <th>Society</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td>{user.name}</td>
                      <td>{user.email}</td>
                      <td>
                        {ROLES.find(([value]) => value === user.role)?.[1] ||
                          user.role}
                      </td>
                      <td>{user.department}</td>
                      <td>
                        {user.societyIds
                          ?.map((id) => societies.find((society) => society.id === id)?.name)
                          .filter(Boolean)
                          .join(", ") ||
                          societies.find((society) => society.id === user.societyId)?.name ||
                          "—"}
                      </td>
                      <td className="user-management-actions">
                        <button
                          onClick={() => startEditing(user)}
                          aria-label={`Edit ${user.name}`}
                          title="Edit"
                        >
                          ✎
                        </button>
                        <button
                          onClick={() => handleDelete(user)}
                          aria-label={`Delete ${user.name}`}
                          title="Delete"
                          disabled={user.id === currentUserId}
                        >
                          🗑
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
