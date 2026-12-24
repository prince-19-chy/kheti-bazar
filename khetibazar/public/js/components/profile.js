// Shared profile settings form and market manager application form.
import { t, getLang, setLang } from '../language.js';
import { icon } from '../icons.js';
import { api, getSession, setSession, buildQuery } from '../api.js';
import { logout } from '../auth.js';
import {
  esc, fmtDate, roleLabel, initials, loadingHtml, optionsHtml, toast, showError, clearErrors,
  setBusy, requestBadge, emptyHtml
} from '../ui.js';

export async function mountProfile(root) {
  root.innerHTML = loadingHtml();
  let profile;
  let markets = [];
  try {
    const [p, m] = await Promise.all([api('/profile'), api('/markets', { auth: false })]);
    profile = p.data;
    markets = m.data || [];
    setSession({ ...getSession(), profile });
  } catch (err) {
    console.error(err);
    root.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    return;
  }
  const districts = [...new Set(markets.map((m) => m.district))].sort((a, b) => a.localeCompare(b));
  const lang = getLang();

  root.innerHTML = `<div class="profile-layout">
    <form class="box" data-profile-form novalidate>
      <div class="box-head"><h2>${esc(t('profile.title'))}</h2></div>
      <p class="muted small mb-16">${esc(t('profile.subtitle'))}</p>
      <div data-form-alert hidden></div>
      <div class="form-grid">
        <div class="field span-2">
          <label for="pf-name">${esc(t('profile.fullName'))} <span class="req">*</span></label>
          <input id="pf-name" name="full_name" class="input" type="text" required maxlength="120" value="${esc(profile.full_name || '')}">
        </div>
        <div class="field">
          <label for="pf-phone">${esc(t('profile.phone'))} <span class="req">*</span></label>
          <input id="pf-phone" name="phone" class="input" type="tel" required inputmode="tel" value="${esc(profile.phone || '')}" placeholder="98XXXXXXXX">
        </div>
        <div class="field">
          <label for="pf-email">${esc(t('profile.email'))}</label>
          <input id="pf-email" class="input" type="email" value="${esc(profile.email || '')}" readonly>
          <span class="hint">${esc(t('profile.emailHint'))}</span>
        </div>
        <div class="field">
          <label for="pf-district">${esc(t('profile.district'))} <span class="req">*</span></label>
          <input id="pf-district" name="district" class="input" type="text" required maxlength="80" list="pf-districts" value="${esc(profile.district || '')}">
          <datalist id="pf-districts">${districts.map((d) => `<option value="${esc(d)}"></option>`).join('')}</datalist>
        </div>
        <div class="field">
          <label for="pf-muni">${esc(t('profile.municipality'))} <span class="req">*</span></label>
          <input id="pf-muni" name="municipality" class="input" type="text" required maxlength="80" value="${esc(profile.municipality || '')}">
        </div>
        <div class="field">
          <label for="pf-lang">${esc(t('profile.language'))}</label>
          <select id="pf-lang" name="preferred_language" class="select">
            ${optionsHtml([{ value: 'ne', label: t('profile.languageNe') }, { value: 'en', label: t('profile.languageEn') }], profile.preferred_language || 'ne')}
          </select>
        </div>
      </div>
      <div class="form-actions">
        <button type="submit" class="btn btn-primary">${icon('check', 18)}<span>${esc(t('profile.save'))}</span></button>
      </div>
    </form>
    <aside class="box">
      <div class="row mb-16">
        <div class="avatar" aria-hidden="true">${esc(initials(profile.full_name))}</div>
        <div>
          <strong>${esc(profile.full_name || '')}</strong>
          <div>${esc(roleLabel(profile.role))}</div>
        </div>
      </div>
      <div class="kv">
        <div class="kv-row"><span>${esc(t('profile.email'))}</span><span>${esc(profile.email || '')}</span></div>
        <div class="kv-row"><span>${esc(t('profile.role'))}</span><span>${esc(roleLabel(profile.role))}</span></div>
        ${profile.district ? `<div class="kv-row"><span>${esc(t('profile.district'))}</span><span>${esc(profile.district)}</span></div>` : ''}
        <div class="kv-row"><span>${esc(t('profile.memberSince'))}</span><span>${esc(fmtDate(profile.created_at))}</span></div>
      </div>
      <button type="button" class="btn btn-danger btn-block mt-24" data-logout>${icon('logout', 18)}<span>${esc(t('profile.logout'))}</span></button>
    </aside>
  </div>`;

  const form = root.querySelector('[data-profile-form]');
  root.querySelector('[data-logout]').addEventListener('click', logout);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);
    const btn = form.querySelector('button[type="submit"]');
    const payload = {
      full_name: form.full_name.value.trim(),
      phone: form.phone.value.trim(),
      district: form.district.value.trim(),
      municipality: form.municipality.value.trim(),
      preferred_language: form.preferred_language.value
    };
    if (!payload.full_name || payload.full_name.length < 2) return showError({ code: 'VALIDATION', field: 'full_name', message: 'full_name is required' }, form);
    if (!payload.phone) return showError({ code: 'VALIDATION', field: 'phone', message: 'phone is required' }, form);
    if (!payload.district || payload.district.length < 2) return showError({ code: 'VALIDATION', field: 'district', message: 'district is required' }, form);
    if (!payload.municipality || payload.municipality.length < 2) return showError({ code: 'VALIDATION', field: 'municipality', message: 'municipality is required' }, form);

    setBusy(btn, true, t('common.loading'));
    try {
      const res = await api('/profile', { method: 'PUT', body: payload });
      setSession({ ...getSession(), profile: res.data });
      if (payload.preferred_language !== lang) {
        setLang(payload.preferred_language);
        return;
      }
      toast(t('profile.saved'));
      mountProfile(root);
    } catch (err) {
      showError(err, form);
    } finally {
      setBusy(btn, false);
    }
  });
}

