// API client. All calls go to the same-origin /api routes of the Express backend.
// The browser never sees Supabase keys; it only holds its own session tokens.
export const SESSION_KEY = 'kb_session';

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export function setSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch (_) { /* storage can fail in private mode */ }
}

let refreshing = null;

async function doRefresh(session) {
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!res.ok) return false;
    const json = await res.json();
    setSession({ ...session, ...json.data.session, profile: json.data.profile });
    return true;
  } catch (_) {
    return false;
  }
}

export function refreshSession() {
  const session = getSession();
  if (!session?.refresh_token) return Promise.resolve(false);
  if (!refreshing) {
    refreshing = doRefresh(session).finally(() => { refreshing = null; });
  }
  return refreshing;
}

/**
 * Call the API. Returns the parsed body ({ data, meta? }).
 * On failure throws an Error with .code, .status and .field.
 */
export async function api(path, { method = 'GET', body, auth = true, retry = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const session = getSession();
  if (auth && session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch (_) {
    const err = new Error('Network error');
    err.code = 'NETWORK';
    throw err;
  }

  if (res.status === 401 && auth && retry && session?.refresh_token) {
    const ok = await refreshSession();
    if (ok) return api(path, { method, body, auth, retry: false });
  }

  let json = null;
  try { json = await res.json(); } catch (_) { /* empty body */ }

  if (!res.ok) {
    const info = json?.error || {};
    const err = new Error(info.message || `Request failed (${res.status})`);
    err.code = info.code || 'SERVER_ERROR';
    err.field = info.field;
    err.status = res.status;
    throw err;
  }
  return json;
}

export function buildQuery(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

let publicConfig = null;

export async function getConfig() {
  if (!publicConfig) {
    try {
      const res = await api('/config', { auth: false });
      publicConfig = res.data || {};
    } catch (_) {
      publicConfig = { storage_public_url: '' };
    }
  }
  return publicConfig;
}
