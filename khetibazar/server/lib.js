const { createClient } = require('@supabase/supabase-js');

// Every query runs as the caller, so Row Level Security always applies. No service-role key.
const client = (token) => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
  global: token ? { headers: { Authorization: `Bearer ${token}` } } : {}
});

const fail = (status, message) => Object.assign(new Error(message), { status });
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

async function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!token) throw fail(401, 'Login required');
    const db = client(token);
    const { data, error } = await db.auth.getUser(token);
    if (error) throw fail(401, 'Invalid session');
    const profile = run(await db.from('profiles').select('*').eq('id', data.user.id).single());
    if (!profile.is_active) throw fail(403, 'Account suspended');
    Object.assign(req, { db, profile });
    next();
  } catch (e) { next(e); }
}

const role = (...roles) => (req, res, next) =>
  roles.includes(req.profile.role) ? next() : next(fail(403, 'Not allowed'));

function run({ data, error }) {
  if (!error) return data;
  if (error.code === 'PGRST116') throw fail(404, 'Not found or not allowed');
  if (error.code === '42501') throw fail(403, 'Not allowed');
  if (/^(22|23|P0)/.test(error.code)) throw fail(400, 'Invalid data');
  throw error;
}

// Keep only allowed fields and validate them. partial = update.
function pick(body = {}, rules, partial = false) {
  const out = {};
  for (const [key, [type, required]] of Object.entries(rules)) {
    let v = body[key];
    if (v === undefined || v === '') {
      if (required && (!partial || v === '')) throw fail(400, `${key} is required`);
      continue;
    }
    if (type === 'num') { v = Number(v); if (!Number.isFinite(v) || v < 0) throw fail(400, `${key} must be a positive number`); }
    else if (typeof v !== 'string' || v.length > 1000) throw fail(400, `${key} is invalid`);
    else v = v.trim();
    if (required && v === '') throw fail(400, `${key} is required`);
    out[key] = v;
  }
  return out;
}

const page = (q) => { const p = Math.max(parseInt(q.page) || 1, 1); return [(p - 1) * 20, p * 20 - 1]; };

module.exports = { client, auth, role, run, pick, page, fail, wrap };
