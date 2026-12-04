const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const bcrypt = require('bcryptjs');
const express = require('express');
const db = require('../db');
const authRoutes = require('../routes/auth');

function postJson(port, body) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      hostname: '127.0.0.1',
      port,
      path: '/api/auth/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

test('login uses the selected account type when an email exists in both tables', async () => {
  const email = 'shared@example.com';
  const studentPassword = 'student-password';
  const coordinatorPassword = 'coordinator-password';
  const studentPasswordHash = await bcrypt.hash(studentPassword, 4);
  const coordinatorPasswordHash = await bcrypt.hash(coordinatorPassword, 4);
  const originalQuery = db.query;
  db.query = async (sql) => {
    if (sql.includes('FROM students')) {
      return {
        rows: [{
          enrollment_id: 12345,
          name: 'Regular Student',
          college_email_id: email,
          password: studentPasswordHash,
        }],
      };
    }
    if (sql.includes('FROM users')) {
      return {
        rows: [{
          id: '00000000-0000-0000-0000-000000000001',
          name: 'Student Coordinator',
          email,
          password_hash: coordinatorPasswordHash,
          role: 'student_coordinator',
          society_ids: [1],
          faculty_coordinator_ids: [],
        }],
      };
    }
    throw new Error(`Unexpected query: ${sql}`);
  };

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const port = server.address().port;
    const coordinatorLogin = await postJson(port, {
      email,
      password: coordinatorPassword,
      role: 'student_coordinator',
    });
    assert.equal(coordinatorLogin.status, 200);
    assert.equal(coordinatorLogin.body.user.role, 'student_coordinator');

    const studentLogin = await postJson(port, {
      email,
      password: studentPassword,
      role: 'student',
    });
    assert.equal(studentLogin.status, 200);
    assert.equal(studentLogin.body.user.role, 'student');
  } finally {
    db.query = originalQuery;
    await new Promise((resolve) => server.close(resolve));
  }
});
