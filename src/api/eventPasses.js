const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function parseJsonResponse(response) {
  const contentType = response.headers.get('content-type');
  if (!contentType || !contentType.includes('application/json')) {
    throw new Error(`Server returned a non-JSON response (${response.status} ${response.statusText}).`);
  }

  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.message || data.error || 'Request failed.');
    error.code = data.code;
    throw error;
  }
  return data;
}

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function getMyEventPasses(token) {
  const response = await fetch(`${API_BASE}/event-passes/my`, {
    headers: authHeaders(token),
  });
  return parseJsonResponse(response);
}

export async function getEventPass(token, registrationId) {
  const response = await fetch(`${API_BASE}/event-passes/${encodeURIComponent(registrationId)}`, {
    headers: authHeaders(token),
  });
  return parseJsonResponse(response);
}

export async function getTrustedDeviceStatus(token) {
  const response = await fetch(`${API_BASE}/trusted-devices/status`, { headers: authHeaders(token) });
  return parseJsonResponse(response);
}

export async function registerTrustedDevice(token, publicKeyJwk, deviceLabel) {
  const response = await fetch(`${API_BASE}/trusted-devices/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
    body: JSON.stringify({ publicKeyJwk, deviceLabel }),
  });
  return parseJsonResponse(response);
}

export async function createTrustedDeviceChallenge(token, deviceId) {
  const response = await fetch(`${API_BASE}/trusted-devices/challenge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
    body: JSON.stringify({ deviceId }),
  });
  return parseJsonResponse(response);
}

export async function revokeTrustedDevice(token, deviceId) {
  const response = await fetch(`${API_BASE}/trusted-devices/${encodeURIComponent(deviceId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  return parseJsonResponse(response);
}

export async function issueQrCredential(token, registrationId, payload) {
  const response = await fetch(`${API_BASE}/event-passes/${encodeURIComponent(registrationId)}/credential`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(response);
}
