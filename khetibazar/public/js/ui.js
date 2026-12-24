// Shared UI helpers: text formatting, safe HTML, badges, toasts, form errors, images.
import { t, getLang } from './language.js';
import { icon } from './icons.js';

export const qs = (selector, root = document) => root.querySelector(selector);
export const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------------------
// Numbers and dates
// ---------------------------------------------------------------------------

const NE_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
const MONTHS_NE = ['जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन', 'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function digits(value) {
  const s = String(value ?? '');
  return getLang() === 'ne' ? s.replace(/[0-9]/g, (d) => NE_DIGITS[Number(d)]) : s;
}

export function fmtNumber(value, maxFrac = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return digits(new Intl.NumberFormat('en-IN', { maximumFractionDigits: maxFrac }).format(n));
}

export function fmtPrice(value) {
  if (value === null || value === undefined || value === '') return '';
  return `${t('currency')} ${fmtNumber(value)}`;
}

export function fmtQty(value) {
  return fmtNumber(value, 2);
}

export function parseDate(value) {
  if (!value) return null;
  const text = String(value);
  const d = new Date(text.length === 10 ? `${text}T00:00:00` : text);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(value) {
  const d = parseDate(value);
  if (!d) return '';
  if (getLang() === 'ne') return `${digits(d.getDate())} ${MONTHS_NE[d.getMonth()]} ${digits(d.getFullYear())}`;
  return `${d.getDate()} ${MONTHS_EN[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtDateTime(value) {
  const d = parseDate(value);
  if (!d) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${fmtDate(d)}, ${digits(hh)}:${digits(mm)}`;
}

// Today's date in Nepal (UTC+5:45) as YYYY-MM-DD.
export function todayIso() {
  return new Date(Date.now() + 345 * 60000).toISOString().slice(0, 10);
}

export function unitLabel(unit) {
  return unit ? t(`unit.${unit}`) : '';
}

export function cropName(crop) {
  if (!crop) return '';
  return getLang() === 'ne' && crop.name_ne ? crop.name_ne : (crop.name_en || crop.name_ne || '');
}

export function roleLabel(role) {
  return t(`role.${role}`);
}

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

export function badge(text, cls = '') {
  return `<span class="badge ${cls}">${esc(text)}</span>`;
}

export function verifyBadge(status) {
  const cls = status === 'verified' ? 'badge-green' : status === 'rejected' ? 'badge-red' : 'badge-gold';
  return badge(t(`verify.${status}`), cls);
}

export function sourceBadge(row) {
  const cls = row.source_type === 'official' ? 'badge-green' : row.source_type === 'demo' ? 'badge-gold' : 'badge-plain';
  return `<span class="badge ${cls}" title="${esc(row.source_name || '')}">${esc(t(`sourceType.${row.source_type}`))}</span>`;
}

export function listingBadge(status) {
  const cls = status === 'active' ? 'badge-green' : status === 'sold' ? 'badge-gold' : status === 'removed' ? 'badge-red' : '';
  return badge(t(`listingStatus.${status}`), cls);
}

export function enquiryBadge(status) {
  const cls = status === 'pending' ? 'badge-gold' : status === 'accepted' ? 'badge-green' : status === 'rejected' ? 'badge-red' : '';
  return badge(t(`enquiryStatus.${status}`), cls);
}

export function requestBadge(status) {
  const cls = status === 'pending' ? 'badge-gold' : status === 'approved' ? 'badge-green' : status === 'rejected' ? 'badge-red' : '';
  return badge(t(`requestStatus.${status}`), cls);
}

// ---------------------------------------------------------------------------
// Loading / empty states
// ---------------------------------------------------------------------------

export function loadingHtml(text) {
  return `<div class="loading-row"><span class="spinner"></span><span>${esc(text || t('common.loading'))}</span></div>`;
}

export function emptyHtml({ title, text = '', cta = '', iconName = 'sprout' } = {}) {
  return `<div class="empty-state">
    <div class="empty-icon">${icon(iconName, 28)}</div>
    <h3>${esc(title)}</h3>
    ${text ? `<p>${esc(text)}</p>` : ''}
    ${cta}
  </div>`;
}

export function demoBanner() {
  return `<div class="note note-gold">${icon('info', 20)}<div><strong>${esc(t('common.demoBadge'))}</strong> — ${esc(t('common.demoNote'))}</div></div>`;
}

// ---------------------------------------------------------------------------
// Pager
// ---------------------------------------------------------------------------

export function pagerHtml(meta) {
  if (!meta || !meta.totalPages || meta.totalPages <= 1) return '';
  return `<div class="pager">
    <button type="button" class="btn btn-secondary btn-sm" data-page="prev" ${meta.page <= 1 ? 'disabled' : ''}>${esc(t('common.prev'))}</button>
    <span class="pager-info">${esc(t('common.pageInfo', { page: digits(meta.page), total: digits(meta.totalPages) }))}</span>
    <button type="button" class="btn btn-secondary btn-sm" data-page="next" ${meta.page >= meta.totalPages ? 'disabled' : ''}>${esc(t('common.next'))}</button>
  </div>`;
}

export function wirePager(root, meta, onChange) {
  qsa('[data-page]', root).forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!meta) return;
      const next = btn.dataset.page === 'prev' ? meta.page - 1 : meta.page + 1;
      if (next >= 1 && next <= meta.totalPages) onChange(next);
    });
  });
}

