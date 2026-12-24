// Farmer dashboard: overview, my listings, add/edit listing with photo, enquiries, prices, profile.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api, buildQuery } from '../api.js';
import { requireRole, logout } from '../auth.js';
import {
  esc, fmtPrice, fmtQty, fmtDate, unitLabel, cropName, cropSlug, listingImage, listingFallback, imgTag,
  telLink, waLink, loadingHtml, emptyHtml, demoBanner, listingBadge, enquiryBadge, optionsHtml, toast,
  showError, clearErrors, formAlert, setBusy, compressImage, imageUrl, todayIso, digits, qs, qsa
} from '../ui.js';
import { mountPriceCompare } from '../components/priceCompare.js';
import { mountProfile, mountManagerApply } from '../components/profile.js';

const TABS = [
  ['overview', 'farmer.tabOverview', 'activity'],
  ['listings', 'farmer.tabListings', 'list'],
  ['add', 'farmer.tabAdd', 'plus'],
  ['enquiries', 'farmer.tabEnquiries', 'mail'],
  ['prices', 'farmer.tabPrices', 'chart'],
  ['profile', 'farmer.tabProfile', 'user']
];
const UNITS = ['kg', 'quintal', 'ton', 'crate', 'piece', 'dozen'];
const ENQUIRY_NEXT = ['contacted', 'accepted', 'rejected', 'closed'];

function statTile(label, value, cls = '', iconName = '') {
  return `<div class="stat-tile ${cls}"><div class="stat-label">${iconName ? icon(iconName, 16) : ''}<span>${esc(label)}</span></div><div class="stat-value">${value}</div></div>`;
}

