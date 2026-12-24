const router = require('express').Router();
const { wrap, run, fail } = require('../lib');
const { pick, LANGUAGES } = require('../validators');
const { auth } = require('../middleware/auth');

router.use(auth);

// GET /api/profile
router.get('/', (req, res) => res.json({ data: req.profile }));

// PUT /api/profile — users can change only their own basic details.
// Role, active status and email are not editable here.
router.put('/', wrap(async (req, res) => {
  const fields = pick(req.body, {
    full_name: { type: 'string', required: true, min: 2, max: 120 },
    phone: { type: 'phone' },
    district: { type: 'string', min: 2, max: 80 },
    municipality: { type: 'string', min: 2, max: 80 },
    preferred_language: { type: 'string', enum: LANGUAGES }
  }, { partial: true });

  if (!Object.keys(fields).length) {
    throw fail(400, 'NOTHING_TO_UPDATE', 'There is nothing to update.');
  }
  const data = run(await req.db.from('profiles').update(fields).eq('id', req.profile.id).select().single());
  res.json({ data });
}));

module.exports = router;
