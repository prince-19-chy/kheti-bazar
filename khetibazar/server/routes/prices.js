const router = require('express').Router();
const { anonClient } = require('../config/supabase');
const { wrap, run, fail, pageMeta } = require('../lib');
const {
  pick, pagination, intParam, numberParam, uuidParam, uuidListParam, dateParam, enumParam, UNITS
} = require('../validators');
const { auth } = require('../middleware/auth');
const { role } = require('../middleware/roles');

const SELECT = '*, markets!inner(name, district, municipality), crops!inner(name_en, name_ne)';
const ORDER = [['recorded_at', { ascending: false }], ['created_at', { ascending: false }]];

// Public price query. Rejected entries are never shown.
function publicQuery(q) {
  let query = anonClient()
    .from('market_prices')
    .select(SELECT, { count: 'exact' })
    .neq('verification_status', 'rejected');

  const cropId = intParam(q.crop_id, 'crop_id');
  if (cropId) query = query.eq('crop_id', cropId);

  const district = typeof q.district === 'string' ? q.district.trim().slice(0, 80) : '';
  if (district) query = query.eq('markets.district', district);

  const markets = uuidListParam(q.markets, 'markets');
  if (markets) query = query.in('market_id', markets);

  const sourceType = enumParam(q.source_type, 'source_type', ['official', 'manager', 'demo']);
  if (sourceType) query = query.eq('source_type', sourceType);

  const from = dateParam(q.from, 'from');
  if (from) query = query.gte('recorded_at', from);
  const to = dateParam(q.to, 'to');
  if (to) query = query.lte('recorded_at', to);

  return query;
}

const applyOrder = (query) => ORDER.reduce((qq, [col, opts]) => qq.order(col, opts), query);

// GET /api/prices — public list of latest recorded prices, newest first, paginated.
router.get('/', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  const result = await applyOrder(publicQuery(req.query)).range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// GET /api/prices/compare — newest price per market, crop and unit, plus a summary.
router.get('/compare', wrap(async (req, res) => {
  const rows = run(await applyOrder(publicQuery(req.query)).limit(1000));
  const latest = new Map();
  for (const row of rows) {
    const key = `${row.market_id}:${row.crop_id}:${row.unit}`;
    if (!latest.has(key)) latest.set(key, row);
  }
  const data = [...latest.values()].sort((a, b) => a.markets.name.localeCompare(b.markets.name));
  const values = data.map((r) => Number(r.average_price));
  const summary = values.length
    ? {
        count: values.length,
        min: Math.min(...values),
        max: Math.max(...values),
        average: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100
      }
    : { count: 0, min: null, max: null, average: null };
  res.json({ data, summary });
}));

// GET /api/prices/history — submission history for a market manager (own rows) or admin (all rows).
router.get('/history', auth, role('market_manager', 'admin'), wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db
    .from('market_prices')
    .select(SELECT, { count: 'exact' })
    .order('created_at', { ascending: false });

  if (req.profile.role === 'market_manager') query = query.eq('submitted_by', req.profile.id);
  const status = enumParam(req.query.verification_status, 'verification_status', ['unverified', 'verified', 'rejected']);
  if (status) query = query.eq('verification_status', status);
  const sourceType = enumParam(req.query.source_type, 'source_type', ['official', 'manager', 'demo']);
  if (sourceType) query = query.eq('source_type', sourceType);
  const cropId = intParam(req.query.crop_id, 'crop_id');
  if (cropId) query = query.eq('crop_id', cropId);
  const marketId = uuidParam(req.query.market_id, 'market_id');
  if (marketId) query = query.eq('market_id', marketId);

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

const priceRules = {
  market_id: { type: 'uuid', required: true },
  crop_id: { type: 'integer', required: true, min: 1 },
  min_price: { type: 'number', required: true, min: 0, max: 10000000 },
  max_price: { type: 'number', required: true, min: 0, max: 10000000 },
  average_price: { type: 'number', required: true, min: 0, max: 10000000 },
  unit: { type: 'string', required: true, enum: UNITS },
  recorded_at: { type: 'date', notFuture: true }
};

function checkOrder(min, max, avg) {
  if (min > max) throw fail(400, 'VALIDATION', 'Minimum price cannot be more than the maximum price.');
  if (avg < min || avg > max) throw fail(400, 'VALIDATION', 'Average price must be between the minimum and maximum price.');
}

// POST /api/prices — market managers add a price for their own verified market.
// Source type, verification status and submitter are set by the server.
router.post('/', auth, role('market_manager'), wrap(async (req, res) => {
  const b = pick(req.body, priceRules);
  checkOrder(b.min_price, b.max_price, b.average_price);

  const market = run(await req.db.from('markets').select('id, name, manager_id, is_verified, is_active').eq('id', b.market_id).single());
  if (market.manager_id !== req.profile.id || !market.is_verified || !market.is_active) {
    throw fail(403, 'FORBIDDEN', 'You can add prices only for the market assigned to you.');
  }

  const row = {
    market_id: b.market_id,
    crop_id: b.crop_id,
    min_price: b.min_price,
    max_price: b.max_price,
    average_price: b.average_price,
    unit: b.unit,
    ...(b.recorded_at ? { recorded_at: b.recorded_at } : {}),
    source_type: 'manager',
    source_name: market.name,
    verification_status: 'unverified',
    submitted_by: req.profile.id
  };
  res.status(201).json({ data: run(await req.db.from('market_prices').insert(row).select().single()) });
}));

// PUT /api/prices/:id — a manager can edit only their own unverified entry.
router.put('/:id', auth, role('market_manager'), wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const fields = pick(req.body, {
    min_price: { type: 'number', min: 0, max: 10000000 },
    max_price: { type: 'number', min: 0, max: 10000000 },
    average_price: { type: 'number', min: 0, max: 10000000 },
    unit: { type: 'string', enum: UNITS },
    recorded_at: { type: 'date', notFuture: true }
  }, { partial: true });
  if (!Object.keys(fields).length) throw fail(400, 'NOTHING_TO_UPDATE', 'There is nothing to update.');

  const existing = run(await req.db.from('market_prices').select('*').eq('id', id).single());
  if (existing.verification_status !== 'unverified' || existing.source_type !== 'manager') {
    throw fail(403, 'FORBIDDEN', 'A verified or rejected price cannot be edited. Add a new price instead.');
  }
  if (existing.submitted_by !== req.profile.id) {
    throw fail(403, 'FORBIDDEN', 'You can edit only the prices you submitted.');
  }

  const next = {
    min_price: fields.min_price ?? Number(existing.min_price),
    max_price: fields.max_price ?? Number(existing.max_price),
    average_price: fields.average_price ?? Number(existing.average_price)
  };
  checkOrder(next.min_price, next.max_price, next.average_price);

  const updated = run(await req.db.from('market_prices').update(fields).eq('id', id).select().single());
  res.json({ data: updated });
}));

module.exports = router;
