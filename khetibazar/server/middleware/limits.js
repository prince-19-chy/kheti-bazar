const rateLimit = require('express-rate-limit');

// Memory store: limits apply per running instance. For strict global limits on
// Vercel, connect a shared store (for example Upstash Redis) here.
const reject = (req, res) => res.status(429).json({
  error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' }
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 240,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: reject
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: reject
});

const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: reject
});

const contactLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: reject
});

module.exports = { apiLimiter, authLimiter, uploadLimiter, contactLimiter };
