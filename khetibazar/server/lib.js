// Shared helpers: error objects, database result handling, response metadata.

function fail(status, code, message, extra) {
  const err = new Error(message || code);
  err.status = status;
  err.code = code;
  if (extra) Object.assign(err, extra);
  return err;
}

// Wrap an async route handler so rejected promises reach the error handler.
const wrap = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Convert a Supabase/PostgREST result to data, or throw a safe API error.
function run({ data, error }) {
  if (!error) return data;

  const code = error.code || '';
  if (code === 'PGRST116') {
    throw fail(404, 'NOT_FOUND', 'The record was not found or you do not have access to it.');
  }
  if (code === '42501') {
    throw fail(403, 'FORBIDDEN', 'You do not have permission to do this.');
  }
  if (code === 'KB001') {
    throw fail(409, 'LISTING_UNAVAILABLE', 'This listing is no longer available.');
  }
  if (/^KB4\d\d$/.test(code)) {
    const status = Number(code.slice(2));
    const names = { 400: 'VALIDATION', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT' };
    throw fail(status, names[status] || 'BAD_REQUEST', error.message || 'The request could not be completed.');
  }
  if (code === '23505') {
    throw fail(409, 'CONFLICT', 'This record already exists.');
  }
  if (code === '23503') {
    throw fail(400, 'VALIDATION', 'A linked record does not exist.');
  }
  if (/^(22|23|P0)/.test(code)) {
    throw fail(400, 'VALIDATION', 'Some of the information is not valid.');
  }
  // Unknown database or network error: log it and return a generic message.
  console.error('Database error:', error);
  throw fail(500, 'SERVER_ERROR', 'Something went wrong. Please try again.');
}

// Translate Supabase Auth errors to API errors with stable codes.
function authError(error) {
  const message = error?.message || '';
  const lower = message.toLowerCase();
  const code = error?.code || '';
  if (error?.status === 429 || lower.includes('rate limit') || lower.includes('too many')) {
    return fail(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.');
  }
  if (lower.includes('already registered') || lower.includes('already been registered') ||
      code === 'user_already_exists' || code === 'email_exists') {
    return fail(409, 'EMAIL_TAKEN', 'This email is already registered. Try logging in.');
  }
  if (lower.includes('invalid login credentials')) {
    return fail(401, 'INVALID_CREDENTIALS', 'The email or password is not correct.');
  }
  if (lower.includes('email not confirmed')) {
    return fail(403, 'EMAIL_NOT_CONFIRMED', 'Please confirm your email first. Check your inbox for the confirmation link.');
  }
  if (lower.includes('password')) {
    return fail(400, 'WEAK_PASSWORD', 'The password does not meet the requirements. Use at least 8 characters.');
  }
  if (lower.includes('email') && (lower.includes('invalid') || lower.includes('validate'))) {
    return fail(400, 'VALIDATION', 'Enter a valid email address.');
  }
  if (lower.includes('signups not allowed') || lower.includes('signup is disabled')) {
    return fail(403, 'SIGNUP_DISABLED', 'New registrations are currently closed.');
  }
  return fail(error?.status && error.status < 500 ? error.status : 400, 'AUTH_FAILED', message || 'Authentication failed. Please try again.');
}

const pageMeta = (page, pageSize, total) => ({
  page,
  pageSize,
  total: total ?? 0,
  totalPages: Math.max(1, Math.ceil((total ?? 0) / pageSize))
});

module.exports = { fail, wrap, run, authError, pageMeta };
