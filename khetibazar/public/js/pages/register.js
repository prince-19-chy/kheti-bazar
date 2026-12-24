// Registration page: farmer or buyer account (staff roles are never self-assigned).
import { t, getLang } from '../language.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { register, currentProfile, roleHome } from '../auth.js';
import { esc, clearErrors, showError, setBusy } from '../ui.js';

export default async function registerPage(main) {
  const existing = currentProfile();
  if (existing) {
    window.location.replace(roleHome(existing.role));
    return;
  }
  const params = new URLSearchParams(window.location.search);
  const initialRole = params.get('role') === 'buyer' ? 'buyer' : 'farmer';

  main.innerHTML = `<div class="wrap auth-page">
    <div class="auth-wrap">
      <div class="auth-card">
        <span class="eyebrow">${esc(t('auth.registerTitle'))}</span>
        <h1>${esc(t('auth.registerTitle'))}</h1>
        <p class="lead muted">${esc(t('auth.registerSubtitle'))}</p>
        <form data-register novalidate>
          <div data-form-alert hidden></div>
          <span class="field-label">${esc(t('auth.roleQuestion'))}</span>
          <div class="role-picker mt-8 mb-24">
            <label class="role-option">
              <input type="radio" name="role" value="farmer" ${initialRole === 'farmer' ? 'checked' : ''}>
              <span class="role-card"><span class="icon-box">${icon('sprout', 20)}</span><span><strong>${esc(t('auth.roleFarmer'))}</strong><small>${esc(t('auth.roleFarmerHint'))}</small></span></span>
            </label>
            <label class="role-option">
              <input type="radio" name="role" value="buyer" ${initialRole === 'buyer' ? 'checked' : ''}>
              <span class="role-card"><span class="icon-box">${icon('cart', 20)}</span><span><strong>${esc(t('auth.roleBuyer'))}</strong><small>${esc(t('auth.roleBuyerHint'))}</small></span></span>
            </label>
          </div>
          <div class="form-grid">
            <div class="field span-2">
              <label for="rg-name">${esc(t('auth.fullName'))} <span class="req">*</span></label>
              <input id="rg-name" name="full_name" class="input" type="text" required minlength="2" maxlength="120" autocomplete="name" placeholder="${esc(t('auth.fullNamePlaceholder'))}">
            </div>
            <div class="field">
              <label for="rg-phone">${esc(t('auth.phone'))} <span class="req">*</span></label>
              <input id="rg-phone" name="phone" class="input" type="tel" inputmode="tel" required autocomplete="tel" placeholder="${esc(t('auth.phonePlaceholder'))}">
              <span class="hint">${esc(t('auth.phoneHint'))}</span>
            </div>
            <div class="field">
              <label for="rg-email">${esc(t('auth.email'))} <span class="req">*</span></label>
              <input id="rg-email" name="email" class="input" type="email" required autocomplete="email" placeholder="${esc(t('auth.emailPlaceholder'))}">
            </div>
            <div class="field">
              <label for="rg-district">${esc(t('auth.district'))} <span class="req">*</span></label>
              <input id="rg-district" name="district" class="input" type="text" required maxlength="80" list="rg-districts" placeholder="${esc(t('auth.districtPlaceholder'))}">
              <datalist id="rg-districts" data-districts></datalist>
            </div>
            <div class="field">
              <label for="rg-muni">${esc(t('auth.municipality'))} <span class="req">*</span></label>
              <input id="rg-muni" name="municipality" class="input" type="text" required maxlength="80" placeholder="${esc(t('auth.municipalityPlaceholder'))}">
            </div>
            <div class="field span-2">
              <label for="rg-pass">${esc(t('auth.password'))} <span class="req">*</span></label>
              <input id="rg-pass" name="password" class="input" type="password" required minlength="8" maxlength="72" autocomplete="new-password">
              <span class="hint">${esc(t('auth.passwordHint'))}</span>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('user', 20)}<span>${esc(t('auth.submitRegister'))}</span></button>
          </div>
          <p class="small muted mt-16">${esc(t('auth.registerNote'))}</p>
        </form>
        <p class="auth-switch">${esc(t('auth.haveAccount'))} <a href="/pages/login.html">${esc(t('nav.login'))}</a></p>
      </div>
      <aside class="auth-aside">
        <span class="eyebrow">${esc(t('brand.name'))}</span>
        <h2>${esc(t('brand.tagline'))}</h2>
        <div class="auth-points">
          <div class="auth-point"><span class="auth-point-icon">${icon('sell', 20)}</span><div><strong>${esc(t('home.step2Title'))}</strong><span>${esc(t('auth.registerPoint1'))}</span></div></div>
          <div class="auth-point"><span class="auth-point-icon">${icon('whatsapp', 20)}</span><div><strong>${esc(t('home.step3Title'))}</strong><span>${esc(t('auth.registerPoint2'))}</span></div></div>
          <div class="auth-point"><span class="auth-point-icon">${icon('chart', 20)}</span><div><strong>${esc(t('home.previewTitle'))}</strong><span>${esc(t('auth.registerPoint3'))}</span></div></div>
        </div>
        <img class="mt-24" src="/assets/img/tomato.webp" alt="" style="border-radius:22px;width:100%;max-height:210px;object-fit:cover">
      </aside>
    </div>
  </div>`;

  // Fill district suggestions from the public market list (best effort).
  api('/markets', { auth: false }).then((res) => {
    const list = main.querySelector('[data-districts]');
    if (!list) return;
    const districts = [...new Set((res.data || []).map((m) => m.district))].sort((a, b) => a.localeCompare(b));
    list.innerHTML = districts.map((d) => `<option value="${esc(d)}"></option>`).join('');
  }).catch(() => {});

  const form = main.querySelector('[data-register]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);
    const roleChecked = form.querySelector('input[name="role"]:checked');
    const payload = {
      full_name: form.full_name.value.trim(),
      email: form.email.value.trim(),
      password: form.password.value,
      phone: form.phone.value.trim(),
      district: form.district.value.trim(),
      municipality: form.municipality.value.trim(),
      role: roleChecked ? roleChecked.value : 'farmer',
      preferred_language: getLang()
    };
    if (!payload.full_name) return showError({ code: 'VALIDATION', field: 'full_name', message: 'full_name is required' }, form);
    if (!payload.phone) return showError({ code: 'VALIDATION', field: 'phone', message: 'phone is required' }, form);
    if (!payload.email) return showError({ code: 'VALIDATION', field: 'email', message: 'email is required' }, form);
    if (!payload.district) return showError({ code: 'VALIDATION', field: 'district', message: 'district is required' }, form);
    if (!payload.municipality) return showError({ code: 'VALIDATION', field: 'municipality', message: 'municipality is required' }, form);
    if (payload.password.length < 8) return showError({ code: 'WEAK_PASSWORD' }, form);

    const btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true, t('auth.creating'));
    try {
      const data = await register(payload);
      if (data.session && data.profile) {
        window.location.href = roleHome(data.profile.role);
        return;
      }
      // Email confirmation is enabled on the Supabase project.
      const card = form.closest('.auth-card');
      card.innerHTML = `<span class="eyebrow">${esc(t('auth.registerTitle'))}</span>
        <h1>${esc(t('auth.confirmEmailTitle'))}</h1>
        <div class="note mt-16">${icon('mail', 22)}<div><p>${esc(t('auth.confirmEmailText', { email: data.email || payload.email }))}</p></div></div>
        <div class="form-actions"><a class="btn btn-primary" href="/pages/login.html">${esc(t('auth.goLogin'))}</a></div>`;
    } catch (err) {
      showError(err, form);
      setBusy(btn, false);
    }
  });
}
