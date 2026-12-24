const express = require('express');
const { anonClient, storagePublicUrl } = require('./config/supabase');
const { wrap, run } = require('./lib');
const { apiLimiter, authLimiter, uploadLimiter, contactLimiter } = require('./middleware/limits');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// This Express app serves the JSON API only. The static frontend is delivered
// from public/ by Vercel in production and by server/dev.js locally.
app.use('/api', apiLimiter);

app.get('/api/health', (req, res) => res.json({ data: { ok: true, service: 'khetibazar' } }));

// Public browser configuration (no secrets): where uploaded listing images are served from.
app.get('/api/config', (req, res) => res.json({ data: { storage_public_url: storagePublicUrl() } }));

// Public crop list (active crops only).
app.get('/api/crops', wrap(async (req, res) => {
  res.json({ data: run(await anonClient().from('crops').select('*').eq('is_active', true).order('name_en')) });
}));

// Image uploads need a larger JSON body (base64 image, at most 1.5 MB decoded).
app.use('/api/uploads', uploadLimiter, express.json({ limit: '2200kb' }), require('./routes/uploads'));

app.use(express.json({ limit: '100kb' }));

app.use('/api/auth', authLimiter, require('./routes/auth'));
app.use('/api/profile', require('./routes/profiles'));
app.use('/api/markets', require('./routes/markets'));
app.use('/api/prices', require('./routes/prices'));
app.use('/api/listings', require('./routes/listings'));
app.use('/api/enquiries', require('./routes/enquiries'));
app.use('/api/announcements', require('./routes/announcements'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/manager-requests', require('./routes/managerRequests'));
app.use('/api/contact', contactLimiter, require('./routes/contact'));
app.use('/api/admin', require('./routes/admin'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
