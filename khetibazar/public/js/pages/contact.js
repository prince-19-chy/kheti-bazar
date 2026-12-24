// Contact page: sends a message to the admin team through POST /api/contact.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import {
  esc, clearErrors, showError, setBusy, formAlert, loadingHtml
} from '../ui.js';

export default async function contact(main) {
  main.innerHTML = `<div class="wrap">
    <div class="page-head">
      <a class="breadcrumb" href="/">${icon('home', 16)}<span>${t('nav.home')}</span></a>
      <h1>${t('contact.title')}</h1>
      <p>${t('contact.subtitle')}</p>
    </div>
    <section class="tab-panel">
      <div class="dash-grid">
        <div class="box" data-contact-body>${loadingHtml()}</div>
        <aside class="box">
          <h2>${icon('info', 20)} ${esc(t('contact.helpTitle'))}</h2>
          <div class="stack">
            <p class="small">${icon('flag', 16)} ${esc(t('contact.reportTip'))} <a href="/pages/marketplace.html">${esc(t('contact.reportLink'))}</a></p>
            <p class="small">${icon('user', 16)} ${esc(t('contact.accountTip'))}</p>
            <p class="small">${icon('chart', 16)} ${esc(t('contact.pricesTip'))}</p>
          </div>
        </aside>
      </div>
    </section>
  </div>`;

  const body = main.querySelector('[data-contact-body]');
  body.innerHTML = `
    <div class="box-head"><h2>${esc(t('contact.formTitle'))}</h2></div>
    <form data-contact-form novalidate>
      <div data-form-alert hidden></div>
      <div class="form-grid">
        <div class="field">
          <label for="ct-name">${esc(t('contact.name'))} <span class="req">*</span></label>
          <input id="ct-name" name="name" class="input" type="text" required maxlength="120" autocomplete="name">
        </div>
        <div class="field">
          <label for="ct-email">${esc(t('contact.email'))} <span class="req">*</span></label>
          <input id="ct-email" name="email" class="input" type="email" required maxlength="254" autocomplete="email">
        </div>
        <div class="field">
          <label for="ct-phone">${esc(t('contact.phone'))}</label>
          <input id="ct-phone" name="phone" class="input" type="tel" inputmode="tel" autocomplete="tel" placeholder="98XXXXXXXX">
        </div>
        <div class="field">
          <label for="ct-subject">${esc(t('contact.subject'))} <span class="req">*</span></label>
          <input id="ct-subject" name="subject" class="input" type="text" required maxlength="120" placeholder="${esc(t('contact.subjectPlaceholder'))}">
        </div>
        <div class="field span-2">
          <label for="ct-message">${esc(t('contact.message'))} <span class="req">*</span></label>
          <textarea id="ct-message" name="message" class="textarea" required maxlength="2000" placeholder="${esc(t('contact.messagePlaceholder'))}"></textarea>
        </div>
      </div>
      <div class="form-actions">
        <button type="submit" class="btn btn-primary">${icon('mail', 18)}<span>${esc(t('contact.send'))}</span></button>
      </div>
    </form>`;

  const form = body.querySelector('[data-contact-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);
    const payload = {
      name: form.elements.namedItem('name').value.trim(),
      email: form.email.value.trim(),
      subject: form.subject.value.trim(),
      message: form.message.value.trim()
    };
    const phone = form.phone.value.trim();
    if (phone) payload.phone = phone;
    if (!payload.name) return showError({ code: 'VALIDATION', field: 'name', message: 'name is required' }, form);
    if (!payload.email) return showError({ code: 'VALIDATION', field: 'email', message: 'email is required' }, form);
    if (!payload.subject) return showError({ code: 'VALIDATION', field: 'subject', message: 'subject is required' }, form);
    if (!payload.message) return showError({ code: 'VALIDATION', field: 'message', message: 'message is required' }, form);

    const btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true, t('contact.sending'));
    try {
      await api('/contact', { method: 'POST', body: payload });
      body.innerHTML = `<div class="note">
          ${icon('check', 22)}
          <div>
            <strong>${esc(t('contact.successTitle'))}</strong>
            <p class="mt-8">${esc(t('contact.successText'))}</p>
            <button type="button" class="btn btn-secondary btn-sm mt-16" data-again>${esc(t('contact.another'))}</button>
          </div>
        </div>`;
      body.querySelector('[data-again]').addEventListener('click', () => contact(main));
    } catch (err) {
      formAlert(form, '');
      showError(err, form);
    } finally {
      setBusy(btn, false);
    }
  });
}
