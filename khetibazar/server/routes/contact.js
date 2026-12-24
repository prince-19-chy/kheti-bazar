const router = require('express').Router();
const { anonClient } = require('../config/supabase');
const { wrap, run } = require('../lib');
const { pick } = require('../validators');
const { optionalAuth } = require('../middleware/auth');

// POST /api/contact — anyone can send a message to the KhetiBazar administrators.
// Messages are stored in contact_messages; only administrators can read them.
router.post('/', optionalAuth, wrap(async (req, res) => {
  const fields = pick(req.body, {
    name: { type: 'string', required: true, min: 2, max: 120 },
    email: { type: 'email', required: true },
    phone: { type: 'phone' },
    subject: { type: 'string', required: true, min: 2, max: 120 },
    message: { type: 'string', required: true, min: 5, max: 2000 }
  });
  const row = { ...fields };
  if (req.profile?.id) row.user_id = req.profile.id;
  run(await anonClient().from('contact_messages').insert(row));
  res.status(201).json({ data: { ok: true } });
}));

module.exports = router;
