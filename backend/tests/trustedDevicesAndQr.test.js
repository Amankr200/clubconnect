const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const trustedDeviceModel = require('../models/trustedDeviceModel');
const eventPassModel = require('../models/eventPassModel');

function base64Url(value) {
  return Buffer.from(value).toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

test('P-256 challenge signature succeeds for the matching public key', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' });
  const challengeBytes = crypto.randomBytes(32);
  const challenge = base64Url(challengeBytes);
  const signature = crypto.sign('sha256', challengeBytes, privateKey);

  assert.doesNotThrow(() => trustedDeviceModel.verifyChallengeSignature(
    jwk,
    challenge,
    base64Url(signature),
  ));
});

test('P-256 challenge signature fails for an incorrect signature', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' });
  const challenge = base64Url(crypto.randomBytes(32));
  const wrongSignature = crypto.sign('sha256', crypto.randomBytes(32), privateKey);

  assert.throws(
    () => trustedDeviceModel.verifyChallengeSignature(jwk, challenge, base64Url(wrongSignature)),
    (error) => error.code === 'CHALLENGE_SIGNATURE_INVALID',
  );
});

test('QR credentials are HMAC-bound and altered credentials are rejected', () => {
  const nonce = crypto.randomBytes(32).toString('hex');
  const credential = `${nonce}.${eventPassModel.signCredential(nonce)}`;

  assert.equal(eventPassModel.verifyCredential(credential), nonce);
  assert.equal(eventPassModel.verifyCredential(`${nonce}.${'0'.repeat(64)}`), null);
  assert.equal(eventPassModel.verifyCredential(nonce), null);
});

test('Web Crypto P-1363 signatures are accepted after normalization', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' });
  const challengeBytes = crypto.randomBytes(32);
  const challenge = base64Url(challengeBytes);
  const derSignature = crypto.sign('sha256', challengeBytes, privateKey);

  let offset = 0;
  if (derSignature[offset++] !== 0x30) throw new Error('Invalid DER signature');
  offset += derSignature[offset] < 128 ? 1 : derSignature[offset] & 0x7f;
  const readInteger = () => {
    assert.equal(derSignature[offset++], 0x02);
    const length = derSignature[offset++];
    let value = derSignature.subarray(offset, offset + length);
    offset += length;
    if (value[0] === 0) value = value.subarray(1);
    return Buffer.concat([Buffer.alloc(32 - value.length), value]);
  };
  const r = readInteger();
  const s = readInteger();
  const rawSignature = Buffer.concat([r, s]);

  assert.doesNotThrow(() => trustedDeviceModel.verifyChallengeSignature(
    jwk,
    challenge,
    base64Url(rawSignature),
  ));
});