export async function mountManagerApply(root, profile) {
  root.innerHTML = loadingHtml();
  if (!['farmer', 'buyer'].includes(profile.role)) {
    root.innerHTML = `<div class="note">${icon('info', 20)}<div>${esc(t('apply.thanks'))}</div></div>`;
    return;
  }
  let requests = [];
  let markets = [];
  try {
    const [r, m] = await Promise.all([api('/manager-requests/mine'), api('/markets', { auth: false })]);
    requests = r.data || [];
    markets = m.data || [];
  } catch (err) {
    console.error(err);
    root.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    return;
  }
  const pending = requests.find((r) => r.status === 'pending');
  const latest = requests[0];

  const history = requests.length
    ? `<div class="list mt-16">${requests.map((r) => `<div class="list-item">
        <div class="list-main">
          <div class="list-title">${esc(t('apply.current'))}</div>
          <div class="list-sub"><span>${icon('calendar', 14)}${esc(fmtDate(r.created_at))}</span></div>
        </div>
        <div class="list-side">${requestBadge(r.status)}</div>
      </div>`).join('')}</div>`
    : '';

  root.innerHTML = `<div class="box">
    <div class="box-head"><h2>${esc(t('apply.title'))}</h2></div>
    <p class="muted mb-16">${esc(t('apply.text'))}</p>
    ${pending
      ? `<div class="note note-gold">${icon('clock', 20)}<div>${esc(t('apply.pendingHint'))}</div></div>`
      : `${latest?.status === 'rejected' ? `<div class="note note-gold mb-16">${icon('info', 20)}<div>${esc(t('apply.rejectedHint'))}</div></div>` : ''}
        <form data-apply-form novalidate>
          <div data-form-alert hidden></div>
          <div class="form-grid">
            <div class="field span-2">
              <label for="ap-market">${esc(t('apply.market'))} <span class="opt">(${esc(t('common.optional'))})</span></label>
              <select id="ap-market" name="market_id" class="select">
                ${optionsHtml([{ value: '', label: t('apply.marketPlaceholder') }, ...markets.map((m) => ({ value: m.id, label: `${m.name} — ${m.district}` }))], latest?.market_id || '')}
              </select>
            </div>
            <div class="field span-2">
              <label for="ap-note">${esc(t('apply.note'))}</label>
              <textarea id="ap-note" name="note" class="textarea" maxlength="500" placeholder="${esc(t('apply.notePlaceholder'))}"></textarea>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${icon('shield', 18)}<span>${esc(t('apply.submit'))}</span></button>
          </div>
        </form>`}
    ${history}
  </div>`;

  const form = root.querySelector('[data-apply-form]');
  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(form);
      const btn = form.querySelector('button[type="submit"]');
      const payload = {};
      if (form.market_id.value) payload.market_id = form.market_id.value;
      if (form.note.value.trim()) payload.note = form.note.value.trim();
      setBusy(btn, true, t('common.loading'));
      try {
        await api('/manager-requests', { method: 'POST', body: payload });
        toast(t('apply.sent'));
        mountManagerApply(root, profile);
      } catch (err) {
        showError(err, form);
      } finally {
        setBusy(btn, false);
      }
    });
  }
}