export default async function farmer(main) {
  const profile = await requireRole('farmer');
  if (!profile) return;

  let editing = null;
  let listingsStatus = '';
  let enquiryStatus = '';

  main.innerHTML = `<div class="wrap">
    <div class="dash-head">
      <div>
        <span class="eyebrow">${esc(t('role.farmer'))}</span>
        <h1>${esc(t('farmer.welcome', { name: profile.full_name || '' }))}</h1>
        <p>${esc(t('farmer.welcomeText'))}</p>
      </div>
      <button type="button" class="btn btn-secondary" data-logout>${icon('logout', 18)}<span>${esc(t('dash.logout'))}</span></button>
    </div>
    <nav class="tabs" role="tablist" aria-label="${esc(t('role.farmer'))}">
      ${TABS.map(([id, key, ic]) => `<button type="button" class="tab" role="tab" data-tab="${id}" aria-selected="false">${icon(ic, 18)}<span>${esc(t(key))}</span></button>`).join('')}
    </nav>
    <section class="tab-panel" data-panel></section>
  </div>`;

  const tabsBox = main.querySelector('.tabs');
  const panel = main.querySelector('[data-panel]');
  main.querySelector('[data-logout]').addEventListener('click', logout);

  function go(name) {
    if (window.location.hash.slice(1) === name) show(name);
    else window.location.hash = name;
  }

  tabsBox.addEventListener('click', (event) => {
    const btn = event.target.closest('.tab');
    if (!btn) return;
    if (btn.dataset.tab === 'add') editing = null;
    go(btn.dataset.tab);
  });

  // -------------------------------------------------------------------------
  // Overview
  // -------------------------------------------------------------------------
  async function renderOverview() {
    const [listRes, enqRes] = await Promise.all([
      api('/listings/mine?pageSize=50'),
      api('/enquiries?pageSize=50')
    ]);
    const listings = listRes.data || [];
    const enquiries = enqRes.data || [];
    const active = listings.filter((l) => l.status === 'active' && new Date(l.expires_at) > new Date()).length;
    const sold = listings.filter((l) => l.status === 'sold').length;
    const pending = enquiries.filter((e) => e.status === 'pending').length;
    const recent = enquiries.slice(0, 3);

    panel.innerHTML = `
      <div class="stat-grid">
        ${statTile(t('farmer.statActive'), digits(active), 'green', 'sprout')}
        ${statTile(t('farmer.statSold'), digits(sold), '', 'check')}
        ${statTile(t('farmer.statEnquiries'), digits(pending), 'gold', 'mail')}
        ${statTile(t('farmer.statTotalEnquiries'), digits(enquiries.length), '', 'list')}
      </div>
      <div class="dash-grid mt-24">
        <div class="box">
          <div class="box-head"><h2>${esc(t('dash.quickActions'))}</h2></div>
          <div class="quick-actions">
            <a class="quick-action" href="#add" data-goto="add"><span class="icon-box">${icon('plus', 20)}</span><span>${esc(t('farmer.quickAdd'))}</span></a>
            <a class="quick-action" href="#enquiries"><span class="icon-box">${icon('mail', 20)}</span><span>${esc(t('farmer.quickEnquiries'))}</span></a>
            <a class="quick-action" href="/pages/prices.html"><span class="icon-box">${icon('chart', 20)}</span><span>${esc(t('farmer.quickPrices'))}</span></a>
            <a class="quick-action" href="#listings"><span class="icon-box">${icon('list', 20)}</span><span>${esc(t('farmer.quickListings'))}</span></a>
          </div>
        </div>
        <div class="box">
          <div class="box-head"><h2>${esc(t('farmer.tabEnquiries'))}</h2><a class="link-arrow" href="#enquiries">${esc(t('common.viewAll'))}${icon('arrow', 16)}</a></div>
          ${recent.length ? `<div class="list">${recent.map((e) => `<div class="list-item">
              <div class="list-main">
                <div class="list-title">${esc(e.buyer_name)}</div>
                <div class="list-sub"><span>${icon('tag', 14)}${esc(e.product_listings?.title || '')}</span><span>${icon('sprout', 14)}${fmtQty(e.required_quantity)} ${esc(unitLabel(e.product_listings?.unit || ''))}</span></div>
              </div>
              <div class="list-side">${enquiryBadge(e.status)}</div>
            </div>`).join('')}</div>`
            : `<p class="muted small">${esc(t('farmer.noEnquiries'))}</p>`}
        </div>
      </div>
      <div class="box mt-24">
        <div class="box-head"><h2>${esc(t('farmer.tabListings'))}</h2><a class="link-arrow" href="#listings">${esc(t('common.viewAll'))}${icon('arrow', 16)}</a></div>
        ${listings.length ? `<div class="list">${listings.slice(0, 4).map(listingRow).join('')}</div>`
          : `<div class="empty-state"><div class="empty-icon">${icon('sprout', 28)}</div><h3>${esc(t('farmer.noListings'))}</h3><p>${esc(t('farmer.noListingsText'))}</p><a class="btn btn-primary" href="#add" data-goto="add">${esc(t('farmer.quickAdd'))}</a></div>`}
      </div>`;
  }

  // -------------------------------------------------------------------------
  // My listings
  // -------------------------------------------------------------------------
  function listingRow(l) {
    const crop = l.crops || {};
    return `<article class="list-item">
      <a href="/pages/product.html?id=${encodeURIComponent(l.id)}" target="_blank" rel="noopener" aria-label="${esc(l.title)}">
        ${imgTag(listingImage(l), cropName(crop), 'list-thumb', listingFallback(l))}
      </a>
      <div class="list-main">
        <div class="row" style="gap:8px">
          <strong class="list-title">${esc(l.title)}</strong>
          ${listingBadge(l.status)}
        </div>
        <div class="list-sub">
          <span>${icon('tag', 14)}${esc(cropName(crop))}</span>
          <span>${icon('sprout', 14)}${fmtQty(l.quantity)} ${esc(unitLabel(l.unit))}</span>
          <span>${icon('rupee', 14)}${l.expected_price !== null && l.expected_price !== undefined ? fmtPrice(l.expected_price) : esc(t('mp.noPrice'))}</span>
          <span>${icon('clock', 14)}${esc(t('farmer.expires'))}: ${esc(fmtDate(l.expires_at))}</span>
        </div>
        <div class="list-actions">
          ${l.status === 'active' ? `
            <button type="button" class="btn btn-secondary btn-sm" data-edit="${l.id}">${icon('edit', 16)}<span>${esc(t('farmer.editListing'))}</span></button>
            <button type="button" class="btn btn-secondary btn-sm" data-set-status="sold" data-id="${l.id}">${icon('check', 16)}<span>${esc(t('farmer.markSold'))}</span></button>` : ''}
          ${l.status === 'sold' || l.status === 'expired' ? `<button type="button" class="btn btn-secondary btn-sm" data-set-status="active" data-id="${l.id}">${icon('refresh', 16)}<span>${esc(t('farmer.relist'))}</span></button>` : ''}
          ${l.status !== 'removed' ? `<button type="button" class="btn btn-danger btn-sm" data-remove="${l.id}">${icon('trash', 16)}<span>${esc(t('farmer.remove'))}</span></button>` : ''}
        </div>
      </div>
    </article>`;
  }

  async function renderListings() {
    panel.innerHTML = `
      <div class="box-head">
        <h2>${esc(t('farmer.tabListings'))}</h2>
        <div class="inline-form">
          <label class="sr-only" for="ls-status">${esc(t('farmer.filterStatus'))}</label>
          <select id="ls-status" class="select">${optionsHtml([{ value: '', label: t('farmer.allStatuses') }, ...['active', 'sold', 'expired', 'removed'].map((s) => ({ value: s, label: t(`listingStatus.${s}`) }))], listingsStatus)}</select>
        </div>
      </div>
      <div data-list>${loadingHtml()}</div>`;

    const listBox = panel.querySelector('[data-list]');
    const sel = panel.querySelector('#ls-status');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/listings/mine${buildQuery({ status: listingsStatus, pageSize: 50 })}`);
        const rows = res.data || [];
        if (!rows.length) {
          listBox.innerHTML = listingsStatus
            ? emptyHtml({ title: t('farmer.noListings'), iconName: 'list' })
            : emptyHtml({
                title: t('farmer.noListings'),
                text: t('farmer.noListingsText'),
                iconName: 'sprout',
                cta: `<a class="btn btn-primary" href="#add" data-goto="add">${icon('plus', 18)}<span>${esc(t('farmer.quickAdd'))}</span></a>`
              });
          return;
        }
        listBox.innerHTML = `<div class="list">${rows.map(listingRow).join('')}</div>`;
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    listBox.addEventListener('click', async (event) => {
      const editBtn = event.target.closest('[data-edit]');
      if (editBtn) {
        try {
          const res = await api(`/listings/${editBtn.dataset.edit}`, { auth: false });
          editing = res.data;
          go('add');
        } catch (err) {
          showError(err);
        }
        return;
      }
      const statusBtn = event.target.closest('[data-set-status]');
      if (statusBtn) {
        const next = statusBtn.dataset.setStatus;
        statusBtn.disabled = true;
        try {
          await api(`/listings/${statusBtn.dataset.id}/status`, { method: 'PATCH', body: { status: next } });
          toast(next === 'active' ? t('farmer.listingRelisted') : t('farmer.listingSold'));
          load();
        } catch (err) {
          showError(err);
          statusBtn.disabled = false;
        }
        return;
      }
      const removeBtn = event.target.closest('[data-remove]');
      if (removeBtn) {
        if (!window.confirm(t('farmer.removeConfirm'))) return;
        removeBtn.disabled = true;
        try {
          await api(`/listings/${removeBtn.dataset.remove}`, { method: 'DELETE' });
          toast(t('farmer.listingRemoved'));
          load();
        } catch (err) {
          showError(err);
          removeBtn.disabled = false;
        }
      }
    });

    sel.addEventListener('change', () => {
      listingsStatus = sel.value;
      load();
    });
    load();
  }

  // -------------------------------------------------------------------------
  // Add / edit listing
  // -------------------------------------------------------------------------
  async function renderForm() {
    let crops;
    let markets;
    try {
      const [c, m] = await Promise.all([api('/crops', { auth: false }), api('/markets', { auth: false })]);
      crops = c.data || [];
      markets = m.data || [];
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      return;
    }
    const e = editing;
    const districts = [...new Set(markets.map((m) => m.district))].sort((a, b) => a.localeCompare(b));
    let imagePath = e?.image_path || '';
    let previewUrl = imagePath ? imageUrl(imagePath) : '';
    const cropOptions = crops.map((c) => ({ value: c.id, label: cropName(c) }));
    if (e && !cropOptions.some((o) => String(o.value) === String(e.crop_id))) {
      cropOptions.push({ value: e.crop_id, label: cropName(e.crops || {}) || String(e.crop_id) });
    }

    panel.innerHTML = `<div class="box">
      <div class="box-head">
        <div>
          <h2>${esc(t(e ? 'form.editTitle' : 'form.addTitle'))}</h2>
          <p class="small muted mt-8">${esc(t(e ? 'form.editSubtitle' : 'form.addSubtitle'))}</p>
        </div>
        <a class="btn btn-ghost btn-sm" href="#listings">${icon('arrow', 16)}<span>${esc(t('farmer.backToListings'))}</span></a>
      </div>
      <form data-listing-form novalidate>
        <div data-form-alert hidden></div>
        <div class="form-grid">
          <div class="field">
            <label for="lf-crop">${esc(t('form.crop'))} <span class="req">*</span></label>
            <select id="lf-crop" name="crop_id" class="select" required>
              <option value="">${esc(t('form.cropPlaceholder'))}</option>
              ${optionsHtml(cropOptions, e?.crop_id || '')}
            </select>
          </div>
          <div class="field">
            <label for="lf-title">${esc(t('form.title'))} <span class="req">*</span></label>
            <input id="lf-title" name="title" class="input" type="text" required minlength="2" maxlength="120" value="${esc(e?.title || '')}" placeholder="${esc(t('form.titlePlaceholder'))}">
          </div>
          <div class="field">
            <label for="lf-qty">${esc(t('form.quantity'))} <span class="req">*</span></label>
            <div class="input-group">
              <input id="lf-qty" name="quantity" class="input" type="number" required min="0.01" step="0.01" inputmode="decimal" value="${esc(e?.quantity ?? '')}">
              <select name="unit" class="select" aria-label="${esc(t('form.unit'))}">
                ${optionsHtml(UNITS.map((u) => ({ value: u, label: unitLabel(u) })), e?.unit || 'kg')}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="lf-price">${esc(t('form.expectedPrice'))} <span class="opt">(${esc(t('common.optional'))})</span></label>
            <input id="lf-price" name="expected_price" class="input" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(e?.expected_price ?? '')}">
            <span class="hint">${esc(t('form.priceUnit'))}: ${esc(t('form.unit'))}</span>
          </div>
          <div class="field span-2">
            <label for="lf-desc">${esc(t('form.description'))} <span class="opt">(${esc(t('common.optional'))})</span></label>
            <textarea id="lf-desc" name="description" class="textarea" maxlength="1000" placeholder="${esc(t('form.descriptionPlaceholder'))}">${esc(e?.description || '')}</textarea>
          </div>
          <div class="field">
            <label for="lf-harvest">${esc(t('form.harvestDate'))} <span class="opt">(${esc(t('common.optional'))})</span></label>
            <input id="lf-harvest" name="harvest_date" class="input" type="date" max="${todayIso()}" value="${esc(e?.harvest_date || '')}">
          </div>
          <div class="field">
            <label for="lf-district">${esc(t('form.district'))} <span class="req">*</span></label>
            <input id="lf-district" name="district" class="input" type="text" required maxlength="80" list="lf-districts" value="${esc(e?.district || profile.district || '')}">
            <datalist id="lf-districts">${districts.map((d) => `<option value="${esc(d)}"></option>`).join('')}</datalist>
          </div>
          <div class="field">
            <label for="lf-muni">${esc(t('form.municipality'))} <span class="req">*</span></label>
            <input id="lf-muni" name="municipality" class="input" type="text" required maxlength="80" value="${esc(e?.municipality || profile.municipality || '')}" placeholder="${esc(t('form.municipalityPlaceholder'))}">
          </div>
          <div class="field">
            <label for="lf-loc">${esc(t('form.locationDetails'))} <span class="opt">(${esc(t('common.optional'))})</span></label>
            <input id="lf-loc" name="location_details" class="input" type="text" maxlength="200" value="${esc(e?.location_details || '')}" placeholder="${esc(t('form.locationPlaceholder'))}">
          </div>
          <div class="field">
            <label for="lf-phone">${esc(t('form.contactPhone'))} <span class="req">*</span></label>
            <input id="lf-phone" name="contact_phone" class="input" type="tel" inputmode="tel" required value="${esc(e?.contact_phone || profile.phone || '')}">
            <span class="hint">${esc(t('form.phoneHint'))}</span>
          </div>
          <div class="field span-2">
            <span class="field-label">${esc(t('form.image'))}</span>
            <div class="image-picker">
              <div class="image-preview" data-image-preview></div>
              <div class="stack" style="gap:8px">
                <div class="row">
                  <span class="file-input-wrap">
                    <input type="file" accept="image/jpeg,image/png,image/webp" data-file aria-label="${esc(t('form.imageChoose'))}">
                    <span class="btn btn-secondary btn-sm">${icon('upload', 16)}<span data-file-label>${esc(t('form.imageChoose'))}</span></span>
                  </span>
                  <button type="button" class="btn btn-ghost btn-sm" data-remove-image hidden>${icon('x', 16)}<span>${esc(t('form.imageRemove'))}</span></button>
                </div>
                <span class="hint" data-image-hint>${esc(t('form.imageHint'))}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-lg">${icon('check', 20)}<span>${esc(t(e ? 'form.update' : 'form.publish'))}</span></button>
          <a class="btn btn-ghost" href="#listings">${esc(t('common.cancel'))}</a>
        </div>
      </form>
    </div>`;

    const form = panel.querySelector('[data-listing-form]');
    const previewBox = panel.querySelector('[data-image-preview]');
    const fileInput = panel.querySelector('[data-file]');
    const removeBtn = panel.querySelector('[data-remove-image]');
    const hint = panel.querySelector('[data-image-hint]');

    function drawPreview() {
      previewBox.innerHTML = previewUrl
        ? `<img src="${esc(previewUrl)}" alt="" onerror="this.onerror=null;this.src='/assets/img/veggies.webp'">`
        : icon('image', 26);
      removeBtn.hidden = !imagePath && !previewUrl;
    }
    drawPreview();

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      clearErrors(form);
      hint.textContent = t('form.imageUploading');
      try {
        const dataUrl = await compressImage(file);
        const res = await api('/uploads/image', { method: 'POST', body: { data_url: dataUrl } });
        imagePath = res.data.path;
        previewUrl = res.data.url || imageUrl(res.data.path);
        drawPreview();
        hint.textContent = t('form.imageHint');
        panel.querySelector('[data-file-label]').textContent = t('form.imageChange');
      } catch (err) {
        if (err?.code === 'form.photoType') formAlert(form, t('form.photoType'));
        else if (err?.code === 'form.photoTooLarge') formAlert(form, t('form.photoTooLarge'));
        else showError(err, form);
        hint.textContent = t('form.imageHint');
      } finally {
        fileInput.value = '';
      }
    });

    removeBtn.addEventListener('click', () => {
      imagePath = '';
      previewUrl = '';
      panel.querySelector('[data-file-label]').textContent = t('form.imageChoose');
      drawPreview();
      removeBtn.hidden = true;
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(form);
      const cropId = form.crop_id.value;
      const title = form.elements.namedItem('title').value.trim();
      const quantity = Number(form.quantity.value);
      const unit = form.unit.value;
      const priceRaw = form.expected_price.value.trim();
      const district = form.district.value.trim();
      const municipality = form.municipality.value.trim();
      const phone = form.contact_phone.value.trim();

      if (!cropId) return showError({ code: 'VALIDATION', field: 'crop_id', message: 'crop_id is required' }, form);
      if (!title || title.length < 2) return showError({ code: 'VALIDATION', field: 'title', message: 'title is required' }, form);
      if (!Number.isFinite(quantity) || quantity <= 0) return showError({ code: 'VALIDATION', field: 'quantity', message: 'quantity must be more than 0' }, form);
      if (priceRaw !== '' && (!Number.isFinite(Number(priceRaw)) || Number(priceRaw) < 0)) return showError({ code: 'VALIDATION', field: 'expected_price', message: 'expected_price is not valid' }, form);
      if (!district || district.length < 2) return showError({ code: 'VALIDATION', field: 'district', message: 'district is required' }, form);
      if (!municipality || municipality.length < 2) return showError({ code: 'VALIDATION', field: 'municipality', message: 'municipality is required' }, form);
      if (!phone) return showError({ code: 'VALIDATION', field: 'contact_phone', message: 'contact_phone is required' }, form);

      const payload = {
        crop_id: Number(cropId),
        title,
        quantity,
        unit,
        district,
        municipality,
        contact_phone: phone
      };
      if (priceRaw !== '') {
        payload.expected_price = Number(priceRaw);
        payload.price_unit = unit;
      } else if (e) {
        payload.expected_price = null;
        payload.price_unit = null;
      }
      const description = form.description.value.trim();
      const harvestDate = form.harvest_date.value;
      const locationDetails = form.location_details.value.trim();
      if (description) payload.description = description;
      else if (e) payload.description = null;
      if (harvestDate) payload.harvest_date = harvestDate;
      else if (e) payload.harvest_date = null;
      if (locationDetails) payload.location_details = locationDetails;
      else if (e) payload.location_details = null;
      if (imagePath) payload.image_path = imagePath;
      else if (e) payload.image_path = null;

      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t(e ? 'form.updating' : 'form.publishing'));
      try {
        if (e) await api(`/listings/${e.id}`, { method: 'PUT', body: payload });
        else await api('/listings', { method: 'POST', body: payload });
        toast(t(e ? 'form.updated' : 'form.published'));
        editing = null;
        listingsStatus = '';
        go('listings');
      } catch (err) {
        showError(err, form);
        setBusy(btn, false);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Enquiries
  // -------------------------------------------------------------------------
  async function renderEnquiries() {
    panel.innerHTML = `
      <div class="box-head">
        <h2>${esc(t('farmer.tabEnquiries'))}</h2>
        <div class="inline-form">
          <label class="sr-only" for="eq-status">${esc(t('farmer.filterStatus'))}</label>
          <select id="eq-status" class="select">${optionsHtml([{ value: '', label: t('farmer.allStatuses') }, ...['pending', 'contacted', 'accepted', 'rejected', 'closed'].map((s) => ({ value: s, label: t(`enquiryStatus.${s}`) }))], enquiryStatus)}</select>
        </div>
      </div>
      <div data-list>${loadingHtml()}</div>`;

    const listBox = panel.querySelector('[data-list]');
    const sel = panel.querySelector('#eq-status');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/enquiries${buildQuery({ status: enquiryStatus, pageSize: 50 })}`);
        const rows = res.data || [];
        if (!rows.length) {
          listBox.innerHTML = emptyHtml({ title: t('farmer.enquiryEmpty'), text: t('farmer.noEnquiries'), iconName: 'mail' });
          return;
        }
        listBox.innerHTML = `<div class="list">${rows.map((e) => `<article class="list-item">
          <div class="list-main">
            <div class="row" style="gap:8px">
              <strong class="list-title">${esc(e.buyer_name)}</strong>
              ${enquiryBadge(e.status)}
            </div>
            <div class="list-sub">
              <span>${icon('tag', 14)}${esc(e.product_listings?.title || '')}</span>
              <span>${icon('sprout', 14)}${esc(t('farmer.requiredQty'))}: ${fmtQty(e.required_quantity)} ${esc(unitLabel(e.product_listings?.unit || ''))}</span>
              <span>${icon('calendar', 14)}${esc(fmtDate(e.created_at))}</span>
            </div>
            ${e.message ? `<p class="small mt-8">“${esc(e.message)}”</p>` : ''}
            <div class="list-actions">
              <a class="btn btn-primary btn-sm" href="${esc(telLink(e.contact_phone))}">${icon('phone', 16)}<span>${esc(e.contact_phone)}</span></a>
              <a class="btn btn-wa btn-sm" href="${esc(waLink(e.contact_phone, t('product.whatsappMessage', { name: e.buyer_name || '', title: e.product_listings?.title || '' })))}" target="_blank" rel="noopener">${icon('whatsapp', 16)}<span>${esc(t('common.whatsapp'))}</span></a>
            </div>
          </div>
          <div class="list-side">
            <label class="sr-only" for="es-${e.id}">${esc(t('farmer.filterStatus'))}</label>
            <select class="select status-select" id="es-${e.id}" data-status="${e.id}">
              ${optionsHtml(ENQUIRY_NEXT.map((s) => ({ value: s, label: t(`enquiryStatus.${s}`) })), e.status)}
            </select>
          </div>
        </article>`).join('')}</div>`;
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    listBox.addEventListener('change', async (event) => {
      const select = event.target.closest('[data-status]');
      if (!select) return;
      select.disabled = true;
      try {
        await api(`/enquiries/${select.dataset.status}/status`, { method: 'PATCH', body: { status: select.value } });
        toast(t('farmer.enquiryUpdated'));
        load();
      } catch (err) {
        showError(err);
        select.disabled = false;
      }
    });

    sel.addEventListener('change', () => {
      enquiryStatus = sel.value;
      load();
    });
    load();
  }

  // -------------------------------------------------------------------------
  // Tab switching
  // -------------------------------------------------------------------------
  async function show(name) {
    if (!TABS.some(([id]) => id === name)) name = 'overview';
    qsa('.tab', tabsBox).forEach((btn) => {
      const on = btn.dataset.tab === name;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    panel.innerHTML = loadingHtml();
    try {
      if (name === 'overview') await renderOverview();
      else if (name === 'listings') await renderListings();
      else if (name === 'add') await renderForm();
      else if (name === 'enquiries') await renderEnquiries();
      else if (name === 'prices') {
        panel.innerHTML = `<div data-compare></div>`;
        await mountPriceCompare(panel.querySelector('[data-compare]'));
      } else {
        panel.innerHTML = `<div data-profile></div><div class="mt-24" data-apply></div>`;
        await mountProfile(panel.querySelector('[data-profile]'));
        await mountManagerApply(panel.querySelector('[data-apply]'), profile);
      }
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    }
  }

  panel.addEventListener('click', (event) => {
    if (event.target.closest('[data-goto="add"]')) editing = null;
  });
  window.addEventListener('hashchange', () => show(window.location.hash.slice(1) || 'overview'));
  show(window.location.hash.slice(1) || 'overview');
}
