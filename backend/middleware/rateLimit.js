function createRateLimit({ windowMs, max, code = 'RATE_LIMITED', message = 'Too many requests. Please try again shortly.' }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = `${req.ip}:${req.user?.id || 'anonymous'}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ success: false, code, message });
    }
    return next();
  };
}

module.exports = createRateLimit;
