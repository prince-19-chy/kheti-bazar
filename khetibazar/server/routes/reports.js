const router = require('express').Router();
const { wrap, run } = require('../lib');
const { pick, pagination, REPORT_REASONS } = require('../validators');
const { auth } = require('../middleware/auth');

router.use(auth);

// POST /api/reports — any signed-in user reports a listing.
router.post('/', wrap(async (req, res) => {
  const fields = pick(req.body, {
    listing_id: { type: 'uuid', required: true },
    reason: { type: 'string', required: true, enum: REPORT_REASONS },
    description: { type: 'string', max: 1000 }
  });
  const row = { ...fields, reporter_id: req.profile.id, status: 'open' };
  res.status(201).json({ data: run(await req.db.from('reports').insert(row).select().single()) });
}));

// GET /api/reports/mine — the caller's own reports.
router.get('/mine', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  const result = await req.db
    .from('reports')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);
  res.json({ data: run(result), meta: { page, pageSize, total: result.count ?? 0 } });
}));

module.exports = router;
