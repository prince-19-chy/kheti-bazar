// UI language: Nepali (default) and English. Text lives in /locales/{lang}.json.
const KEY = 'kb_lang';
let lang = 'ne';
let dict = {};
let fallback = {};

async function fetchJson(l) {
  const res = await fetch(`/locales/${l}.json`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Locale ${l} could not be loaded`);
  return res.json();
}

export function getLang() {
  return lang;
}

export async function initLanguage() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (_) { /* private mode */ }
  lang = saved === 'en' ? 'en' : 'ne';
  try {
    dict = await fetchJson(lang);
    fallback = lang === 'ne' ? dict : await fetchJson('ne');
  } catch (err) {
    console.error(err);
    dict = {};
    fallback = {};
  }
  document.documentElement.lang = lang;
  return lang;
}

export function t(key, vars) {
  let text = dict[key] ?? fallback[key] ?? '';
  if (text === '') text = key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value ?? ''));
    }
  }
  return text;
}

export function setLang(next) {
  const value = next === 'en' ? 'en' : 'ne';
  try { localStorage.setItem(KEY, value); } catch (_) { /* ignore */ }
  window.location.reload();
}

export function wireLanguageSwitch(root = document) {
  root.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.lang !== lang) setLang(btn.dataset.lang);
    });
  });
}
