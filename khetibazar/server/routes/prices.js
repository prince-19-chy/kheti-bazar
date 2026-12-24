const router = require('express').Router();
const { client, auth, role, run, pick, page, wrap } = require('../lib');

const base = (q) => {
  let query = client().from('market_prices').select('*, markets!inner(name, district), crops(name_en, name_ne)')
    .neq('verification_status', 'rejected').order('recorded_at', { ascending: false });
  if (q.crop_id) query = query.eq('crop_id', q.crop_id);
  if (q.district) query = query.eq('markets.district', q.district);
  if (q.markets) query = query.in('market_id', String(q.markets).split(','));
  return query;
};
const history = wrap(async (req, res) => res.json({ data: run(await base(req.query).range(...page(req.query))) }));
router.get('/', history);
router.get('/history', history);
router.get('/compare', wrap(async (req, res) => {
  const latest = new Map(); // newest row per market, crop and unit (within the last 500 records)
  for (const p of run(await base(req.query).limit(500))) {
    const key = `${p.market_id}:${p.crop_id}:${p.unit}`;
    if (!latest.has(key)) latest.set(key, p);
  }
  res.json({ data: [...latest.values()] });
}));

const rules = { market_id: ['str', true], crop_id: ['num', true], min_price: ['num', true], max_price: ['num', true],
  average_price: ['num', true], unit: ['str', true], source_name: ['str', true], recorded_at: ['str'] };
const stamp = (req) => ({ source_type: 'manager', verification_status: 'unverified', submitted_by: req.profile.id });

router.post('/', auth, role('market_manager'), wrap(async (req, res) =>
  res.status(201).json({ data: run(await req.db.from('market_prices').insert({ ...pick(req.body, rules), ...stamp(req) }).select().single()) })));
router.put('/:id', auth, role('market_manager'), wrap(async (req, res) =>
  res.json({ data: run(await req.db.from('market_prices').update({ ...pick(req.body, rules, true), ...stamp(req) }).eq('id', req.params.id).select().single()) })));
module.exports = router;