// ---------------------------------------------------------------------------
// Toasts and form errors
// ---------------------------------------------------------------------------

export function toast(message, type = 'success') {
  const box = document.getElementById('toasts');
  if (!box || !message) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : 'success'}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(type === 'error' ? 'alert' : 'check', 18)}<span>${esc(message)}</span>`;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

export function errorMessage(err) {
  const code = err?.code;
  const key = `errors.${code}`;
  const translated = t(key);
  if (translated && translated !== key) return translated;
  return err?.message || t('common.somethingWrong');
}

export function formAlert(form, message) {
  if (!form) return;
  let box = form.querySelector('[data-form-alert]');
  if (!box) {
    box = document.createElement('div');
    box.dataset.formAlert = '';
    form.prepend(box);
  }
  if (!message) {
    box.hidden = true;
    box.textContent = '';
    box.className = '';
    return;
  }
  box.className = 'alert';
  box.hidden = false;
  box.textContent = message;
  box.style.marginBottom = '14px';
}

export function markField(form, name, message) {
  const input = form.querySelector(`[name="${name}"]`);
  if (!input) return false;
  const field = input.closest('.field');
  if (!field) return false;
  field.classList.add('has-error');
  if (message) {
    const note = document.createElement('div');
    note.className = 'field-error';
    note.textContent = message;
    field.appendChild(note);
  }
  return true;
}

export function clearErrors(form) {
  if (!form) return;
  qsa('.has-error', form).forEach((el) => el.classList.remove('has-error'));
  qsa('.field-error', form).forEach((el) => el.remove());
  formAlert(form, '');
}

// Show an API error inside a form (alert + field highlight) or as a toast.
export function showError(err, form) {
  console.error(err);
  if (!form) {
    toast(errorMessage(err), 'error');
    return;
  }
  clearErrors(form);
  if (err?.field && markField(form, err.field)) {
    formAlert(form, err.code === 'VALIDATION' ? t('errors.VALIDATION') : errorMessage(err));
    const input = form.querySelector(`[name="${err.field}"]`);
    if (input) input.focus();
  } else {
    formAlert(form, errorMessage(err));
  }
}

export function setBusy(btn, busy, busyText = '') {
  if (!btn) return;
  if (busy) {
    if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span><span>${esc(busyText)}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.label) {
      btn.innerHTML = btn.dataset.label;
      delete btn.dataset.label;
    }
  }
}

// ---------------------------------------------------------------------------
// Images and phones
// ---------------------------------------------------------------------------

let storageBase = '';

export function setStorageBase(base) {
  storageBase = base || '';
}

const CROP_IMAGES = ['tomato', 'cauliflower', 'potato', 'onion', 'cabbage'];

export function cropSlug(nameEn) {
  const slug = String(nameEn || '').toLowerCase();
  return CROP_IMAGES.includes(slug) ? slug : 'veggies';
}

export function imageUrl(path) {
  return path && storageBase ? `${storageBase}/${path}` : '';
}

export function listingImage(listing) {
  const crop = listing?.crops || {};
  const uploaded = imageUrl(listing?.image_path);
  return uploaded || `/assets/img/${cropSlug(crop.name_en)}.webp`;
}

export function listingFallback(listing) {
  return `/assets/img/${cropSlug(listing?.crops?.name_en)}.webp`;
}

export function imgTag(src, alt, cls = '', fallback = '/assets/img/veggies.webp') {
  return `<img src="${esc(src)}" alt="${esc(alt)}" class="${esc(cls)}" loading="lazy" onerror="this.onerror=null;this.src='${esc(fallback)}'">`;
}

// Normalise a Nepali phone number to the 977XXXXXXXXXX form used by wa.me.
export function dialDigits(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('00977')) d = d.slice(2);
  if (d.startsWith('977')) return d;
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `977${d}`;
  return d;
}

export function telLink(phone) {
  return `tel:+${dialDigits(phone)}`;
}

export function waLink(phone, text) {
  const number = dialDigits(phone);
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

// ---------------------------------------------------------------------------
// Image picker helper: shrink a chosen photo in the browser before upload.
// ---------------------------------------------------------------------------

export function compressImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
      reject(Object.assign(new Error('type'), { code: 'form.photoType' }));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const MAX_BYTES = 1400000; // stay below the 1.5 MB server limit
      let scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      let quality = 0.85;
      const canvas = document.createElement('canvas');
      let attempts = 0;
      const attempt = () => {
        attempts += 1;
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const bytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
        if (bytes > MAX_BYTES && scale > 0.35 && attempts < 12) {
          scale *= 0.8;
          attempt();
          return;
        }
        if (bytes > MAX_BYTES && quality > 0.45 && attempts < 12) {
          quality -= 0.1;
          attempt();
          return;
        }
        if (bytes > 1500000) {
          reject(Object.assign(new Error('large'), { code: 'form.photoTooLarge' }));
          return;
        }
        resolve(dataUrl);
      };
      attempt();
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(Object.assign(new Error('type'), { code: 'form.photoType' }));
    };
    img.src = objectUrl;
  });
}

// Fill a <select> with options: [{ value, label }].
export function optionsHtml(items, selected = '') {
  return items
    .map((item) => `<option value="${esc(item.value)}" ${String(item.value) === String(selected) ? 'selected' : ''}>${esc(item.label)}</option>`)
    .join('');
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0] || '';
  const second = parts.length > 1 ? parts[1][0] : '';
  return (first + second).toUpperCase();
}
