const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('../db');
const adminRoutes = require('../routes/admin');

function postJson(port, token, body) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: '127.0.0.1',
      port,
      path: '/api/admin/users',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    }, (response) => {
      let responseBody = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { responseBody += chunk; });
      response.on('end', () => {
        resolve({ status: response.statusCode, body: JSON.parse(responseBody) });
      });
    });
    request.on('error', reject);
    request.end(JSON.stringify(body));
  });
}

test('adding a society to an existing student coordinator preserves their password', async () => {
  const facultyId = '00000000-0000-0000-0000-000000000001';
  const existingFacultyId = '00000000-0000-0000-0000-000000000002';
  const studentId = '00000000-0000-0000-0000-000000000003';
  const email = 'coordinator@example.com';
  const facultyRow = {
    id: facultyId,
    name: 'Current Faculty',
    email: 'faculty@example.com',
    role: 'faculty_coordinator',
    society_id: 2,
    society_ids: [2],
    faculty_coordinator_ids: [],
  };
  const existingCoordinator = {
    id: studentId,
    name: 'Existing Coordinator',
    email,
    password_hash: 'unchanged-password-hash',
    role: 'student_coordinator',
    department: '',
    parent: null,
    society_id: 1,
    society_ids: [1],
    faculty_coordinator_ids: [existingFacultyId],
  };
  let updatedParameters;
  const originalQuery = db.query;
  db.query = async (sql, parameters) => {
    if (sql.includes('WHERE id::text = $1')) {
      return { rows: [facultyRow] };
    }
    if (sql.includes('LOWER(email) = LOWER($1)')) {
      return { rows: [existingCoordinator] };
    }
    if (sql.includes('FROM societies WHERE id = $1')) {
      return { rows: [{ id: 2, name: 'Society Two' }] };
    }
    if (sql.includes('WHERE id = ANY($1::uuid[])')) {
      return {
        rows: [
          { id: existingFacultyId, role: 'faculty_coordinator' },
          facultyRow,
        ],
      };
    }
    if (sql.includes('UPDATE users')) {
      updatedParameters = parameters;
      return {
        rows: [{
          ...existingCoordinator,
          society_ids: [1, 2],
          faculty_coordinator_ids: [existingFacultyId, facultyId],
        }],
      };
    }
    throw new Error(`Unexpected query: ${sql}`);
  };

  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const token = jwt.sign(
      { id: facultyId, role: 'faculty_coordinator' },
      process.env.JWT_SECRET || 'clubconnect_super_secret_jwt_key_2026',
    );
    const response = await postJson(server.address().port, token, {
      name: 'Entered Name',
      email,
      password: '',
      role: 'student_coordinator',
      societyIds: [2],
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.reusedExistingUser, true);
    assert.deepEqual(response.body.user.societyIds, [1, 2]);
    assert.deepEqual(response.body.user.facultyCoordinatorIds, [existingFacultyId, facultyId]);
    assert.equal(updatedParameters[2], null);
  } finally {
    db.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
  }
});
