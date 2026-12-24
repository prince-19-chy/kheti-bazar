// TEST / DEMO ONLY.
// An in-memory stand-in for the Supabase client (data, auth, storage, RPC).
// It mirrors the rules in supabase/migrations/001_init.sql so the real Express
// app, middleware and validators can be exercised without live credentials.
// The real database rules are tested separately in tests/db.test.js (PGlite).
const { randomUUID } = require('node:crypto');

const UNITS = ['kg', 'quintal', 'ton', 'crate', 'piece', 'dozen'];
const ROLES = ['farmer', 'buyer', 'market_manager', 'admin'];
const PHONE = /^\+?[0-9]{7,15}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = 24 * 60 * 60 * 1000;

const PRIVATE_TABLES = new Set(['profiles', 'enquiries', 'reports', 'manager_requests', 'audit_logs', 'contact_messages']);
const INSERT_TABLES = new Set(['product_listings', 'enquiries', 'market_prices', 'announcements', 'reports',
  'manager_requests', 'markets', 'crops', 'contact_messages']);
const UPDATE_TABLES = new Set(['profiles', 'markets', 'crops', 'market_prices', 'product_listings', 'enquiries',
  'announcements', 'reports', 'contact_messages']);
const ALLOWED_UPDATE = {
  profiles: ['full_name', 'phone', 'district', 'municipality', 'preferred_language'],
  markets: ['name', 'district', 'municipality', 'address', 'latitude', 'longitude', 'is_verified', 'is_active', 'manager_id'],
  crops: ['name_en', 'name_ne', 'category', 'image_url', 'is_active'],
  market_prices: ['min_price', 'max_price', 'average_price', 'unit', 'recorded_at', 'source_type', 'source_name',
    'verification_status', 'submitted_by'],
  product_listings: ['crop_id', 'title', 'description', 'quantity', 'unit', 'expected_price', 'price_unit', 'district',
    'municipality', 'location_details', 'image_path', 'harvest_date', 'contact_phone', 'status', 'expires_at'],
  enquiries: ['status'],
  announcements: ['title', 'description', 'is_active'],
  reports: ['status'],
  contact_messages: ['status']
};

const RELATIONS = {
  market_prices: { markets: ['market_id', 'id'], crops: ['crop_id', 'id'] },
  product_listings: { crops: ['crop_id', 'id'] },
  enquiries: { product_listings: ['listing_id', 'id'] },
  announcements: { markets: ['market_id', 'id'] },
  reports: { product_listings: ['listing_id', 'id'] },
  manager_requests: { markets: ['market_id', 'id'] },
  markets: { profiles: ['manager_id', 'id'] }
};

const store = {
  profiles: [], markets: [], crops: [], market_prices: [], product_listings: [], enquiries: [],
  announcements: [], reports: [], manager_requests: [], contact_messages: [], audit_logs: [],
  users: [], storage: {}
};
let cropSeq = 0;
let auditSeq = 0;
let sessionSeq = 0;
const sessions = new Map(); // access token -> { userId, refreshToken }
const refreshTokens = new Map(); // refresh token -> { userId }

const now = () => new Date().toISOString();
const today = () => new Date(Date.now() + 345 * 60000).toISOString().slice(0, 10);
const err = (code, message, extra = {}) => ({ data: null, error: { code, message }, count: null, ...extra });

// ---------------------------------------------------------------------------
// Sessions and users
// ---------------------------------------------------------------------------

function newSession(userId) {
  const n = ++sessionSeq;
  const access = `fake-access-${userId}-${n}`;
  const refresh = `fake-refresh-${userId}-${n}`;
  sessions.set(access, { userId, refreshToken: refresh });
  refreshTokens.set(refresh, { userId });
  return { access_token: access, refresh_token: refresh, expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, token_type: 'bearer' };
}

function rlsContext(token) {
  const s = token ? sessions.get(token) : null;
  const uid = s ? s.userId : null;
  const profile = uid ? store.profiles.find((p) => p.id === uid) : null;
  return { uid, profile: profile || null, myRole: profile && profile.is_active ? profile.role : null };
}

function __createUser({ email, password = 'Demo@1234', full_name = 'Demo User', role = 'buyer', phone = null,
  district = null, municipality = null, preferred_language = 'ne', is_active = true }) {
  const user = { id: randomUUID(), email: String(email).toLowerCase(), password, user_metadata: { full_name, role } };
  store.users.push(user);
  const profile = {
    id: user.id, email: user.email, full_name, phone, district, municipality,
    role: ROLES.includes(role) ? role : 'buyer', preferred_language, is_active, created_at: now()
  };
  store.profiles.push(profile);
  return profile;
}

function __sessionFor(userId) {
  const s = newSession(userId);
  return s.access_token;
}

function __reset() {
  for (const key of Object.keys(store)) {
    if (Array.isArray(store[key])) store[key].length = 0;
  }
  store.storage = {};
  sessions.clear();
  refreshTokens.clear();
  cropSeq = 0;
  auditSeq = 0;
  sessionSeq = 0;
}

