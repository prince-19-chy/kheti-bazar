const router = require('express').Router();
const { wrap, run, fail } = require('../lib');
const { pick } = require('../validators');
const { auth } = require('../middleware/auth');

router.use(auth);

// GET /api/manager-requests/mine — the caller's own applications.
router.get('/mine', wrap(async (req, res) => {
  const data = run(await req.db
    .from('manager_requests')
    .select('*')
    .eq('user_id', req.profile.id)
    .order('created_at', { ascending: false })
    .limit(10));
  res.json({ data });
}));

// POST /api/manager-requests — a farmer or buyer asks to become a market manager.
// The role changes only when an administrator approves the request.
router.post('/', wrap(async (req, res) => {
  if (!['farmer', 'buyer'].includes(req.profile.role)) {
    throw fail(400, 'VALIDATION', 'Only farmer or buyer accounts can apply to manage a market.');
  }
  const fields = pick(req.body, {
    market_id: { type: 'uuid' },
    note: { type: 'string', max: 500 }
  });
  const row = { ...fields, user_id: req.profile.id, status: 'pending' };
  res.status(201).json({ data: run(await req.db.from('manager_requests').insert(row).select().single()) });
}));

module.exports = router;
