const router = require('express').Router();
const { wrap, run, fail, pageMeta } = require('../lib');
const {
  pick, pagination, intParam, uuidParam, enumParam, searchTerm,
  ROLES, CROP_CATEGORIES, UNITS, LISTING_STATUSES
} = require('../validators');
const { auth } = require('../middleware/auth');
const { role } = require('../middleware/roles');

router.use(auth, role('admin'));

const USER_COLS = 'id, email, full_name, phone, district, municipality, role, preferred_language, is_active, created_at';
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

async function countOf(db, table, apply) {
  let query = db.from(table).select('id', { count: 'exact', head: true });
  if (apply) query = apply(query);
  const { error, count } = await query;
  if (error) run({ data: null, error });
  return count ?? 0;
}

async function decorateRequests(db, rows) {
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))];
  const marketIds = [...new Set(rows.map((r) => r.market_id).filter(Boolean))];
  const [profiles, markets] = await Promise.all([
    userIds.length ? db.from('profiles').select('id, full_name, email, phone, role').in('id', userIds) : { data: [], error: null },
    marketIds.length ? db.from('markets').select('id, name, district').in('id', marketIds) : { data: [], error: null }
  ]);
  const people = new Map(run(profiles).map((p) => [p.id, p]));
  const places = new Map(run(markets).map((m) => [m.id, m]));
  return rows.map((r) => ({
    ...r,
    applicant: people.get(r.user_id) || null,
    market: r.market_id ? places.get(r.market_id) || null : null
  }));
}

async function decorateActors(db, rows) {
  const ids = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))];
  if (!ids.length) return rows.map((r) => ({ ...r, actor: null }));
  const people = new Map(run(await db.from('profiles').select('id, full_name, email, role').in('id', ids)).map((p) => [p.id, p]));
  return rows.map((r) => ({ ...r, actor: r.actor_id ? people.get(r.actor_id) || null : null }));
}

// GET /api/admin/stats — numbers for the admin overview.
router.get('/stats', wrap(async (req, res) => {
  const db = req.db;
  const [users, farmers, buyers, managers, admins, listingsActive, listingsTotal, markets,
    pricesTotal, pricesUnverified, reportsOpen, requestsPending, enquiriesTotal] = await Promise.all([
    countOf(db, 'profiles'),
    countOf(db, 'profiles', (q) => q.eq('role', 'farmer')),
    countOf(db, 'profiles', (q) => q.eq('role', 'buyer')),
    countOf(db, 'profiles', (q) => q.eq('role', 'market_manager')),
    countOf(db, 'profiles', (q) => q.eq('role', 'admin')),
    countOf(db, 'product_listings', (q) => q.eq('status', 'active')),
    countOf(db, 'product_listings'),
    countOf(db, 'markets'),
    countOf(db, 'market_prices'),
    countOf(db, 'market_prices', (q) => q.eq('verification_status', 'unverified')),
    countOf(db, 'reports', (q) => q.eq('status', 'open')),
    countOf(db, 'manager_requests', (q) => q.eq('status', 'pending')),
    countOf(db, 'enquiries')
  ]);
  res.json({
    data: {
      users, farmers, buyers, managers, admins,
      listings_active: listingsActive, listings_total: listingsTotal, markets,
      prices_total: pricesTotal, prices_unverified: pricesUnverified,
      reports_open: reportsOpen, requests_pending: requestsPending, enquiries_total: enquiriesTotal
    }
  });
}));

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

router.get('/users', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db.from('profiles').select(USER_COLS, { count: 'exact' }).order('created_at', { ascending: false });

  const roleFilter = enumParam(req.query.role, 'role', ROLES);
  if (roleFilter) query = query.eq('role', roleFilter);
  if (req.query.status === 'active') query = query.eq('is_active', true);
  else if (req.query.status === 'suspended') query = query.eq('is_active', false);

  const term = searchTerm(req.query.q);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// PATCH /api/admin/users/:id/status — suspend or reactivate an account.
router.patch('/users/:id/status', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const { is_active: active } = pick(req.body, { is_active: { type: 'boolean', required: true } });
  run(await req.db.rpc('admin_set_user_active', { p_user: id, p_active: active }));
  res.json({ data: run(await req.db.from('profiles').select(USER_COLS).eq('id', id).single()) });
}));

