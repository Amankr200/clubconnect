const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const createRateLimit = require('../middleware/rateLimit');
const trustedDeviceModel = require('../models/trustedDeviceModel');

const router = express.Router();

function requireStudent(req, res, next) {
  if (req.user?.role !== 'student') {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Only students can manage trusted devices.' });
  }
  return next();
}

function sendError(res, error) {
  const statuses = {
    INVALID_PUBLIC_KEY: 400,
    INVALID_DEVICE: 400,
    DEVICE_NOT_ACTIVE: 403,
    DEVICE_NOT_FOUND: 404,
  };
  const status = statuses[error?.code] || 500;
  if (status === 500) console.error('[trusted-devices]', error);
  return res.status(status).json({
    success: false,
    code: error?.code || 'INTERNAL_SERVER_ERROR',
    message: status === 500 ? 'Unable to manage trusted device.' : error.message,
  });
}

router.use('/trusted-devices', requireAuth, requireStudent);
router.use('/trusted-devices', createRateLimit({ windowMs: 60 * 1000, max: 30 }));

router.get('/trusted-devices/status', async (req, res) => {
  try {
    return res.json(await trustedDeviceModel.status(req.user.id));
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/trusted-devices/register', async (req, res) => {
  try {
    return res.status(201).json(await trustedDeviceModel.register(
      req.user.id,
      req.body?.publicKeyJwk,
      req.body?.deviceLabel,
    ));
  } catch (error) {
    return sendError(res, error);
  }
});

router.post('/trusted-devices/challenge', async (req, res) => {
  try {
    return res.status(201).json(await trustedDeviceModel.createChallenge(
      req.user.id,
      req.body?.deviceId,
    ));
  } catch (error) {
    return sendError(res, error);
  }
});

router.delete('/trusted-devices/:deviceId', async (req, res) => {
  try {
    return res.json(await trustedDeviceModel.revoke(req.user.id, req.params.deviceId));
  } catch (error) {
    return sendError(res, error);
  }
});

module.exports = router;
