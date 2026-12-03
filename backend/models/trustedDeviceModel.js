const crypto = require('crypto');
const db = require('../db');

class TrustedDeviceError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function base64UrlDecode(value) {
  if (typeof value !== 'string' || !value) throw new TrustedDeviceError('INVALID_PUBLIC_KEY', 'A valid P-256 public key is required.');
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function p1363SignatureToDer(signature) {
  if (signature.length !== 64) return signature;
  const encodeInteger = (value) => {
    let bytes = value;
    while (bytes.length > 1 && bytes[0] === 0) bytes = bytes.subarray(1);
    if (bytes[0] & 0x80) bytes = Buffer.concat([Buffer.from([0]), bytes]);
    return Buffer.concat([Buffer.from([0x02, bytes.length]), bytes]);
  };
  const r = encodeInteger(signature.subarray(0, 32));
  const s = encodeInteger(signature.subarray(32, 64));
  const content = Buffer.concat([r, s]);
  return Buffer.concat([Buffer.from([0x30, content.length]), content]);
}

function validatePublicKeyJwk(publicKeyJwk) {
  if (!publicKeyJwk
    || publicKeyJwk.kty !== 'EC'
    || publicKeyJwk.crv !== 'P-256'
    || typeof publicKeyJwk.x !== 'string'
    || typeof publicKeyJwk.y !== 'string'
    || publicKeyJwk.d) {
    throw new TrustedDeviceError('INVALID_PUBLIC_KEY', 'A P-256 public key is required.');
  }
  const x = base64UrlDecode(publicKeyJwk.x);
  const y = base64UrlDecode(publicKeyJwk.y);
  if (x.length !== 32 || y.length !== 32) {
    throw new TrustedDeviceError('INVALID_PUBLIC_KEY', 'The P-256 public key is invalid.');
  }
  try {
    crypto.createPublicKey({ key: publicKeyJwk, format: 'jwk' });
  } catch {
    throw new TrustedDeviceError('INVALID_PUBLIC_KEY', 'The P-256 public key is invalid.');
  }
}

async function status(studentId) {
  const result = await db.query(
    `SELECT id, device_label, created_at, revoked_at
     FROM trusted_devices
     WHERE student_id = $1 AND is_active = TRUE
     LIMIT 1`,
    [studentId],
  );
  return { device: result.rows[0] || null };
}

async function register(studentId, publicKeyJwk, deviceLabel) {
  validatePublicKeyJwk(publicKeyJwk);
  const label = typeof deviceLabel === 'string' ? deviceLabel.trim().slice(0, 100) : '';
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE trusted_devices
       SET is_active = FALSE, revoked_at = COALESCE(revoked_at, NOW())
       WHERE student_id = $1 AND is_active = TRUE`,
      [studentId],
    );
    const result = await client.query(
      `INSERT INTO trusted_devices (student_id, public_key_jwk, device_label)
       VALUES ($1, $2::jsonb, $3)
       RETURNING id, device_label, created_at`,
      [studentId, JSON.stringify(publicKeyJwk), label],
    );
    await client.query('COMMIT');
    return { device: result.rows[0] };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function revoke(studentId, deviceId) {
  if (!deviceId || !/^[0-9a-f-]{36}$/i.test(deviceId)) {
    throw new TrustedDeviceError('INVALID_DEVICE', 'The trusted device ID is invalid.');
  }
  const result = await db.query(
    `UPDATE trusted_devices
     SET is_active = FALSE, revoked_at = COALESCE(revoked_at, NOW())
     WHERE id = $1 AND student_id = $2 AND is_active = TRUE
     RETURNING id`,
    [deviceId, studentId],
  );
  if (!result.rows[0]) throw new TrustedDeviceError('DEVICE_NOT_FOUND', 'Trusted device not found.');
  return { revoked: true };
}

async function createChallenge(studentId, deviceId) {
  if (!deviceId || !/^[0-9a-f-]{36}$/i.test(deviceId)) {
    throw new TrustedDeviceError('DEVICE_NOT_ACTIVE', 'This device is not registered or has been revoked.');
  }
  const device = await db.query(
    `SELECT id FROM trusted_devices
     WHERE id = $1 AND student_id = $2 AND is_active = TRUE`,
    [deviceId, studentId],
  );
  if (!device.rows[0]) throw new TrustedDeviceError('DEVICE_NOT_ACTIVE', 'This device is not registered or has been revoked.');

  const challenge = crypto.randomBytes(32);
  const challengeHash = crypto.createHash('sha256').update(challenge).digest('hex');
  const inserted = await db.query(
    `INSERT INTO trusted_device_challenges (device_id, student_id, challenge_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '30 seconds')
     RETURNING id, expires_at`,
    [deviceId, studentId, challengeHash],
  );
  return {
    challengeId: inserted.rows[0].id,
    challenge: challenge.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, ''),
    expiresAt: inserted.rows[0].expires_at,
  };
}

function verifyChallengeSignature(publicKeyJwk, challenge, signature) {
  validatePublicKeyJwk(publicKeyJwk);
  let challengeBytes;
  let signatureBytes;
  try {
    challengeBytes = base64UrlDecode(challenge);
    signatureBytes = Buffer.from(signature.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  } catch {
    throw new TrustedDeviceError('CHALLENGE_SIGNATURE_INVALID', 'The challenge signature is invalid.');
  }
  let publicKey;
  try {
    publicKey = crypto.createPublicKey({ key: publicKeyJwk, format: 'jwk' });
  } catch {
    throw new TrustedDeviceError('INVALID_PUBLIC_KEY', 'The trusted public key is invalid.');
  }
  const normalizedSignature = p1363SignatureToDer(signatureBytes);
  if (!crypto.verify('sha256', challengeBytes, publicKey, normalizedSignature)) {
    throw new TrustedDeviceError('CHALLENGE_SIGNATURE_INVALID', 'The challenge signature is invalid.');
  }
}

async function consumeChallengeForCredential(client, studentId, deviceId, challengeId, challenge, signature) {
  if (!challengeId || typeof challenge !== 'string' || typeof signature !== 'string') {
    throw new TrustedDeviceError('CHALLENGE_INVALID', 'A valid signed challenge is required.');
  }
  const challengeResult = await client.query(
    `SELECT challenge.id, challenge.challenge_hash, challenge.expires_at, challenge.used_at,
            device.public_key_jwk
     FROM trusted_device_challenges AS challenge
     JOIN trusted_devices AS device ON device.id = challenge.device_id
     WHERE challenge.id = $1
       AND challenge.student_id = $2
       AND challenge.device_id = $3
       AND device.student_id = $2
       AND device.is_active = TRUE
     FOR UPDATE OF challenge`,
    [challengeId, studentId, deviceId],
  );
  const challengeRow = challengeResult.rows[0];
  if (!challengeRow) throw new TrustedDeviceError('CHALLENGE_INVALID', 'The challenge is invalid or the device was revoked.');
  if (challengeRow.used_at) throw new TrustedDeviceError('CHALLENGE_REUSED', 'The challenge has already been used.');
  if (new Date(challengeRow.expires_at).getTime() <= Date.now()) {
    throw new TrustedDeviceError('CHALLENGE_EXPIRED', 'The challenge has expired.');
  }

  let challengeBytes;
  try {
    challengeBytes = base64UrlDecode(challenge);
  } catch {
    throw new TrustedDeviceError('CHALLENGE_INVALID', 'The challenge is invalid.');
  }
  const actualHash = crypto.createHash('sha256').update(challengeBytes).digest('hex');
  if (actualHash !== challengeRow.challenge_hash) {
    throw new TrustedDeviceError('CHALLENGE_INVALID', 'The challenge is invalid.');
  }
  verifyChallengeSignature(challengeRow.public_key_jwk, challenge, signature);

  const consumed = await client.query(
    `UPDATE trusted_device_challenges
     SET used_at = NOW()
     WHERE id = $1 AND used_at IS NULL
       AND expires_at > NOW()
     RETURNING id`,
    [challengeId],
  );
  if (!consumed.rows[0]) throw new TrustedDeviceError('CHALLENGE_REUSED', 'The challenge has already been used.');
  return true;
}

module.exports = {
  TrustedDeviceError,
  status,
  register,
  revoke,
  createChallenge,
  consumeChallengeForCredential,
  verifyChallengeSignature,
  validatePublicKeyJwk,
};
