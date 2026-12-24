const { createClient } = require('@supabase/supabase-js');

function settings() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set');
  return { url: url.replace(/\/+$/, ''), key };
}

// A client that sends the caller's access token. Every query therefore runs as
// that user and Row Level Security always applies. No service-role key is used.
function userClient(token) {
  const { url, key } = settings();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : {}
  });
}

let cached;
function anonClient() {
  if (!cached) cached = userClient();
  return cached;
}

// Revoke the current session on Supabase Auth (best effort).
async function logout(token) {
  const { url, key } = settings();
  try {
    await fetch(`${url}/auth/v1/logout`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${token}` }
    });
  } catch (_) {
    // The browser discards its tokens even when the network call fails.
  }
}

// Public base URL of the listing-images bucket (safe to share with the browser).
function storagePublicUrl() {
  const { url } = settings();
  return `${url}/storage/v1/object/public/listing-images`;
}

module.exports = { anonClient, userClient, logout, storagePublicUrl };
