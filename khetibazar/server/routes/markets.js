const router = require('express').Router();
const { anonClient } = require('../config/supabase');
const { wrap, run, fail } = require('../lib');
const { pick, uuidParam } = require('../validators');
const { auth, optionalAuth } = require('../middleware/auth');
const { role } = require('../middleware/roles');

const marketRules = {
  name: { type: 'string', required: true, min: 2, max: 120 },
  district: { type: 'string', required: true, min: 2, max: 80 },
  municipality: { type: 'string', required: true, min: 2, max: 80 },
  address: { type: 'string', max: 200 },
  latitude: { type: 'number', min: -90, max: 90 },
  longitude: { type: 'number', min: -180, max: 180 }
};
const adminRules = {
  ...marketRules,
  is_verified: { type: 'boolean' },
  is_active: { type: 'boolean' }
};

// GET /api/markets — active markets for everyone. Admins can pass ?all=1.
router.get('/', optionalAuth, wrap(async (req, res) => {
  const district = typeof req.query.district === 'string' ? req.query.district.trim().slice(0, 80) : '';
  const showAll = req.query.all === '1' && req.profile?.role === 'admin';
  const db = showAll ? req.db : anonClient();

  let query = db.from('markets').select('*').order('name');
  if (!showAll) query = query.eq('is_active', true);
  if (district) query = query.eq('district', district);

  res.json({ data: run(await query) });
}));

// GET /api/markets/mine — markets assigned to the signed-in manager (all active markets for an admin).
router.get('/mine', auth, role('market_manager', 'admin'), wrap(async (req, res) => {
  let query = req.db.from('markets').select('*').order('name');
  if (req.profile.role === 'market_manager') query = query.eq('manager_id', req.profile.id);
  else query = query.eq('is_active', true);
  res.json({ data: run(await query) });
}));

// GET /api/markets/:id
router.get('/:id', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  res.json({ data: run(await anonClient().from('markets').select('*').eq('id', id).single()) });
}));

// POST /api/markets — administrator only.
router.post('/', auth, role('admin'), wrap(async (req, res) => {
  const fields = pick(req.body, adminRules);
  const row = { ...fields, is_verified: fields.is_verified ?? true, is_active: fields.is_active ?? true };
  res.status(201).json({ data: run(await req.db.from('markets').insert(row).select().single()) });
}));

// PUT /api/markets/:id — admins edit any market; managers edit contact details of their own market.
router.put('/:id', auth, role('admin', 'market_manager'), wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const fields = pick(req.body, req.profile.role === 'admin' ? adminRules : marketRules, { partial: true });
  if (!Object.keys(fields).length) throw fail(400, 'NOTHING_TO_UPDATE', 'There is nothing to update.');
  const data = run(await req.db.from('markets').update(fields).eq('id', id).select().single());
  res.json({ data });
}));

module.exports = router;
