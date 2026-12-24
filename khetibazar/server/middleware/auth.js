const { userClient } = require('../config/supabase');
const { run, fail } = require('../lib');

// Require a valid Supabase session. Loads the caller's profile from the database;
// the role supplied by the browser is never trusted.
async function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw fail(401, 'UNAUTHORIZED', 'Please log in to continue.');

    const db = userClient(token);
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user) {
      throw fail(401, 'INVALID_SESSION', 'Your session has expired. Please log in again.');
    }

    const profile = run(await db.from('profiles').select('*').eq('id', data.user.id).single());
    if (!profile.is_active) {
      throw fail(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact the administrator.');
    }

    req.db = db;
    req.profile = profile;
    req.token = token;
    next();
  } catch (err) {
    next(err);
  }
}

// Attach the caller when a token is present; never block the request.
async function optionalAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return next();
  try {
    const db = userClient(token);
    const { data, error } = await db.auth.getUser(token);
    if (error || !data?.user) return next();
    const { data: profile, error: profileError } = await db
      .from('profiles').select('*').eq('id', data.user.id).single();
    if (!profileError && profile?.is_active) {
      req.db = db;
      req.profile = profile;
      req.token = token;
    }
  } catch (_) {
    // Ignore invalid optional sessions.
  }
  next();
}

module.exports = { auth, optionalAuth };
