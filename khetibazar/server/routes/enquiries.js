const router = require('express').Router();
const { wrap, run, fail, pageMeta } = require('../lib');
const { pick, pagination, enumParam, ENQUIRY_STATUSES, FARMER_ENQUIRY_STATUSES } = require('../validators');
const { auth } = require('../middleware/auth');
const { role } = require('../middleware/roles');

const SELECT = '*, product_listings(title, unit, status, crops(name_en, name_ne))';

router.use(auth);

// GET /api/enquiries — buyers see their own, farmers see enquiries for their listings,
// administrators see all. Row Level Security filters the rows.
router.get('/', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db
    .from('enquiries')
    .select(SELECT, { count: 'exact' })
    .order('created_at', { ascending: false });

  const status = enumParam(req.query.status, 'status', ENQUIRY_STATUSES);
  if (status) query = query.eq('status', status);

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// GET /api/enquiries/:id
router.get('/:id', wrap(async (req, res) => {
  res.json({ data: run(await req.db.from('enquiries').select(SELECT).eq('id', req.params.id).single()) });
}));

// POST /api/enquiries — a buyer sends a purchase enquiry. The database trigger
// assigns the seller, forces "pending" and refuses unavailable listings.
router.post('/', role('buyer'), wrap(async (req, res) => {
  const fields = pick(req.body, {
    listing_id: { type: 'uuid', required: true },
    buyer_name: { type: 'string', required: true, min: 2, max: 120 },
    contact_phone: { type: 'phone', required: true },
    required_quantity: { type: 'number', required: true, min: 0.01, max: 100000000 },
    message: { type: 'string', max: 1000 }
  });

  const row = { ...fields, buyer_id: req.profile.id };
  res.status(201).json({ data: run(await req.db.from('enquiries').insert(row).select().single()) });
}));

// PATCH /api/enquiries/:id/status — seller (or admin) updates the enquiry.
router.patch('/:id/status', role('farmer', 'admin'), wrap(async (req, res) => {
  const { status } = pick(req.body, { status: { type: 'string', required: true, enum: FARMER_ENQUIRY_STATUSES } });
  const data = run(await req.db.from('enquiries').update({ status }).eq('id', req.params.id).select().single());
  res.json({ data });
}));

module.exports = router;