async function signUp({ email, password, options }) {
  const clean = String(email || '').toLowerCase();
  if (store.users.some((u) => u.email === clean)) {
    return { data: { user: null, session: null }, error: { status: 400, code: 'user_already_exists', message: 'User already registered' } };
  }
  const meta = options?.data || {};
  const user = { id: randomUUID(), email: clean, password, user_metadata: meta };
  store.users.push(user);
  // Mirrors the new_user() trigger: only farmer or buyer can be chosen.
  store.profiles.push({
    id: user.id,
    email: clean,
    full_name: String(meta.full_name || '').slice(0, 120),
    phone: meta.phone || null,
    district: meta.district || null,
    municipality: meta.municipality || null,
    role: meta.role === 'farmer' ? 'farmer' : 'buyer',
    preferred_language: meta.preferred_language === 'en' ? 'en' : 'ne',
    is_active: true,
    created_at: now()
  });
  const session = newSession(user.id);
  return { data: { user: { id: user.id, email: user.email }, session: { ...session, user: { id: user.id, email: user.email } } }, error: null };
}

async function signInWithPassword({ email, password }) {
  const user = store.users.find((u) => u.email === String(email).toLowerCase() && u.password === password);
  if (!user) {
    return { data: { user: null, session: null }, error: { status: 400, message: 'Invalid login credentials' } };
  }
  const session = newSession(user.id);
  return { data: { user: { id: user.id, email: user.email }, session: { ...session, user: { id: user.id, email: user.email } } }, error: null };
}

async function refreshSession({ refresh_token }) {
  const entry = refreshTokens.get(refresh_token);
  if (!entry) return { data: { user: null, session: null }, error: { status: 400, message: 'Invalid Refresh Token' } };
  const user = store.users.find((u) => u.id === entry.userId);
  refreshTokens.delete(refresh_token);
  const session = newSession(user.id);
  return { data: { user: { id: user.id, email: user.email }, session: { ...session, user: { id: user.id, email: user.email } } }, error: null };
}

async function getUser(token) {
  const s = token ? sessions.get(token) : null;
  if (!s) return { data: { user: null }, error: { status: 401, message: 'invalid JWT' } };
  const user = store.users.find((u) => u.id === s.userId);
  if (!user) return { data: { user: null }, error: { status: 401, message: 'user not found' } };
  return { data: { user: { id: user.id, email: user.email } }, error: null };
}

// ---------------------------------------------------------------------------
// Access rules (mirror of Row Level Security)
// ---------------------------------------------------------------------------

const manages = (c, marketId) => !!marketId && c.myRole === 'market_manager' &&
  store.markets.some((m) => m.id === marketId && m.manager_id === c.uid && m.is_verified && m.is_active);

function canRead(table, row, c) {
  switch (table) {
    case 'profiles': return !!c.uid && (row.id === c.uid || c.myRole === 'admin');
    case 'markets': return !!row.is_active || c.myRole === 'admin' || row.manager_id === c.uid;
    case 'crops': return true;
    case 'market_prices': return true;
    case 'product_listings':
      return (row.status === 'active' && row.expires_at > now()) || row.farmer_id === c.uid || c.myRole === 'admin';
    case 'enquiries': return !!c.uid && (row.buyer_id === c.uid || row.farmer_id === c.uid || c.myRole === 'admin');
    case 'announcements': return !!row.is_active || c.myRole === 'admin' || manages(c, row.market_id);
    case 'reports': return !!c.uid && (row.reporter_id === c.uid || c.myRole === 'admin');
    case 'manager_requests': return !!c.uid && (row.user_id === c.uid || c.myRole === 'admin');
    case 'contact_messages': return c.myRole === 'admin';
    case 'audit_logs': return c.myRole === 'admin';
    default: return false;
  }
}

function canInsert(table, row, c) {
  switch (table) {
    case 'markets':
    case 'crops': return c.myRole === 'admin';
    case 'market_prices':
      return c.myRole === 'admin' || (manages(c, row.market_id) && row.source_type === 'manager' &&
        row.verification_status === 'unverified' && row.submitted_by === c.uid);
    case 'product_listings':
      return row.farmer_id === c.uid && c.myRole === 'farmer' && row.status === 'active' &&
        row.expires_at <= new Date(Date.now() + 31 * DAY).toISOString() &&
        (!row.image_path || row.image_path.startsWith(`${c.uid}/`));
    case 'enquiries': return row.buyer_id === c.uid && c.myRole === 'buyer' && row.status === 'pending';
    case 'announcements':
      return c.myRole === 'admin' || (manages(c, row.market_id) && row.created_by === c.uid && row.is_active === true);
    case 'reports': return row.reporter_id === c.uid && !!c.myRole && row.status === 'open';
    case 'manager_requests':
      return row.user_id === c.uid && row.status === 'pending' && (c.myRole === 'farmer' || c.myRole === 'buyer');
    case 'contact_messages': return row.status === 'new';
    default: return false;
  }
}

function canUpdateUsing(table, old, c) {
  switch (table) {
    case 'profiles': return old.id === c.uid && !!c.myRole;
    case 'markets': return c.myRole === 'admin' || manages(c, old.id);
    case 'crops': return c.myRole === 'admin';
    case 'market_prices':
      return c.myRole === 'admin' || (manages(c, old.market_id) && old.source_type === 'manager' &&
        old.verification_status === 'unverified' && old.submitted_by === c.uid);
    case 'product_listings':
      return c.myRole === 'admin' || (old.farmer_id === c.uid && c.myRole === 'farmer' && old.status !== 'removed');
    case 'enquiries': return c.myRole === 'admin' || (old.farmer_id === c.uid && c.myRole === 'farmer');
    case 'announcements': return c.myRole === 'admin' || manages(c, old.market_id);
    case 'reports': return c.myRole === 'admin';
    case 'contact_messages': return c.myRole === 'admin';
    default: return false;
  }
}

