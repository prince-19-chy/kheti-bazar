// Session helpers: login, register, logout and page guards.
import { api, getSession, setSession } from './api.js';

export function roleHome(role) {
  switch (role) {
    case 'farmer': return '/pages/farmer.html';
    case 'buyer': return '/pages/buyer.html';
    case 'market_manager': return '/pages/manager.html';
    case 'admin': return '/pages/admin.html';
    default: return '/';
  }
}

export function currentProfile() {
  return getSession()?.profile || null;
}

export async function login(email, password) {
  const res = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
  setSession({ ...res.data.session, profile: res.data.profile });
  return res.data.profile;
}

export async function register(payload) {
  const res = await api('/auth/register', { method: 'POST', body: payload, auth: false });
  if (res.data.session) setSession({ ...res.data.session, profile: res.data.profile });
  return res.data;
}

export async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); } catch (_) { /* session is cleared locally anyway */ }
  setSession(null);
  window.location.href = '/';
}

// Only allow safe same-site redirect targets.
export function safeNext(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '';
  return value;
}

/**
 * Guard a dashboard page. Loads the fresh profile from the server (so role changes
 * by an administrator take effect at once) and redirects when not allowed.
 * Returns the profile, or null when a redirect was started.
 */
export async function requireRole(...roles) {
  if (!getSession()) {
    const next = safeNext(window.location.pathname + window.location.search);
    window.location.replace(`/pages/login.html?next=${encodeURIComponent(next)}`);
    return null;
  }
  let profile;
  try {
    const res = await api('/profile');
    profile = res.data;
    setSession({ ...getSession(), profile });
  } catch (_) {
    setSession(null);
    window.location.replace('/pages/login.html');
    return null;
  }
  if (roles.length && !roles.includes(profile.role)) {
    window.location.replace(roleHome(profile.role));
    return null;
  }
  return profile;
}
