const router = require('express').Router();
const { anonClient } = require('../config/supabase');
const { wrap, run, fail } = require('../lib');
const { pick, uuidParam } = require('../validators');
const { auth } = require('../middleware/auth');
const { role } = require('../middleware/roles');

// GET /api/announcements — public, active announcements.
router.get('/', wrap(async (req, res) => {
  let query = anonClient()
    .from('announcements')
    .select('*, markets!inner(name, district)')
    .eq('is_active', true)
    .order('published_at', { ascending: false })
    .limit(50);

  const marketId = uuidParam(req.query.market_id, 'market_id');
  if (marketId) query = query.eq('market_id', marketId);

  res.json({ data: run(await query) });
}));

// GET /api/announcements/mine — the manager's own announcements (including archived ones).
router.get('/mine', auth, role('market_manager', 'admin'), wrap(async (req, res) => {
  let query = req.db
    .from('announcements')
    .select('*, markets!inner(name, district)')
    .order('published_at', { ascending: false })
    .limit(100);
  if (req.profile.role === 'market_manager') query = query.eq('created_by', req.profile.id);
  res.json({ data: run(await query) });
}));

const announcementRules = {
  market_id: { type: 'uuid', required: true },
  title: { type: 'string', required: true, min: 2, max: 120 },
  description: { type: 'string', required: true, min: 2, max: 2000 }
};

// POST /api/announcements — manager of that market or administrator.
router.post('/', auth, role('market_manager', 'admin'), wrap(async (req, res) => {
  const fields = pick(req.body, announcementRules);
  const row = { ...fields, created_by: req.profile.id };
  res.status(201).json({ data: run(await req.db.from('announcements').insert(row).select().single()) });
}));

// PUT /api/announcements/:id
router.put('/:id', auth, role('market_manager', 'admin'), wrap(async (req, res) => {
  const fields = pick(req.body, {
    title: { type: 'string', min: 2, max: 120 },
    description: { type: 'string', min: 2, max: 2000 },
    is_active: { type: 'boolean' }
  }, { partial: true });
  if (!Object.keys(fields).length) throw fail(400, 'NOTHING_TO_UPDATE', 'There is nothing to update.');
  res.json({ data: run(await req.db.from('announcements').update(fields).eq('id', req.params.id).select().single()) });
}));

// DELETE /api/announcements/:id — deactivate (kept for history).
router.delete('/:id', auth, role('market_manager', 'admin'), wrap(async (req, res) => {
  res.json({ data: run(await req.db.from('announcements').update({ is_active: false }).eq('id', req.params.id).select().single()) });
}));

module.exports = router;
