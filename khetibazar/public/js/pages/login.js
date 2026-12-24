// Login page.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { login, currentProfile, roleHome, safeNext } from '../auth.js';
import { esc, clearErrors, showError, setBusy } from '../ui.js';

export default async function loginPage(main) {
  const existing = currentProfile();
  if (existing) {
    window.location.replace(roleHome(existing.role));
    return;
  }
  const next = safeNext(new URLSearchParams(window.location.search).get('next'));

  main.innerHTML = `<div class="wrap auth-page">
    <div class="auth-wrap">
      <div class="auth-card">
        <span class="eyebrow">${esc(t('auth.loginTitle'))}</span>
        <h1>${esc(t('auth.loginTitle'))}</h1>
        <p class="lead muted">${esc(t('auth.loginSubtitle'))}</p>
        <form data-login novalidate>
          <div data-form-alert hidden></div>
          <div class="stack">
            <div class="field">
              <label for="lg-email">${esc(t('auth.email'))} <span class="req">*</span></label>
              <input id="lg-email" name="email" class="input" type="email" autocomplete="email" required placeholder="${esc(t('auth.emailPlaceholder'))}">
            </div>
            <div class="field">
              <label for="lg-pass">${esc(t('auth.password'))} <span class="req">*</span></label>
              <input id="lg-pass" name="password" class="input" type="password" autocomplete="current-password" required placeholder="${esc(t('auth.passwordPlaceholder'))}">
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('logout', 20)}<span>${esc(t('auth.loginButton'))}</span></button>
          </div>
        </form>
        <p class="auth-switch">${esc(t('auth.noAccount'))} <a href="/pages/register.html${next ? `?next=${encodeURIComponent(next)}` : ''}">${esc(t('auth.registerLink'))}</a></p>
      </div>
      <aside class="auth-aside">
        <span class="eyebrow">${esc(t('brand.name'))}</span>
        <h2>${esc(t('auth.loginAsideTitle'))}</h2>
        <div class="auth-points">
          <div class="auth-point"><span class="auth-point-icon">${icon('sprout', 20)}</span><div><strong>${esc(t('role.farmer'))}</strong><span>${esc(t('auth.loginPoint1'))}</span></div></div>
          <div class="auth-point"><span class="auth-point-icon">${icon('cart', 20)}</span><div><strong>${esc(t('auth.roleBuyer'))}</strong><span>${esc(t('auth.loginPoint2'))}</span></div></div>
          <div class="auth-point"><span class="auth-point-icon">${icon('store', 20)}</span><div><strong>${esc(t('role.market_manager'))}</strong><span>${esc(t('auth.loginPoint3'))}</span></div></div>
        </div>
        <img class="mt-24" src="/assets/img/veggies.webp" alt="" style="border-radius:22px;width:100%;max-height:210px;object-fit:cover">
      </aside>
    </div>
  </div>`;

  const form = main.querySelector('[data-login]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email) return showError({ code: 'VALIDATION', field: 'email', message: 'email is required' }, form);
    if (!password) return showError({ code: 'VALIDATION', field: 'password', message: 'password is required' }, form);

    const btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true, t('auth.loggingIn'));
    try {
      const profile = await login(email, password);
      window.location.href = next || roleHome(profile.role);
    } catch (err) {
      showError(err, form);
      setBusy(btn, false);
    }
  });
}