function canUpdateWith(table, nw, c) {
  switch (table) {
    case 'profiles': return nw.id === c.uid;
    case 'markets':
      return c.myRole === 'admin' || (manages(c, nw.id) && nw.is_verified && nw.is_active && nw.manager_id === c.uid);
    case 'crops': return c.myRole === 'admin';
    case 'market_prices':
      return c.myRole === 'admin' || (manages(c, nw.market_id) && nw.source_type === 'manager' &&
        nw.verification_status === 'unverified' && nw.submitted_by === c.uid);
    case 'product_listings':
      return c.myRole === 'admin' || (nw.farmer_id === c.uid && c.myRole === 'farmer' &&
        (!nw.image_path || nw.image_path.startsWith(`${c.uid}/`)));
    case 'enquiries': return c.myRole === 'admin' || (nw.farmer_id === c.uid && c.myRole === 'farmer');
    case 'announcements':
      return c.myRole === 'admin' || (manages(c, nw.market_id) && nw.created_by === c.uid);
    case 'reports': return c.myRole === 'admin';
    case 'contact_messages': return c.myRole === 'admin';
    default: return false;
  }
}

// ---------------------------------------------------------------------------
// Audit trail
// ---------------------------------------------------------------------------

function pushAudit(c, table, row, oldRow) {
  store.audit_logs.push({
    id: ++auditSeq,
    actor_id: c.uid,
    action: `${table}.${oldRow ? 'update' : 'insert'}`,
    entity_type: table,
    entity_id: String(row.id),
    details: oldRow ? { old: { ...oldRow }, new: { ...row } } : { new: { ...row } },
    created_at: now()
  });
}

function auditInsert(c, table, row) {
  if (['markets', 'market_prices', 'product_listings', 'enquiries', 'announcements', 'reports', 'manager_requests', 'contact_messages'].includes(table)) {
    pushAudit(c, table, row, null);
  }
}

function auditUpdate(c, table, oldRow, newRow) {
  const changed = {
    profiles: ['role', 'is_active'],
    markets: null,
    market_prices: ['min_price', 'max_price', 'average_price', 'verification_status'],
    product_listings: ['status'],
    enquiries: ['status'],
    announcements: ['is_active'],
    reports: ['status'],
    manager_requests: ['status']
  }[table];
  if (changed === undefined) return;
  if (changed === null || changed.some((k) => oldRow[k] !== newRow[k])) pushAudit(c, table, newRow, oldRow);
}

// ---------------------------------------------------------------------------
// Select parser and projection
// ---------------------------------------------------------------------------

function parseSelect(str) {
  const fields = [];
  const embeds = [];
  let buf = '';
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (ch === '(') {
      let depth = 1;
      let j = i + 1;
      while (j < str.length && depth > 0) {
        if (str[j] === '(') depth++;
        else if (str[j] === ')') depth--;
        j++;
      }
      const inner = str.slice(i + 1, j - 1);
      const spec = buf.trim();
      buf = '';
      const m = /^([a-z_]+)(!inner)?$/.exec(spec);
      if (m) embeds.push({ table: m[1], inner: !!m[2], spec: parseSelect(inner) });
      else if (spec) fields.push(spec);
      i = j;
    } else if (ch === ',') {
      if (buf.trim()) fields.push(buf.trim());
      buf = '';
      i++;
    } else {
      buf += ch;
      i++;
    }
  }
  if (buf.trim()) fields.push(buf.trim());
  return { fields: fields.map((f) => f.trim()).filter(Boolean), embeds };
}

function relationRow(table, row, embed) {
  const rel = RELATIONS[table]?.[embed];
  if (!rel) return null;
  const [fk, pk] = rel;
  if (row[fk] === null || row[fk] === undefined) return null;
  return store[embed].find((r) => r[pk] === row[fk]) || null;
}

function projectRow(table, row, spec) {
  if (!spec) return { ...row };
  const out = {};
  if (spec.fields.includes('*')) Object.assign(out, row);
  else for (const f of spec.fields) out[f] = row[f];
  for (const emb of spec.embeds) {
    const related = relationRow(table, row, emb.table);
    if (!related) {
      if (emb.inner) return null;
      out[emb.table] = null;
      continue;
    }
    const projected = projectRow(emb.table, related, emb.spec);
    if (projected === null) {
      if (emb.inner) return null;
      out[emb.table] = null;
      continue;
    }
    out[emb.table] = projected;
  }
  return out;
}

function resolveColumn(table, row, col) {
  if (!col.includes('.')) return row[col];
  const [embed, key] = col.split('.');
  const related = relationRow(table, row, embed);
  return related ? related[key] : undefined;
}

