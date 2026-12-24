const router = require('express').Router();
const { client, auth, role, run, pick, page, wrap, fail } = require('../lib');

const rules = {
  crop_id: ['num', true], title: ['str', true], quantity: ['num', true], unit: ['str', true],
  district: ['str', true], municipality: ['str', true], contact_phone: ['str', true],
  expected_price: ['num'], price_unit: ['str'], description: ['str'], location_details: ['str'], harvest_date: ['str']
};
const cols = '*, crops(name_en, name_ne)';

router.get('/', wrap(async (req, res) => {
  const q = req.query;
  let query = client().from('product_listings').select(cols, { count: 'exact' })
    .eq('status', 'active').gt('expires_at', new Date().toISOString());
  if (q.crop_id) query = query.eq('crop_id', q.crop_id);
  if (q.district) query = query.eq('district', q.district);
  if (q.municipality) query = query.eq('municipality', q.municipality);
  if (q.min_quantity) query = query.gte('quantity', q.min_quantity);
  if (q.max_price) query = query.lte('expected_price', q.max_price);
  // Price and quantity filters compare numbers only, so pass unit too.
  if (q.unit) query = query.eq('unit', q.unit);
  query = q.sort === 'price' ? query.order('expected_price', { nullsFirst: false }) : query.order('created_at', { ascending: false });
  const result = await query.range(...page(q));
  res.json({ data: run(result), total: result.count });
}));

router.get('/:id', wrap(async (req, res) =>
  res.json({ data: run(await client().from('product_listings').select(cols).eq('id', req.params.id).single()) })));

router.post('/', auth, role('farmer'), wrap(async (req, res) => {
  const row = { ...pick(req.body, rules), farmer_id: req.profile.id };
  res.status(201).json({ data: run(await req.db.from('product_listings').insert(row).select().single()) });
}));

const update = async (req, res, fields) => {
  if (!Object.keys(fields).length) throw fail(400, 'Nothing to update');
  res.json({ data: run(await req.db.from('product_listings').update(fields)
    .eq('id', req.params.id).eq('farmer_id', req.profile.id).select().single()) });
};
router.put('/:id', auth, role('farmer'), wrap((req, res) => update(req, res, pick(req.body, rules, true))));
router.patch('/:id/status', auth, role('farmer'), wrap((req, res) => {
  if (!['active', 'sold', 'expired'].includes(req.body?.status)) throw fail(400, 'Invalid status');
  return update(req, res, { status: req.body.status });
}));
router.delete('/:id', auth, role('farmer'), wrap((req, res) => update(req, res, { status: 'removed' })));
module.exports = router;
