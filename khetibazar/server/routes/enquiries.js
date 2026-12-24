const router = require('express').Router();
const { auth, role, run, pick, page, wrap, fail } = require('../lib');
router.use(auth);

router.get('/', wrap(async (req, res) => res.json({ data: run(await req.db.from('enquiries')
  .select('*, product_listings(title)').order('created_at', { ascending: false }).range(...page(req.query))) })));
router.get('/:id', wrap(async (req, res) => res.json({ data: run(await req.db.from('enquiries')
  .select('*, product_listings(title)').eq('id', req.params.id).single()) })));

router.post('/', role('buyer'), wrap(async (req, res) => {
  const row = pick(req.body, { listing_id: ['str', true], buyer_name: ['str', true], contact_phone: ['str', true], required_quantity: ['num', true], message: ['str'] });
  res.status(201).json({ data: run(await req.db.from('enquiries').insert({ ...row, buyer_id: req.profile.id }).select().single()) });
}));

router.patch('/:id/status', role('farmer', 'admin'), wrap(async (req, res) => {
  const status = req.body?.status;
  if (!['contacted', 'accepted', 'rejected', 'closed'].includes(status)) throw fail(400, 'Invalid status');
  res.json({ data: run(await req.db.from('enquiries').update({ status }).eq('id', req.params.id).select().single()) });
}));
module.exports = router;