function cmp(a, b) {
  if (a === null || a === undefined) return NaN;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function matchesFilter(table, row, f) {
  if (f.kind === 'or') {
    return f.conditions.some((cond) => matchesFilter(table, row, cond));
  }
  const value = resolveColumn(table, row, f.col);
  switch (f.kind) {
    case 'eq': return value !== null && value !== undefined && (String(value) === String(f.val));
    case 'neq': return !(value !== null && value !== undefined && String(value) === String(f.val));
    case 'gt': return cmp(value, f.val) > 0;
    case 'gte': return cmp(value, f.val) >= 0;
    case 'lt': return cmp(value, f.val) < 0;
    case 'lte': return cmp(value, f.val) <= 0;
    case 'in': return (f.val || []).map(String).includes(String(value));
    case 'is': return f.val === null ? value === null || value === undefined : value === f.val;
    default: return true;
  }
}

// ---------------------------------------------------------------------------
// Insert preparation (defaults, triggers and basic checks)
// ---------------------------------------------------------------------------

function checkRow(table, row) {
  if (table === 'product_listings') {
    if (!UNITS.includes(row.unit)) return 'invalid unit';
    if (!(Number(row.quantity) > 0)) return 'quantity must be positive';
    if (row.expected_price !== null && row.expected_price !== undefined && Number(row.expected_price) < 0) return 'invalid price';
    if (!PHONE.test(String(row.contact_phone))) return 'invalid phone';
    if (String(row.title || '').length < 1 || String(row.title).length > 120) return 'invalid title';
    if (!store.crops.some((c) => c.id === Number(row.crop_id))) return 'FK_CROP';
  }
  if (table === 'market_prices') {
    if (!(Number(row.min_price) >= 0) || !(Number(row.max_price) >= 0) || !(Number(row.average_price) >= 0)) return 'negative price';
    if (Number(row.min_price) > Number(row.max_price)) return 'min > max';
    if (Number(row.average_price) < Number(row.min_price) || Number(row.average_price) > Number(row.max_price)) return 'avg out of range';
    if (!UNITS.includes(row.unit)) return 'invalid unit';
    if (!row.source_name) return 'source name required';
    if (!store.markets.some((m) => m.id === row.market_id)) return 'FK_MARKET';
    if (!store.crops.some((c) => c.id === Number(row.crop_id))) return 'FK_CROP';
  }
  if (table === 'enquiries') {
    if (!(Number(row.required_quantity) > 0)) return 'quantity must be positive';
    if (!PHONE.test(String(row.contact_phone))) return 'invalid phone';
  }
  return null;
}

function prepareInsert(table, row, c) {
  const stamp = now();
  switch (table) {
    case 'markets': {
      if (store.markets.some((m) => m.name === row.name && m.district === row.district)) {
        return { error: err('23505', 'duplicate key value violates unique constraint') };
      }
      return {
        row: {
          id: randomUUID(), address: null, latitude: null, longitude: null, manager_id: null, is_verified: false, is_active: true,
          ...row, created_at: stamp
        }
      };
    }
    case 'crops': {
      if (store.crops.some((x) => x.name_en === row.name_en)) {
        return { error: err('23505', 'duplicate key value violates unique constraint') };
      }
      return {
        row: { id: ++cropSeq, category: 'vegetable', image_url: null, is_active: true, ...row }
      };
    }
    case 'market_prices': {
      const r = {
        id: randomUUID(), verification_status: 'unverified', recorded_at: today(), submitted_by: null,
        ...row, created_at: stamp
      };
      const problem = checkRow(table, r);
      if (problem === 'FK_MARKET' || problem === 'FK_CROP') return { error: err('23503', 'insert or update violates foreign key constraint') };
      if (problem) return { error: err('23514', `new row violates check constraint: ${problem}`) };
      return { row: r };
    }
    case 'product_listings': {
      const seller = store.profiles.find((p) => p.id === row.farmer_id);
      const r = {
        id: randomUUID(), seller_name: seller?.full_name || '', description: null, expected_price: null, price_unit: null,
        location_details: null, image_path: null, harvest_date: null, status: 'active',
        expires_at: new Date(Date.now() + 30 * DAY).toISOString(),
        ...row, created_at: stamp, updated_at: stamp
      };
      const problem = checkRow(table, r);
      if (problem === 'FK_CROP') return { error: err('23503', 'insert or update violates foreign key constraint') };
      if (problem) return { error: err('23514', `new row violates check constraint: ${problem}`) };
      return { row: r };
    }
    case 'enquiries': {
      const listing = store.product_listings.find((l) => l.id === row.listing_id);
      if (!listing || listing.status !== 'active' || listing.expires_at <= stamp) {
        return { error: err('KB001', 'this listing is no longer available') };
      }
      const r = {
        id: randomUUID(), message: null, status: 'pending', farmer_id: listing.farmer_id,
        ...row, status: 'pending', farmer_id: listing.farmer_id, created_at: stamp, updated_at: stamp
      };
      const problem = checkRow(table, r);
      if (problem) return { error: err('23514', `new row violates check constraint: ${problem}`) };
      return { row: r };
    }
    case 'announcements':
      return { row: { id: randomUUID(), published_at: stamp, is_active: true, ...row } };
    case 'reports':
      return { row: { id: randomUUID(), status: 'open', description: null, ...row, status: 'open', created_at: stamp } };
    case 'contact_messages':
      return { row: { id: randomUUID(), user_id: null, phone: null, status: 'new', ...row, status: 'new', created_at: stamp } };
    case 'manager_requests': {
      if (store.manager_requests.some((r) => r.user_id === row.user_id && r.status === 'pending')) {
        return { error: err('23505', 'duplicate key value violates unique constraint') };
      }
      return { row: { id: randomUUID(), market_id: null, note: null, status: 'pending', reviewed_by: null, reviewed_at: null, ...row, status: 'pending', created_at: stamp } };
    }
    default:
      return { error: err('42501', `permission denied for table ${table}`) };
  }
}

// ---------------------------------------------------------------------------
// Query builder
// ---------------------------------------------------------------------------

class Builder {
  constructor(table, token) {
    this.table = table;
    this.token = token;
    this.op = 'select';
    this.selectSpec = null;
    this.count = false;
    this.head = false;
    this.filters = [];
    this.orders = [];
    this.rangeSpec = null;
    this.limitN = null;
    this.payload = null;
    this.singleFlag = false;
  }

  select(cols = '*', opts = {}) {
    this.selectSpec = parseSelect(cols);
    this.count = !!opts.count;
    this.head = !!opts.head;
    return this;
  }

  insert(payload) { this.op = 'insert'; this.payload = payload; return this; }
  update(payload) { this.op = 'update'; this.payload = payload; return this; }
  delete() { this.op = 'delete'; return this; }

  addFilter(kind, col, val) { this.filters.push({ kind, col, val }); return this; }
  eq(col, val) { return this.addFilter('eq', col, val); }
  neq(col, val) { return this.addFilter('neq', col, val); }
  gt(col, val) { return this.addFilter('gt', col, val); }
  gte(col, val) { return this.addFilter('gte', col, val); }
  lt(col, val) { return this.addFilter('lt', col, val); }
  lte(col, val) { return this.addFilter('lte', col, val); }
  in(col, val) { return this.addFilter('in', col, val); }
  is(col, val) { return this.addFilter('is', col, val); }

  or(expression) {
    const conditions = String(expression).split(',').map((part) => {
      const m = /^([a-z_]+)\.ilike\.(.*)$/.exec(part.trim());
      if (!m) return null;
      const needle = m[2].replace(/^%|%$/g, '').toLowerCase();
      return { kind: 'ilike', col: m[1], val: needle };
    }).filter(Boolean);
    this.filters.push({ kind: 'or', conditions });
    return this;
  }

  order(col, opts = {}) {
    this.orders.push({ col, ascending: opts.ascending !== false, nullsFirst: !!opts.nullsFirst });
    return this;
  }

  limit(n) { this.limitN = n; return this; }
  range(a, b) { this.rangeSpec = [a, b]; return this; }
  single() { this.singleFlag = true; return this; }

  then(resolve, reject) { return this.execute().then(resolve, reject); }

  matches(row) {
    for (let f of this.filters) {
      if (f.kind === 'or') {
        const ok = f.conditions.some((cond) => {
          const value = resolveColumn(this.table, row, cond.col);
          return value !== null && value !== undefined && String(value).toLowerCase().includes(cond.val);
        });
        if (!ok) return false;
      } else if (!matchesFilter(this.table, row, f)) {
        return false;
      }
    }
    return true;
  }

  sort(rows) {
    if (!this.orders.length) return rows;
    return [...rows].sort((a, b) => {
      for (const o of this.orders) {
        const av = a[o.col];
        const bv = b[o.col];
        const aNull = av === null || av === undefined;
        const bNull = bv === null || bv === undefined;
        if (aNull && bNull) continue;
        if (aNull) return o.nullsFirst ? -1 : 1;
        if (bNull) return o.nullsFirst ? 1 : -1;
        const c = cmp(av, bv);
        if (c !== 0) return o.ascending ? c : -c;
      }
      return 0;
    });
  }

  finish(rows) {
    if (this.singleFlag) {
      if (rows.length !== 1) return err('PGRST116', rows.length ? 'multiple rows returned' : 'no rows returned');
      return { data: rows[0], error: null, count: this.count ? rows.length : null };
    }
    return { data: rows, error: null, count: this.count ? rows.length : null };
  }

  async execute() {
    const c = rlsContext(this.token);
    const tableRows = store[this.table];

    if (this.op === 'select') {
      if (!c.uid && PRIVATE_TABLES.has(this.table)) return err('42501', `permission denied for table ${this.table}`);
      const visible = tableRows.filter((r) => canRead(this.table, r, c) && this.matches(r));
      const projected = visible.map((r) => projectRow(this.table, r, this.selectSpec)).filter((r) => r !== null);
      const total = projected.length;
      let out = this.sort(projected);
      if (this.rangeSpec) out = out.slice(this.rangeSpec[0], this.rangeSpec[1] + 1);
      if (this.limitN !== null) out = out.slice(0, this.limitN);
      if (this.singleFlag) {
        if (out.length !== 1) return err('PGRST116', out.length ? 'multiple rows returned' : 'no rows returned');
        return { data: out[0], error: null, count: this.count ? total : null };
      }
      if (this.head) return { data: null, error: null, count: total };
      return { data: out, error: null, count: this.count ? total : null };
    }

    if (this.op === 'insert') {
      if (!INSERT_TABLES.has(this.table)) return err('42501', `permission denied for table ${this.table}`);
      const items = Array.isArray(this.payload) ? this.payload : [this.payload];
      const inserted = [];
      const snapshot = tableRows.length;
      for (const item of items) {
        const prepared = prepareInsert(this.table, { ...item }, c);
        if (prepared.error) {
          tableRows.length = snapshot;
          return prepared.error;
        }
        const row = prepared.row;
        if (!canInsert(this.table, row, c)) {
          tableRows.length = snapshot;
          return err('42501', `new row violates row-level security policy for table "${this.table}"`);
        }
        tableRows.push(row);
        auditInsert(c, this.table, row);
        inserted.push(row);
      }
      if (!this.selectSpec) return { data: null, error: null, count: null };
      let out = inserted.map((r) => projectRow(this.table, r, this.selectSpec)).filter(Boolean);
      if (this.singleFlag) {
        if (out.length !== 1) return err('PGRST116', 'no rows returned');
        return { data: out[0], error: null, count: null };
      }
      return { data: out, error: null, count: null };
    }

    if (this.op === 'update') {
      if (!UPDATE_TABLES.has(this.table)) return err('42501', `permission denied for table ${this.table}`);
      const patch = this.payload || {};
      const allowed = ALLOWED_UPDATE[this.table] || [];
      if (Object.keys(patch).some((k) => !allowed.includes(k))) {
        return err('42501', `permission denied for table ${this.table}`);
      }
      const matched = tableRows.filter((r) => this.matches(r));
      const updated = [];
      for (const row of matched) {
        if (!canUpdateUsing(this.table, row, c)) continue;
        const oldRow = { ...row };
        const next = { ...row, ...patch };
        if (this.table === 'product_listings' || this.table === 'enquiries') next.updated_at = now();
        const problem = checkRow(this.table, next);
        if (problem === 'FK_CROP' || problem === 'FK_MARKET') return err('23503', 'insert or update violates foreign key constraint');
        if (problem) return err('23514', `new row violates check constraint: ${problem}`);
        if (!canUpdateWith(this.table, next, c)) {
          return err('42501', `new row violates row-level security policy for table "${this.table}"`);
        }
        Object.assign(row, next);
        auditUpdate(c, this.table, oldRow, row);
        updated.push(row);
      }
      if (!this.selectSpec) return { data: null, error: null, count: null };
      const out = updated.map((r) => projectRow(this.table, r, this.selectSpec)).filter(Boolean);
      if (this.singleFlag) {
        if (out.length !== 1) return err('PGRST116', out.length ? 'multiple rows returned' : 'no rows returned');
        return { data: out[0], error: null, count: null };
      }
      return { data: out, error: null, count: null };
    }

    if (this.op === 'delete') {
      if (this.table !== 'market_prices') return err('42501', `permission denied for table ${this.table}`);
      const targets = tableRows.filter((r) => this.matches(r) && c.myRole === 'admin');
      for (const row of targets) tableRows.splice(tableRows.indexOf(row), 1);
      if (!this.selectSpec) return { data: null, error: null, count: null };
      const out = targets.map((r) => projectRow(this.table, r, this.selectSpec)).filter(Boolean);
      if (this.singleFlag) {
        if (out.length !== 1) return err('PGRST116', out.length ? 'multiple rows returned' : 'no rows returned');
        return { data: out[0], error: null, count: null };
      }
      return { data: out, error: null, count: null };
    }

    return err('PGRST000', 'unsupported operation');
  }
}

// ---------------------------------------------------------------------------
// RPC (administrator functions)
// ---------------------------------------------------------------------------

async function rpc(token, name, p = {}) {
  const c = rlsContext(token);
  if (c.myRole !== 'admin') return { data: null, error: { code: 'KB403', message: 'administrator access required' } };

  if (name === 'admin_set_user_active') {
    const target = store.profiles.find((x) => x.id === p.p_user);
    if (p.p_active === undefined || p.p_active === null) return { data: null, error: { code: 'KB400', message: 'is_active is required' } };
    if (!target) return { data: null, error: { code: 'KB404', message: 'user not found' } };
    if (p.p_user === c.uid && !p.p_active) return { data: null, error: { code: 'KB400', message: 'you cannot suspend your own account' } };
    const old = { ...target };
    target.is_active = p.p_active;
    auditUpdate(c, 'profiles', old, target);
    return { data: null, error: null };
  }

  if (name === 'admin_set_user_role') {
    if (!ROLES.includes(p.p_role)) return { data: null, error: { code: 'KB400', message: 'invalid role' } };
    const target = store.profiles.find((x) => x.id === p.p_user);
    if (!target) return { data: null, error: { code: 'KB404', message: 'user not found' } };
    if (p.p_user === c.uid && p.p_role !== target.role) {
      return { data: null, error: { code: 'KB400', message: 'you cannot change your own role' } };
    }
    if (p.p_role === 'market_manager') {
      if (p.p_market) {
        const market = store.markets.find((m) => m.id === p.p_market && m.is_active);
        if (!market) return { data: null, error: { code: 'KB400', message: 'market not found or inactive' } };
        const oldMarket = { ...market };
        market.manager_id = p.p_user;
        market.is_verified = true;
        auditUpdate(c, 'markets', oldMarket, market);
      }
    } else {
      for (const market of store.markets.filter((m) => m.manager_id === p.p_user)) {
        const oldMarket = { ...market };
        market.manager_id = null;
        auditUpdate(c, 'markets', oldMarket, market);
      }
    }
    const old = { ...target };
    target.role = p.p_role;
    auditUpdate(c, 'profiles', old, target);
    return { data: null, error: null };
  }

  if (name === 'admin_decide_manager_request') {
    const req = store.manager_requests.find((r) => r.id === p.p_request);
    if (!req) return { data: null, error: { code: 'KB404', message: 'request not found' } };
    if (req.status !== 'pending') return { data: null, error: { code: 'KB400', message: 'this request was already reviewed' } };
    if (p.p_approve === null || p.p_approve === undefined) {
      return { data: null, error: { code: 'KB400', message: 'decision is required' } };
    }
    const oldReq = { ...req };
    if (p.p_approve) {
      const marketId = p.p_market || req.market_id;
      if (!marketId) return { data: null, error: { code: 'KB400', message: 'choose a market for this manager' } };
      const applicant = store.profiles.find((x) => x.id === req.user_id);
      if (!applicant) return { data: null, error: { code: 'KB404', message: 'user not found' } };
      if (!applicant.is_active) return { data: null, error: { code: 'KB400', message: 'the user is suspended' } };
      const market = store.markets.find((m) => m.id === marketId && m.is_active);
      if (!market) return { data: null, error: { code: 'KB400', message: 'market not found or inactive' } };

      const oldMarket = { ...market };
      market.manager_id = req.user_id;
      market.is_verified = true;
      auditUpdate(c, 'markets', oldMarket, market);

      const oldProfile = { ...applicant };
      applicant.role = 'market_manager';
      auditUpdate(c, 'profiles', oldProfile, applicant);

      req.status = 'approved';
      req.market_id = marketId;
    } else {
      req.status = 'rejected';
    }
    req.reviewed_by = c.uid;
    req.reviewed_at = now();
    auditUpdate(c, 'manager_requests', oldReq, req);
    return { data: null, error: null };
  }

  return { data: null, error: { code: 'PGRST202', message: `function ${name} not found` } };
}

// ---------------------------------------------------------------------------
// Client factory (same surface as server/config/supabase.js)
// ---------------------------------------------------------------------------

function makeClient(token) {
  return {
    from: (table) => new Builder(table, token),
    rpc: (name, params) => rpc(token, name, params),
    auth: {
      getUser: (t) => getUser(t || token),
      signUp,
      signInWithPassword,
      refreshSession
    },
    storage: {
      from: (bucket) => ({
        async upload(path, buffer, opts) {
          const c = rlsContext(token);
          if (!c.uid) return { data: null, error: { statusCode: '403', message: 'not allowed' } };
          if (bucket !== 'listing-images' || String(path).split('/')[0] !== c.uid) {
            return { data: null, error: { statusCode: '403', message: 'new row violates row-level security policy' } };
          }
          const key = `${bucket}/${path}`;
          if (store.storage[key]) return { data: null, error: { statusCode: '409', message: 'The resource already exists' } };
          const type = opts?.contentType || 'image/jpeg';
          store.storage[key] = { size: buffer.length, owner: c.uid, dataUrl: `data:${type};base64,${buffer.toString('base64')}` };
          return { data: { path }, error: null };
        },
        getPublicUrl(path) {
          return { data: { publicUrl: `/demo-images/${bucket}/${path}` } };
        }
      })
    }
  };
}

function anonClient() { return makeClient(undefined); }
function userClient(token) { return makeClient(token); }
async function logout(token) {
  const s = sessions.get(token);
  if (s) {
    sessions.delete(token);
    refreshTokens.delete(s.refreshToken);
  }
}

// ---------------------------------------------------------------------------
// Demo data (clearly labelled demo prices)
// ---------------------------------------------------------------------------

function seedDemo() {
  __reset();
  // The clock is read ONCE for the whole seed (like one SQL transaction).
  // Demo prices all get `seedStamp`; the sample manager price is dated one minute
  // earlier (`seedEarlier`), so the newest row for Dharan/Tomato/kg is always the
  // demo price (48), never the manager sample (46), no matter how long seeding takes.
  // Nothing here may call now()/Date.now() again for ordering-sensitive rows.
  const seedStamp = now();
  const seedDay = today();
  const seedMs = Date.parse(seedStamp);
  const seedEarlier = new Date(seedMs - 60 * 1000).toISOString();
  const admin = __createUser({ email: 'admin@demo.test', full_name: 'KhetiBazar Admin', role: 'admin', phone: '+9779800000000', district: 'Morang', municipality: 'Biratnagar' });
  const farmer = __createUser({ email: 'farmer@demo.test', full_name: 'Ram Bahadur Thapa', role: 'farmer', phone: '+9779800000001', district: 'Morang', municipality: 'Biratnagar' });
  const farmer2 = __createUser({ email: 'farmer2@demo.test', full_name: 'Sita Devi Sharma', role: 'farmer', phone: '+9779800000002', district: 'Jhapa', municipality: 'Birtamod' });
  const buyer = __createUser({ email: 'buyer@demo.test', full_name: 'Hari Prasad Traders', role: 'buyer', phone: '+9779800000003', district: 'Sunsari', municipality: 'Dharan' });
  const manager = __createUser({ email: 'manager@demo.test', full_name: 'Dharan Market Office', role: 'buyer', phone: '+9779800000004', district: 'Sunsari', municipality: 'Dharan' });

  const markets = [
    ['Biratnagar Market', 'Morang', 'Biratnagar', 'Biratnagar Sub-Metropolitan City'],
    ['Dharan Market', 'Sunsari', 'Dharan', 'Dharan Sub-Metropolitan City'],
    ['Inaruwa Market', 'Sunsari', 'Inaruwa', 'Inaruwa Municipality'],
    ['Birtamod Market', 'Jhapa', 'Birtamod', 'Birtamod Municipality'],
    ['Itahari Market', 'Sunsari', 'Itahari', 'Itahari Sub-Metropolitan City']
  ].map(([name, district, municipality, address]) => ({
    id: randomUUID(), name, district, municipality, address, latitude: null, longitude: null, manager_id: null,
    is_verified: true, is_active: true, created_at: seedStamp
  }));
  store.markets.push(...markets);

  const crops = [
    ['Tomato', 'गोलभेडा'], ['Cauliflower', 'काउली'], ['Potato', 'आलु'], ['Onion', 'प्याज'],
    ['Cabbage', 'बन्दा'], ['Carrot', 'गाजर'], ['Green Chilli', 'खुर्सानी'], ['Cucumber', 'काँक्रो']
  ].map(([name_en, name_ne]) => ({ id: ++cropSeq, name_en, name_ne, category: 'vegetable', image_url: null, is_active: true }));
  store.crops.push(...crops);

  // Demo prices, same values as supabase/seed.sql. Labelled demo, never "live".
  const demo = {
    Tomato: [45, 48, 44, 42, 45], Cauliflower: [65, 70, 60, 62, 64], Potato: [40, 43, 37, 39, 41],
    Onion: [70, 75, 65, 68, 72], Cabbage: [36, 38, 33, 35, 36], Carrot: [62, 66, 58, 60, 62],
    'Green Chilli': [100, 105, 95, 97, 100], Cucumber: [48, 50, 45, 46, 48]
  };
  for (const [cropName, values] of Object.entries(demo)) {
    const crop = crops.find((x) => x.name_en === cropName);
    values.forEach((avg, i) => {
      store.market_prices.push({
        id: randomUUID(), market_id: markets[i].id, crop_id: crop.id,
        min_price: Math.round(avg * 0.9), max_price: Math.round(avg * 1.1), average_price: avg,
        unit: 'kg', source_type: 'demo', source_name: 'Demo data (not live prices)', verification_status: 'unverified',
        recorded_at: seedDay, submitted_by: null, created_at: seedStamp
      });
    });
  }

  // Assign the demo manager to Dharan Market (as an approved request would do).
  const dharan = markets[1];
  dharan.manager_id = manager.id;
  store.profiles.find((p) => p.id === manager.id).role = 'market_manager';

  // Sample active listings from the demo farmers.
  const listings = [
    { farmer: farmer, crop: 'Tomato', title: 'Fresh red tomatoes, grade A', description: 'Hand-picked this morning. Good for wholesale and retail.', quantity: 250, unit: 'kg', price: 46, district: 'Morang', municipality: 'Biratnagar', details: 'Biratnagar fruit and vegetable market', days: 1 },
    { farmer: farmer, crop: 'Potato', title: 'Local potato, medium size', description: 'Stored in a dry room. Clean and sorted.', quantity: 12, unit: 'quintal', price: 3900, district: 'Morang', municipality: 'Biratnagar', details: 'Rangeli road, 2 km from ring road', days: 2 },
    { farmer: farmer2, crop: 'Cauliflower', title: 'White cauliflower, fresh harvest', description: 'Cut today from the field. Sold with leaves.', quantity: 80, unit: 'kg', price: 62, district: 'Jhapa', municipality: 'Birtamod', details: 'Birtamod-4, near the bus park', days: 1 },
    { farmer: farmer2, crop: 'Cabbage', title: 'Green cabbage, per crate', description: 'Each crate is about 25 kg.', quantity: 30, unit: 'crate', price: 700, district: 'Jhapa', municipality: 'Birtamod', details: 'Mechinagar road', days: 3 },
    { farmer: farmer, crop: 'Green Chilli', title: 'Spicy green chilli, daily supply', description: 'Daily supply available for hotels and traders.', quantity: 40, unit: 'kg', price: 98, district: 'Morang', municipality: 'Biratnagar', details: 'Biratnagar vegetable market', days: 4 },
    { farmer: farmer2, crop: 'Cucumber', title: 'Salad cucumber, thin skin', description: 'Fresh and crisp. Pick-up from the farm.', quantity: 100, unit: 'kg', price: 46, district: 'Jhapa', municipality: 'Birtamod', details: 'Shivasatakshi road', days: 5 }
  ];
  for (const l of listings) {
    const crop = crops.find((x) => x.name_en === l.crop);
    const created = new Date(seedMs - l.days * DAY).toISOString();
    store.product_listings.push({
      id: randomUUID(), farmer_id: l.farmer.id, seller_name: l.farmer.full_name, crop_id: crop.id, title: l.title,
      description: l.description, quantity: l.quantity, unit: l.unit, expected_price: l.price, price_unit: l.unit,
      district: l.district, municipality: l.municipality, location_details: l.details, image_path: null,
      harvest_date: null, contact_phone: l.farmer.phone, status: 'active',
      expires_at: new Date(seedMs + 30 * DAY).toISOString(), created_at: created, updated_at: created
    });
  }

  // One pending enquiry for the farmer.
  const listing = store.product_listings[0];
  store.enquiries.push({
    id: randomUUID(), listing_id: listing.id, buyer_id: buyer.id, farmer_id: farmer.id,
    buyer_name: buyer.full_name, contact_phone: buyer.phone, required_quantity: 50,
    message: 'Can you deliver 50 kg to Dharan on Friday morning?', status: 'pending',
    created_at: seedStamp, updated_at: seedStamp
  });

  // One unverified manager price and one announcement for the manager dashboard.
  store.market_prices.push({
    id: randomUUID(), market_id: dharan.id, crop_id: crops[0].id, min_price: 42, max_price: 50, average_price: 46,
    unit: 'kg', source_type: 'manager', source_name: dharan.name, verification_status: 'unverified',
    recorded_at: seedDay, submitted_by: manager.id, created_at: seedEarlier
  });
  store.announcements.push({
    id: randomUUID(), market_id: dharan.id, title: 'Dharan market opens at 5 AM this week',
    description: 'Due to the vegetable supply, the market will open at 5 AM from Sunday to Wednesday.',
    published_at: seedStamp, created_by: manager.id, is_active: true
  });

  // One pending manager request from the second farmer.
  store.manager_requests.push({
    id: randomUUID(), user_id: farmer2.id, market_id: store.markets[3].id,
    note: 'I help the vegetable sellers at Birtamod market every day.', status: 'pending',
    reviewed_by: null, reviewed_at: null, created_at: seedStamp
  });
  store.audit_logs.push({
    id: ++auditSeq, actor_id: admin.id, action: 'demo.seeded', entity_type: 'profiles', entity_id: admin.id,
    details: { note: 'Demo data seeded (not live market information)' }, created_at: seedStamp
  });

  return { admin, farmer, farmer2, buyer, manager, markets, crops };
}

function storagePublicUrl() { return '/demo-images/listing-images'; }

module.exports = {
  anonClient, userClient, logout, storagePublicUrl,
  __store: store, __createUser, __sessionFor, __reset, seedDemo
};
