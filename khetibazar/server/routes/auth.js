const router = require('express').Router();
const { anonClient, userClient, logout } = require('../config/supabase');
const { wrap, run, fail, authError } = require('../lib');
const { pick, LANGUAGES } = require('../validators');
const { auth } = require('../middleware/auth');

const shapeSession = (s) => ({
  access_token: s.access_token,
  refresh_token: s.refresh_token,
  expires_at: s.expires_at,
  expires_in: s.expires_in,
  token_type: s.token_type || 'bearer'
});

// Load the caller's profile with the caller's own token (RLS applies).
async function profileFor(session) {
  const db = userClient(session.access_token);
  return run(await db.from('profiles').select('*').eq('id', session.user.id).single());
}

// POST /api/auth/register — public signup as farmer or buyer only.
router.post('/register', wrap(async (req, res) => {
  const b = pick(req.body, {
    full_name: { type: 'string', required: true, min: 2, max: 120 },
    email: { type: 'email', required: true },
    password: { type: 'string', required: true, min: 8, max: 72 },
    phone: { type: 'phone', required: true },
    district: { type: 'string', required: true, min: 2, max: 80 },
    municipality: { type: 'string', required: true, min: 2, max: 80 },
    role: { type: 'string', required: true, enum: ['farmer', 'buyer'] },
    preferred_language: { type: 'string', enum: LANGUAGES }
  });

  const { data, error } = await anonClient().auth.signUp({
    email: b.email,
    password: b.password,
    options: {
      data: {
        full_name: b.full_name,
        phone: b.phone,
        district: b.district,
        municipality: b.municipality,
        role: b.role,
        preferred_language: b.preferred_language || 'ne'
      }
    }
  });
  if (error) throw authError(error);

  // When email confirmation is enabled, Supabase returns no session yet.
  if (!data || !data.session) {
    return res.status(201).json({ data: { needs_email_confirmation: true, email: b.email } });
  }

  const profile = await profileFor(data.session);
  res.status(201).json({ data: { session: shapeSession(data.session), profile } });
}));

// POST /api/auth/login
router.post('/login', wrap(async (req, res) => {
  const b = pick(req.body, {
    email: { type: 'email', required: true },
    password: { type: 'string', required: true, min: 1, max: 72 }
  });

  const { data, error } = await anonClient().auth.signInWithPassword({ email: b.email, password: b.password });
  if (error) throw authError(error);

  const profile = await profileFor(data.session);
  if (!profile.is_active) {
    throw fail(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact the administrator.');
  }

  res.json({ data: { session: shapeSession(data.session), profile } });
}));

// POST /api/auth/refresh — exchange a refresh token for a new session.
router.post('/refresh', wrap(async (req, res) => {
  const { refresh_token: refreshToken } = pick(req.body, {
    refresh_token: { type: 'string', required: true, min: 10, max: 500 }
  });

  const { data, error } = await anonClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data || !data.session) {
    throw fail(401, 'INVALID_SESSION', 'Your session has expired. Please log in again.');
  }

  const profile = await profileFor(data.session);
  if (!profile.is_active) {
    throw fail(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Please contact the administrator.');
  }

  res.json({ data: { session: shapeSession(data.session), profile } });
}));

// POST /api/auth/logout — revoke the current session.
router.post('/logout', auth, wrap(async (req, res) => {
  await logout(req.token);
  res.json({ data: { ok: true } });
}));

module.exports = router;
