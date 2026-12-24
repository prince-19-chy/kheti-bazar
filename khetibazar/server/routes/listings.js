const router = require('express').Router();
const { anonClient } = require('../config/supabase');
const { wrap, run, fail, pageMeta } = require('../lib');
const {
  pick, pagination, intParam, numberParam, enumParam, searchTerm, UNITS, LISTING_STATUSES
} = require('../validators');
const { auth } = require('../middleware/auth');
const { role } = require('../middleware/roles');

const SELECT = '*, crops(name_en, name_ne)';
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

const listingRules = {
  crop_id: { type: 'integer', required: true, min: 1 },
  title: { type: 'string', required: true, min: 2, max: 120 },
  description: { type: 'string', max: 1000 },
  quantity: { type: 'number', required: true, min: 0.01, max: 100000000 },
  unit: { type: 'string', required: true, enum: UNITS },
  expected_price: { type: 'number', min: 0, max: 100000000 },
  price_unit: { type: 'string', enum: UNITS },
  district: { type: 'string', required: true, min: 2, max: 80 },
  municipality: { type: 'string', required: true, min: 2, max: 80 },
  location_details: { type: 'string', max: 200 },
  harvest_date: { type: 'date' },
  contact_phone: { type: 'phone', required: true },
  image_path: { type: 'string', max: 200, pattern: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]+$/i }
};

function checkImagePath(fields, profile) {
  if (fields.image_path && !fields.image_path.toLowerCase().startsWith(`${profile.id.toLowerCase()}/`)) {
    throw fail(400, 'VALIDATION', 'The image must be uploaded by you.', { field: 'image_path' });
  }
}

// GET /api/listings — public marketplace. Active, unexpired listings only (enforced by RLS too).
router.get('/', wrap(async (req, res) => {
  const q = req.query;
  const { page, pageSize, from, to } = pagination(q, { defaultSize: 12 });

  let query = anonClient()
    .from('product_listings')
    .select(SELECT, { count: 'exact' })
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString());

  const cropId = intParam(q.crop_id, 'crop_id');
  if (cropId) query = query.eq('crop_id', cropId);

  const district = typeof q.district === 'string' ? q.district.trim().slice(0, 80) : '';
  if (district) query = query.eq('district', district);

  const municipality = typeof q.municipality === 'string' ? q.municipality.trim().slice(0, 80) : '';
  if (municipality) query = query.eq('municipality', municipality);

  const unit = enumParam(q.unit, 'unit', UNITS);
  if (unit) query = query.eq('unit', unit);

  const minQuantity = numberParam(q.min_quantity, 'min_quantity');
  if (minQuantity !== undefined) query = query.gte('quantity', minQuantity);
  const maxQuantity = numberParam(q.max_quantity, 'max_quantity');
  if (maxQuantity !== undefined) query = query.lte('quantity', maxQuantity);

  const minPrice = numberParam(q.min_price, 'min_price');
  if (minPrice !== undefined) query = query.gte('expected_price', minPrice);
  const maxPrice = numberParam(q.max_price, 'max_price');
  if (maxPrice !== undefined) query = query.lte('expected_price', maxPrice);

  const term = searchTerm(q.q);
  if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%,seller_name.ilike.%${term}%`);

  const sort = enumParam(q.sort, 'sort', ['newest', 'price_asc', 'price_desc']) || 'newest';
  if (sort === 'price_asc') query = query.order('expected_price', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
  else if (sort === 'price_desc') query = query.order('expected_price', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// GET /api/listings/mine — all listings of the signed-in farmer, with any status.
router.get('/mine', auth, role('farmer', 'admin'), wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db
    .from('product_listings')
    .select(SELECT, { count: 'exact' })
    .order('created_at', { ascending: false });

  if (req.profile.role === 'farmer') query = query.eq('farmer_id', req.profile.id);
  const status = enumParam(req.query.status, 'status', LISTING_STATUSES);
  if (status) query = query.eq('status', status);

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// GET /api/listings/:id — public sees active listings; owners see their own.
router.get('/:id', wrap(async (req, res) => {
  const data = run(await anonClient().from('product_listings').select(SELECT).eq('id', req.params.id).single());
  res.json({ data });
}));

// POST /api/listings — a farmer publishes a crop.
router.post('/', auth, role('farmer'), wrap(async (req, res) => {
  const fields = pick(req.body, listingRules);
  checkImagePath(fields, req.profile);
  const row = { ...fields, farmer_id: req.profile.id };
  if (row.expected_price !== undefined && !row.price_unit) row.price_unit = row.unit;
  res.status(201).json({ data: run(await req.db.from('product_listings').insert(row).select().single()) });
}));

// PUT /api/listings/:id — a farmer edits their own listing. Editing renews the 30-day expiry.
router.put('/:id', auth, role('farmer'), wrap(async (req, res) => {
  const fields = pick(req.body, listingRules, { partial: true });
  if (!Object.keys(fields).length) throw fail(400, 'NOTHING_TO_UPDATE', 'There is nothing to update.');
  checkImagePath(fields, req.profile);
  fields.expires_at = new Date(Date.now() + THIRTY_DAYS).toISOString();

  const data = run(await req.db
    .from('product_listings')
    .update(fields)
    .eq('id', req.params.id)
    .eq('farmer_id', req.profile.id)
    .select()
    .single());
  res.json({ data });
}));

// PATCH /api/listings/:id/status — active, sold or expired (removed is done with DELETE).
router.patch('/:id/status', auth, role('farmer'), wrap(async (req, res) => {
  const { status } = pick(req.body, { status: { type: 'string', required: true, enum: ['active', 'sold', 'expired'] } });
  const fields = { status };
  if (status === 'active') fields.expires_at = new Date(Date.now() + THIRTY_DAYS).toISOString();

  const data = run(await req.db
    .from('product_listings')
    .update(fields)
    .eq('id', req.params.id)
    .eq('farmer_id', req.profile.id)
    .select()
    .single());
  res.json({ data });
}));

// DELETE /api/listings/:id — soft delete. The row stays for existing enquiries.
router.delete('/:id', auth, role('farmer'), wrap(async (req, res) => {
  const data = run(await req.db
    .from('product_listings')
    .update({ status: 'removed' })
    .eq('id', req.params.id)
    .eq('farmer_id', req.profile.id)
    .select()
    .single());
  res.json({ data });
}));

module.exports = router;