// PATCH /api/admin/users/:id/role — change a role; optionally assign a market for managers.
router.patch('/users/:id/role', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const b = pick(req.body, {
    role: { type: 'string', required: true, enum: ROLES },
    market_id: { type: 'uuid' }
  });
  run(await req.db.rpc('admin_set_user_role', { p_user: id, p_role: b.role, p_market: b.market_id || null }));
  res.json({ data: run(await req.db.from('profiles').select(USER_COLS).eq('id', id).single()) });
}));

// ---------------------------------------------------------------------------
// Market manager applications
// ---------------------------------------------------------------------------

router.get('/manager-requests', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db.from('manager_requests').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  const status = enumParam(req.query.status, 'status', ['pending', 'approved', 'rejected']);
  if (status) query = query.eq('status', status);

  const result = await query.range(from, to);
  const rows = run(result);
  res.json({ data: await decorateRequests(req.db, rows), meta: pageMeta(page, pageSize, result.count) });
}));

// PATCH /api/admin/manager-requests/:id — approve (with a market) or reject.
router.patch('/manager-requests/:id', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const b = pick(req.body, {
    action: { type: 'string', required: true, enum: ['approve', 'reject'] },
    market_id: { type: 'uuid' }
  });
  run(await req.db.rpc('admin_decide_manager_request', {
    p_request: id, p_approve: b.action === 'approve', p_market: b.market_id || null
  }));
  const row = run(await req.db.from('manager_requests').select('*').eq('id', id).single());
  res.json({ data: (await decorateRequests(req.db, [row]))[0] });
}));

// ---------------------------------------------------------------------------
// Listings moderation
// ---------------------------------------------------------------------------

router.get('/listings', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db
    .from('product_listings')
    .select('*, crops(name_en, name_ne)', { count: 'exact' })
    .order('created_at', { ascending: false });

  const status = enumParam(req.query.status, 'status', LISTING_STATUSES);
  if (status) query = query.eq('status', status);
  const cropId = intParam(req.query.crop_id, 'crop_id');
  if (cropId) query = query.eq('crop_id', cropId);

  const term = searchTerm(req.query.q);
  if (term) query = query.or(`title.ilike.%${term}%,seller_name.ilike.%${term}%`);

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// PATCH /api/admin/listings/:id/status — restore or remove a listing.
router.patch('/listings/:id/status', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const { status } = pick(req.body, { status: { type: 'string', required: true, enum: ['active', 'removed'] } });
  const fields = { status };
  if (status === 'active') fields.expires_at = new Date(Date.now() + THIRTY_DAYS).toISOString();
  res.json({ data: run(await req.db.from('product_listings').update(fields).eq('id', id).select().single()) });
}));

// ---------------------------------------------------------------------------
// Market prices
// ---------------------------------------------------------------------------

router.get('/prices', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db
    .from('market_prices')
    .select('*, markets!inner(name, district), crops!inner(name_en, name_ne)', { count: 'exact' })
    .order('created_at', { ascending: false });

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

// POST /api/admin/prices — administrators can enter clearly labelled official or demo prices.
router.post('/prices', wrap(async (req, res) => {
  const b = pick(req.body, {
    market_id: { type: 'uuid', required: true },
    crop_id: { type: 'integer', required: true, min: 1 },
    min_price: { type: 'number', required: true, min: 0, max: 10000000 },
    max_price: { type: 'number', required: true, min: 0, max: 10000000 },
    average_price: { type: 'number', required: true, min: 0, max: 10000000 },
    unit: { type: 'string', required: true, enum: UNITS },
    source_type: { type: 'string', required: true, enum: ['official', 'demo'] },
    source_name: { type: 'string', required: true, min: 2, max: 160 },
    recorded_at: { type: 'date', notFuture: true },
    verification_status: { type: 'string', enum: ['verified', 'unverified'] }
  });
  if (b.min_price > b.max_price) throw fail(400, 'VALIDATION', 'Minimum price cannot be more than the maximum price.');
  if (b.average_price < b.min_price || b.average_price > b.max_price) {
    throw fail(400, 'VALIDATION', 'Average price must be between the minimum and maximum price.');
  }
  const row = {
    ...b,
    verification_status: b.verification_status || 'verified',
    submitted_by: req.profile.id
  };
  res.status(201).json({ data: run(await req.db.from('market_prices').insert(row).select().single()) });
}));

// PATCH /api/admin/prices/:id — verify, reject or reopen a price record.
router.patch('/prices/:id', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const { verification_status: status } = pick(req.body, {
    verification_status: { type: 'string', required: true, enum: ['verified', 'unverified', 'rejected'] }
  });
  res.json({ data: run(await req.db.from('market_prices').update({ verification_status: status }).eq('id', id).select().single()) });
}));

