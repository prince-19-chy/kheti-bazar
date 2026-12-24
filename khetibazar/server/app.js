const express = require('express');
const rateLimit = require('express-rate-limit');
const { client, auth, run, pick, wrap, fail } = require('./lib');

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '50kb' }));
// Memory store: the limit is per serverless instance. Use a shared store for strict limits.
app.use('/api', rateLimit({ windowMs: 60000, limit: 100 }));

app.get('/api/crops', wrap(async (req, res) =>
  res.json({ data: run(await client().from('crops').select('*').eq('is_active', true).order('name_en')) })));
app.get('/api/markets', wrap(async (req, res) =>
  res.json({ data: run(await client().from('markets').select('*').eq('is_active', true).order('name')) })));

app.get('/api/profile', auth, (req, res) => res.json({ data: req.profile }));
app.put('/api/profile', auth, wrap(async (req, res) => {
  const fields = pick(req.body, { full_name: ['str', true], phone: ['str'], district: ['str'], municipality: ['str'], preferred_language: ['str'] }, true);
  res.json({ data: run(await req.db.from('profiles').update(fields).eq('id', req.profile.id).select().single()) });
}));

app.use('/api/listings', require('./routes/listings'));
app.use('/api/enquiries', require('./routes/enquiries'));
app.use('/api/prices', require('./routes/prices'));

app.use((req, res, next) => next(fail(404, 'Not found')));
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Server error' : err.message });
});
module.exports = app;
