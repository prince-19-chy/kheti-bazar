// Product detail page: full listing, direct contact, buyer enquiry and report.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { currentProfile } from '../auth.js';
import {
  esc, fmtPrice, fmtQty, fmtDate, unitLabel, cropName, listingImage, listingFallback, imgTag,
  telLink, waLink, loadingHtml, emptyHtml, clearErrors, showError, setBusy, toast
} from '../ui.js';

const LOGIN_URL = () => `/pages/login.html?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;

function notFound(main) {
  main.innerHTML = `<div class="wrap">
    <div class="section-tight">${emptyHtml({
      title: t('product.notFoundTitle'),
      text: t('product.notFoundText'),
      iconName: 'cart',
      cta: `<a class="btn btn-primary" href="/pages/marketplace.html">${esc(t('product.browseOthers'))}</a>`
    })}</div>
  </div>`;
}

function renderEnquiry(host, listing, profile) {
  if (!profile) {
    host.innerHTML = `<div class="enquiry-form">
      <div class="note note-neutral">
        ${icon('info', 20)}
        <div>
          <strong>${esc(t('product.pendingTitle'))}</strong>
          <p class="mt-8">${esc(t('product.pendingText'))}</p>
          <a class="btn btn-secondary btn-sm mt-16" href="${LOGIN_URL()}">${esc(t('product.loginButton'))}</a>
        </div>
      </div>
    </div>`;
    return;
  }
  if (profile.role !== 'buyer') {
    host.innerHTML = `<div class="enquiry-form"><p class="small muted">${esc(t('product.notBuyer'))}</p></div>`;
    return;
  }

  host.innerHTML = `<div class="enquiry-form">
    <h2>${esc(t('product.enquiryTitle'))}</h2>
    <p class="small muted mt-8 mb-16">${esc(t('product.enquiryText'))}</p>
    <form data-enquiry-form novalidate>
      <div data-form-alert hidden></div>
      <div class="form-grid">
        <div class="field">
          <label for="eq-name">${esc(t('product.enquiryName'))} <span class="req">*</span></label>
          <input id="eq-name" name="buyer_name" class="input" type="text" required maxlength="120" value="${esc(profile.full_name || '')}" autocomplete="name">
        </div>
        <div class="field">
          <label for="eq-phone">${esc(t('product.enquiryPhone'))} <span class="req">*</span></label>
          <input id="eq-phone" name="contact_phone" class="input" type="tel" inputmode="tel" required value="${esc(profile.phone || '')}" autocomplete="tel">
        </div>
        <div class="field">
          <label for="eq-qty">${esc(t('product.enquiryQty'))} <span class="req">*</span> <span class="opt">(${esc(unitLabel(listing.unit))})</span></label>
          <input id="eq-qty" name="required_quantity" class="input" type="number" min="0.01" step="0.01" inputmode="decimal" required>
        </div>
        <div class="field span-2">
          <label for="eq-msg">${esc(t('product.enquiryMessage'))}</label>
          <textarea id="eq-msg" name="message" class="textarea" maxlength="1000" placeholder="${esc(t('product.enquiryMessagePlaceholder'))}"></textarea>
        </div>
      </div>
      <div class="form-actions">
        <button type="submit" class="btn btn-primary">${icon('mail', 18)}<span>${esc(t('product.enquirySubmit'))}</span></button>
      </div>
    </form>
  </div>`;

  const form = host.querySelector('[data-enquiry-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);
    const qty = Number(form.required_quantity.value);
    if (!form.buyer_name.value.trim()) return showError({ code: 'VALIDATION', field: 'buyer_name', message: 'buyer_name is required' }, form);
    if (!form.contact_phone.value.trim()) return showError({ code: 'VALIDATION', field: 'contact_phone', message: 'contact_phone is required' }, form);
    if (!Number.isFinite(qty) || qty <= 0) return showError({ code: 'VALIDATION', field: 'required_quantity', message: 'required_quantity must be more than 0' }, form);
    const payload = {
      listing_id: listing.id,
      buyer_name: form.buyer_name.value.trim(),
      contact_phone: form.contact_phone.value.trim(),
      required_quantity: qty
    };
    const message = form.message.value.trim();
    if (message) payload.message = message;

    const btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true, t('common.loading'));
    try {
      await api('/enquiries', { method: 'POST', body: payload });
      host.innerHTML = `<div class="enquiry-form">
        <div class="note">
          ${icon('check', 22)}
          <div>
            <strong>${esc(t('product.enquirySent'))}</strong>
            <p class="mt-8">${esc(t('product.enquirySentText'))}</p>
            <a class="btn btn-secondary btn-sm mt-16" href="/pages/buyer.html#enquiries">${esc(t('product.enquiryView'))}</a>
          </div>
        </div>
      </div>`;
    } catch (err) {
      showError(err, form);
      setBusy(btn, false);
    }
  });
}

function renderReport(host, listing, profile) {
  if (!profile) {
    host.innerHTML = `<p class="small muted mt-8">${esc(t('product.reportLogin'))} <a href="${LOGIN_URL()}">${esc(t('product.loginButton'))}</a></p>`;
    return;
  }
  host.innerHTML = `<form class="report-form" data-report-form novalidate>
      <div data-form-alert hidden></div>
      <div class="field">
        <label for="rp-reason">${esc(t('product.reportTitle'))} <span class="req">*</span></label>
        <select id="rp-reason" name="reason" class="select" required>
          <option value="fake_listing">${esc(t('reason.fake_listing'))}</option>
          <option value="wrong_price">${esc(t('reason.wrong_price'))}</option>
          <option value="spam">${esc(t('reason.spam'))}</option>
          <option value="abuse">${esc(t('reason.abuse'))}</option>
          <option value="other">${esc(t('reason.other'))}</option>
        </select>
      </div>
      <div class="field">
        <label for="rp-desc">${esc(t('product.reportDetails'))}</label>
        <textarea id="rp-desc" name="description" class="textarea" maxlength="1000" style="min-height:84px"></textarea>
      </div>
      <button type="submit" class="btn btn-secondary btn-sm">${icon('flag', 16)}<span>${esc(t('product.reportSubmit'))}</span></button>
    </form>`;

  const form = host.querySelector('[data-report-form]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);
    const payload = { listing_id: listing.id, reason: form.reason.value };
    const description = form.description.value.trim();
    if (description) payload.description = description;
    const btn = form.querySelector('button[type="submit"]');
    setBusy(btn, true, t('common.loading'));
    try {
      await api('/reports', { method: 'POST', body: payload });
      const details = host.closest('details');
      if (details) details.open = false;
      host.innerHTML = `<div class="note mt-8">${icon('check', 20)}<div>${esc(t('product.reportSent'))}</div></div>`;
      toast(t('product.reportSent'));
    } catch (err) {
      showError(err, form);
      setBusy(btn, false);
    }
  });
}

export default async function product(main) {
  const id = new URLSearchParams(window.location.search).get('id') || '';
  main.innerHTML = `<div class="wrap">${loadingHtml()}</div>`;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return notFound(main);

  let listing;
  try {
    listing = (await api(`/listings/${id}`, { auth: false })).data;
  } catch (err) {
    console.error(err);
    return notFound(main);
  }
  if (!listing) return notFound(main);

  const profile = currentProfile();
  const crop = listing.crops || {};
  const waText = t('product.whatsappMessage', { name: listing.seller_name || '', title: listing.title || '' });
  const hasPrice = listing.expected_price !== null && listing.expected_price !== undefined;

  main.innerHTML = `<div class="wrap">
    <div class="page-head">
      <a class="breadcrumb" href="/pages/marketplace.html">${icon('arrow', 16)}<span>${esc(t('product.back'))}</span></a>
    </div>
    <div class="product-layout">
      <div class="product-gallery">
        ${imgTag(listingImage(listing), cropName(crop) || listing.title || '', '', listingFallback(listing))}
      </div>
      <div class="product-info">
        <span class="badge badge-gold badge-lg">${esc(cropName(crop))}</span>
        <h1>${esc(listing.title)}</h1>
        <div class="row mt-8 muted">
          ${icon('pin', 18)}
          <span>${esc(listing.municipality)}, ${esc(listing.district)}${listing.location_details ? ` — ${esc(listing.location_details)}` : ''}</span>
        </div>
        <div class="product-price mt-16" style="font-size:1.5rem">
          ${hasPrice
            ? `${fmtPrice(listing.expected_price)}<small> / ${esc(unitLabel(listing.price_unit || listing.unit))}</small>`
            : `<span class="muted" style="font-size:1rem">${esc(t('product.noPrice'))}</span>`}
        </div>
        <div class="facts">
          <div class="fact-box">
            <div class="fact-label">${icon('sprout', 14)}${esc(t('product.quantity'))}</div>
            <div class="fact-value">${fmtQty(listing.quantity)} ${esc(unitLabel(listing.unit))}</div>
          </div>
          <div class="fact-box">
            <div class="fact-label">${icon('rupee', 14)}${esc(t('product.expectedPrice'))}</div>
            <div class="fact-value">${hasPrice ? `${fmtPrice(listing.expected_price)}<small> / ${esc(unitLabel(listing.price_unit || listing.unit))}</small>` : esc(t('product.noPrice'))}</div>
          </div>
          <div class="fact-box">
            <div class="fact-label">${icon('calendar', 14)}${esc(t('product.posted'))}</div>
            <div class="fact-value">${esc(fmtDate(listing.created_at))}</div>
          </div>
          <div class="fact-box">
            <div class="fact-label">${icon('clock', 14)}${esc(t('product.harvestDate'))}</div>
            <div class="fact-value">${listing.harvest_date ? esc(fmtDate(listing.harvest_date)) : '—'}</div>
          </div>
        </div>
        ${listing.description ? `<div class="detail-section"><h2>${esc(t('product.description'))}</h2><p style="white-space:pre-line">${esc(listing.description)}</p></div>` : ''}
        <div class="contact-box">
          <h2>${esc(t('product.contactTitle'))}</h2>
          <p class="small muted mt-8">${esc(t('product.contactText'))}</p>
          <div class="row mt-8 small">
            ${icon('user', 16)}
            <span>${esc(t('product.seller'))}: <strong>${esc(listing.seller_name || '')}</strong></span>
          </div>
          <div class="contact-actions">
            <a class="btn btn-primary" href="${esc(telLink(listing.contact_phone))}">${icon('phone', 18)}<span>${esc(t('product.callNow'))}</span></a>
            <a class="btn btn-wa" href="${esc(waLink(listing.contact_phone, waText))}" target="_blank" rel="noopener">${icon('whatsapp', 18)}<span>${esc(t('product.whatsapp'))}</span></a>
          </div>
          <div data-enquiry></div>
          <details class="report-toggle">
            <summary>${icon('flag', 16)}<span>${esc(t('product.report'))}</span></summary>
            <div data-report></div>
          </details>
        </div>
      </div>
    </div>
  </div>`;

  renderEnquiry(main.querySelector('[data-enquiry]'), listing, profile);
  renderReport(main.querySelector('[data-report]'), listing, profile);
}