// DELETE /api/admin/prices/:id
router.delete('/prices/:id', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  run(await req.db.from('market_prices').delete().eq('id', id).select('id').single());
  res.json({ data: { id } });
}));

// ---------------------------------------------------------------------------
// Reports and complaints
// ---------------------------------------------------------------------------

router.get('/reports', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db
    .from('reports')
    .select('*, product_listings(title, seller_name, status)', { count: 'exact' })
    .order('created_at', { ascending: false });

  const status = enumParam(req.query.status, 'status', ['open', 'resolved', 'dismissed']);
  if (status) query = query.eq('status', status);

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// PATCH /api/admin/reports/:id
router.patch('/reports/:id', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const { status } = pick(req.body, { status: { type: 'string', required: true, enum: ['open', 'resolved', 'dismissed'] } });
  res.json({ data: run(await req.db.from('reports').update({ status }).eq('id', id).select().single()) });
}));

// ---------------------------------------------------------------------------
// Contact messages
// ---------------------------------------------------------------------------

router.get('/messages', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 20 });
  let query = req.db.from('contact_messages').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  const status = enumParam(req.query.status, 'status', ['new', 'read']);
  if (status) query = query.eq('status', status);

  const result = await query.range(from, to);
  res.json({ data: run(result), meta: pageMeta(page, pageSize, result.count) });
}));

// PATCH /api/admin/messages/:id — mark a message as read or new.
router.patch('/messages/:id', wrap(async (req, res) => {
  const id = uuidParam(req.params.id, 'id');
  const { status } = pick(req.body, { status: { type: 'string', required: true, enum: ['new', 'read'] } });
  res.json({ data: run(await req.db.from('contact_messages').update({ status }).eq('id', id).select().single()) });
}));

// ---------------------------------------------------------------------------
// Crops
// ---------------------------------------------------------------------------

router.get('/crops', wrap(async (req, res) => {
  res.json({ data: run(await req.db.from('crops').select('*').order('name_en')) });
}));

const cropRules = {
  name_en: { type: 'string', required: true, min: 2, max: 80 },
  name_ne: { type: 'string', required: true, min: 1, max: 80 },
  category: { type: 'string', enum: CROP_CATEGORIES },
  image_url: { type: 'string', max: 500, pattern: /^https?:\/\/.+/ },
  is_active: { type: 'boolean' }
};

router.post('/crops', wrap(async (req, res) => {
  const fields = pick(req.body, cropRules);
  const row = { ...fields, category: fields.category || 'vegetable', is_active: fields.is_active ?? true };
  res.status(201).json({ data: run(await req.db.from('crops').insert(row).select().single()) });
}));

router.put('/crops/:id', wrap(async (req, res) => {
  const id = intParam(req.params.id, 'id');
  const fields = pick(req.body, cropRules, { partial: true });
  if (!Object.keys(fields).length) throw fail(400, 'NOTHING_TO_UPDATE', 'There is nothing to update.');
  res.json({ data: run(await req.db.from('crops').update(fields).eq('id', id).select().single()) });
}));

// ---------------------------------------------------------------------------
// Activity (audit log)
// ---------------------------------------------------------------------------

router.get('/activity', wrap(async (req, res) => {
  const { page, pageSize, from, to } = pagination(req.query, { defaultSize: 30 });
  let query = req.db.from('audit_logs').select('*', { count: 'exact' }).order('created_at', { ascending: false });
  const entityType = enumParam(req.query.entity_type, 'entity_type',
    ['profiles', 'markets', 'crops', 'market_prices', 'product_listings', 'enquiries', 'announcements', 'reports',
      'manager_requests', 'contact_messages']);
  if (entityType) query = query.eq('entity_type', entityType);

  const result = await query.range(from, to);
  res.json({ data: await decorateActors(req.db, run(result)), meta: pageMeta(page, pageSize, result.count) });
}));

module.exports = router;
