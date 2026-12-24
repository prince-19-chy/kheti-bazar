// Market manager dashboard: overview, price entry, market info, notices, history, profile.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api, buildQuery } from '../api.js';
import { requireRole, logout } from '../auth.js';
import {
  esc, fmtPrice, fmtDate, unitLabel, cropName, loadingHtml, emptyHtml, verifyBadge, optionsHtml,
  toast, showError, clearErrors, setBusy, todayIso, requestBadge, qsa
} from '../ui.js';
import { mountProfile } from '../components/profile.js';

const TABS = [
  ['overview', 'manager.tabOverview', 'activity'],
  ['prices', 'manager.tabPrices', 'list'],
  ['add', 'manager.tabAdd', 'plus'],
  ['market', 'manager.tabMarket', 'store'],
  ['announcements', 'manager.tabAnnouncements', 'bell'],
  ['history', 'manager.tabHistory', 'clock'],
  ['profile', 'manager.tabProfile', 'user']
];
const UNITS = ['kg', 'quintal', 'ton', 'crate', 'piece', 'dozen'];

function statTile(label, value, cls = '', iconName = '') {
  return `<div class="stat-tile ${cls}"><div class="stat-label">${iconName ? icon(iconName, 16) : ''}<span>${esc(label)}</span></div><div class="stat-value">${value}</div></div>`;
}

function priceTable(rows, { actions = false } = {}) {
  if (!rows.length) return emptyHtml({ title: t('manager.noSubmissions'), iconName: 'chart' });
  return `<div class="table-wrap"><div class="table-scroll"><table class="table table-cards">
    <thead><tr>
      <th>${esc(t('manager.crop'))}</th>
      <th>${esc(t('prices.tableMarket'))}</th>
      <th>${esc(t('prices.tableRange'))}</th>
      <th>${esc(t('prices.tableAverage'))}</th>
      <th>${esc(t('prices.tableDate'))}</th>
      <th>${esc(t('admin.colVerification'))}</th>
      ${actions ? `<th>${esc(t('admin.actions'))}</th>` : ''}
    </tr></thead>
    <tbody>${rows.map((r) => `<tr>
      <td class="cell-head" data-label="${esc(t('manager.crop'))}"><span class="cell-main">${esc(cropName(r.crops || {}))}</span></td>
      <td data-label="${esc(t('prices.tableMarket'))}"><span class="cell-sub" style="margin:0">${esc(r.markets?.name || '')}</span></td>
      <td data-label="${esc(t('prices.tableRange'))}">${fmtPrice(r.min_price)} – ${fmtPrice(r.max_price)}</td>
      <td data-label="${esc(t('prices.tableAverage'))}"><strong>${fmtPrice(r.average_price)}</strong> <span class="small muted">/ ${esc(unitLabel(r.unit))}</span></td>
      <td data-label="${esc(t('prices.tableDate'))}">${esc(fmtDate(r.recorded_at))}</td>
      <td data-label="${esc(t('admin.colVerification'))}">${verifyBadge(r.verification_status)}</td>
      ${actions ? `<td class="cell-block" data-label="${esc(t('admin.actions'))}"><div class="actions">
        ${r.verification_status === 'unverified' && r.source_type === 'manager'
          ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-price="${esc(r.id)}">${icon('edit', 16)}<span>${esc(t('common.edit'))}</span></button>`
          : `<span class="small muted">—</span>`}
      </div></td>` : ''}
    </tr>`).join('')}</tbody>
  </table></div></div>`;
}

export default async function manager(main) {
  const profile = await requireRole('market_manager');
  if (!profile) return;

  let markets = [];
  try {
    markets = (await api('/markets/mine')).data || [];
  } catch (err) {
    console.error(err);
  }
  let editingPrice = null;
  let priceMarketId = markets[0]?.id || '';
  let historyFilter = '';

  main.innerHTML = `<div class="wrap">
    <div class="dash-head">
      <div>
        <span class="eyebrow">${esc(t('role.market_manager'))}</span>
        <h1>${esc(t('manager.welcome', { name: profile.full_name || '' }))}</h1>
        <p>${esc(t('manager.welcomeText'))}</p>
      </div>
      <button type="button" class="btn btn-secondary" data-logout>${icon('logout', 18)}<span>${esc(t('dash.logout'))}</span></button>
    </div>
    <nav class="tabs" role="tablist" aria-label="${esc(t('role.market_manager'))}">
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
    if (btn.dataset.tab === 'add') editingPrice = null;
    go(btn.dataset.tab);
  });

  const noMarketNote = () => `<div class="note note-gold">${icon('info', 20)}<div>${esc(t('manager.noMarket'))}</div></div>`;
  const marketOptions = (selected) => optionsHtml(markets.map((m) => ({ value: m.id, label: `${m.name} — ${m.district}` })), selected);

  function findCrop(crops, id) {
    return crops.find((c) => c.id === Number(id));
  }

  // -------------------------------------------------------------------------
  // Overview
  // -------------------------------------------------------------------------
  async function renderOverview() {
    const [histRes, annRes] = await Promise.all([api('/prices/history?pageSize=50'), api('/announcements/mine')]);
    const prices = histRes.data || [];
    const anns = (annRes.data || []).filter((a) => a.is_active);
    const unverified = prices.filter((p) => p.verification_status === 'unverified').length;
    const verified = prices.filter((p) => p.verification_status === 'verified').length;
    const myMarket = markets.find((m) => m.id === priceMarketId) || markets[0];

    panel.innerHTML = `
      <div class="stat-grid">
        ${statTile(t('manager.statMarkets'), String(markets.length), 'green', 'store')}
        ${statTile(t('manager.statUnverified'), String(unverified), 'gold', 'clock')}
        ${statTile(t('manager.statVerified'), String(verified), '', 'check')}
        ${statTile(t('manager.statAnnouncements'), String(anns.length), '', 'bell')}
      </div>
      <div class="dash-grid mt-24">
        <div class="box">
          <div class="box-head"><h2>${esc(t('dash.quickActions'))}</h2></div>
          ${markets.length ? `<div class="quick-actions">
            <a class="quick-action" href="#add" data-goto="add"><span class="icon-box">${icon('plus', 20)}</span><span>${esc(t('manager.quickAdd'))}</span></a>
            <a class="quick-action" href="#prices"><span class="icon-box">${icon('list', 20)}</span><span>${esc(t('manager.quickPrices'))}</span></a>
            <a class="quick-action" href="#announcements"><span class="icon-box">${icon('bell', 20)}</span><span>${esc(t('manager.quickAnn'))}</span></a>
            <a class="quick-action" href="#market"><span class="icon-box">${icon('store', 20)}</span><span>${esc(t('manager.quickMarket'))}</span></a>
          </div>` : noMarketNote()}
        </div>
        <div class="box">
          <div class="box-head"><h2>${esc(t('manager.tabMarket'))}</h2>${myMarket ? `<a class="link-arrow" href="#market">${esc(t('common.edit'))}${icon('arrow', 16)}</a>` : ''}</div>
          ${myMarket ? `<div class="kv">
            <div class="kv-row"><span>${esc(t('manager.marketName'))}</span><span>${esc(myMarket.name)}</span></div>
            <div class="kv-row"><span>${esc(t('prices.district'))}</span><span>${esc(myMarket.district)}</span></div>
            <div class="kv-row"><span>${esc(t('admin.marketMunicipality'))}</span><span>${esc(myMarket.municipality || '—')}</span></div>
            <div class="kv-row"><span>${esc(t('manager.address'))}</span><span>${esc(myMarket.address || '—')}</span></div>
          </div>` : `<p class="muted small">${esc(t('manager.noMarket'))}</p>`}
        </div>
      </div>
      <div class="box mt-24">
        <div class="box-head"><h2>${esc(t('manager.tabHistory'))}</h2><a class="link-arrow" href="#history">${esc(t('common.viewAll'))}${icon('arrow', 16)}</a></div>
        ${priceTable(prices.slice(0, 4))}
      </div>`;
  }

  // -------------------------------------------------------------------------
  // Manage prices (own submissions)
  // -------------------------------------------------------------------------
  async function renderManage() {
    if (!markets.length) {
      panel.innerHTML = noMarketNote();
      return;
    }
    const res = await api('/prices/history?pageSize=50');
    const rows = res.data || [];
    panel.innerHTML = `
      <div class="box-head">
        <h2>${esc(t('manager.tabPrices'))}</h2>
        <a class="btn btn-primary btn-sm" href="#add" data-goto="add">${icon('plus', 16)}<span>${esc(t('manager.quickAdd'))}</span></a>
      </div>
      <div class="note note-neutral mb-16">${icon('info', 20)}<div>${esc(t('manager.submitNote'))}</div></div>
      ${priceTable(rows, { actions: true })}`;
  }

  // -------------------------------------------------------------------------
  // Add / edit price
  // -------------------------------------------------------------------------
  async function renderPriceForm() {
    if (!markets.length) {
      panel.innerHTML = noMarketNote();
      return;
    }
    let crops;
    try {
      crops = (await api('/crops', { auth: false })).data || [];
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      return;
    }
    const e = editingPrice;
    const marketId = e?.market_id || priceMarketId || markets[0].id;
    const cropOptions = crops.map((c) => ({ value: c.id, label: cropName(c) }));
    if (e && !cropOptions.some((o) => String(o.value) === String(e.crop_id))) {
      cropOptions.push({ value: e.crop_id, label: cropName(e.crops || {}) || String(e.crop_id) });
    }

    panel.innerHTML = `<div class="box">
      <div class="box-head">
        <div>
          <h2>${esc(t(e ? 'manager.priceFormTitleEdit' : 'manager.priceFormTitleAdd'))}</h2>
          <p class="small muted mt-8">${esc(t('manager.priceFormSubtitle'))}</p>
        </div>
        <a class="btn btn-ghost btn-sm" href="#prices">${icon('arrow', 16)}<span>${esc(t('manager.tabPrices'))}</span></a>
      </div>
      <form data-price-form novalidate>
        <div data-form-alert hidden></div>
        <div class="form-grid">
          <div class="field">
            <label for="mf-market">${esc(t('manager.market'))} <span class="req">*</span></label>
            <select id="mf-market" name="market_id" class="select" ${e ? 'disabled' : ''}>${marketOptions(marketId)}</select>
          </div>
          <div class="field">
            <label for="mf-crop">${esc(t('manager.crop'))} <span class="req">*</span></label>
            <select id="mf-crop" name="crop_id" class="select" ${e ? 'disabled' : ''}>
              <option value="">${esc(t('form.cropPlaceholder'))}</option>
              ${optionsHtml(cropOptions, e?.crop_id || '')}
            </select>
          </div>
          <div class="field">
            <label for="mf-min">${esc(t('manager.minPrice'))} <span class="req">*</span></label>
            <input id="mf-min" name="min_price" class="input" type="number" required min="0" step="0.01" inputmode="decimal" value="${esc(e?.min_price ?? '')}">
          </div>
          <div class="field">
            <label for="mf-max">${esc(t('manager.maxPrice'))} <span class="req">*</span></label>
            <input id="mf-max" name="max_price" class="input" type="number" required min="0" step="0.01" inputmode="decimal" value="${esc(e?.max_price ?? '')}">
          </div>
          <div class="field">
            <label for="mf-avg">${esc(t('manager.avgPrice'))} <span class="req">*</span></label>
            <input id="mf-avg" name="average_price" class="input" type="number" required min="0" step="0.01" inputmode="decimal" value="${esc(e?.average_price ?? '')}">
          </div>
          <div class="field">
            <label for="mf-unit">${esc(t('manager.unit'))} <span class="req">*</span></label>
            <select id="mf-unit" name="unit" class="select">${optionsHtml(UNITS.map((u) => ({ value: u, label: unitLabel(u) })), e?.unit || 'kg')}</select>
          </div>
          <div class="field">
            <label for="mf-date">${esc(t('manager.recordedDate'))} <span class="req">*</span></label>
            <input id="mf-date" name="recorded_at" class="input" type="date" required max="${todayIso()}" value="${esc(e?.recorded_at || todayIso())}">
          </div>
        </div>
        <p class="hint mt-16">${esc(t('manager.priceHint'))}</p>
        <div class="note mt-16">${icon('info', 20)}<div>${esc(t('manager.priceNote'))}</div></div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-lg">${icon('check', 20)}<span>${esc(t(e ? 'manager.updatePrice' : 'manager.savePrice'))}</span></button>
          <a class="btn btn-ghost" href="#prices">${esc(t('common.cancel'))}</a>
        </div>
      </form>
    </div>`;

    const form = panel.querySelector('[data-price-form]');
    const marketSelect = form.querySelector('#mf-market');
    if (!e) marketSelect.addEventListener('change', () => { priceMarketId = marketSelect.value; });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(form);
      const min = Number(form.min_price.value);
      const max = Number(form.max_price.value);
      const avg = Number(form.average_price.value);
      const unit = form.unit.value;
      const recorded = form.recorded_at.value;
      const cropId = form.crop_id.value;
      const marketValue = form.market_id.value;

      if (!e && !marketValue) return showError({ code: 'VALIDATION', field: 'market_id', message: 'market_id is required' }, form);
      if (!e && !cropId) return showError({ code: 'VALIDATION', field: 'crop_id', message: 'crop_id is required' }, form);
      if (form.min_price.value === '' || !Number.isFinite(min) || min < 0) return showError({ code: 'VALIDATION', field: 'min_price', message: 'min_price is required' }, form);
      if (form.max_price.value === '' || !Number.isFinite(max) || max < 0) return showError({ code: 'VALIDATION', field: 'max_price', message: 'max_price is required' }, form);
      if (form.average_price.value === '' || !Number.isFinite(avg) || avg < 0) return showError({ code: 'VALIDATION', field: 'average_price', message: 'average_price is required' }, form);
      if (min > max) return showError({ code: 'VALIDATION', field: 'max_price', message: t('manager.priceHint') }, form);
      if (avg < min || avg > max) return showError({ code: 'VALIDATION', field: 'average_price', message: t('manager.priceHint') }, form);

      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('common.loading'));
      try {
        if (e) {
          const body = { min_price: min, max_price: max, average_price: avg, unit };
          if (recorded) body.recorded_at = recorded;
          await api(`/prices/${e.id}`, { method: 'PUT', body });
          toast(t('manager.priceUpdated'));
        } else {
          const body = { market_id: marketValue, crop_id: Number(cropId), min_price: min, max_price: max, average_price: avg, unit };
          if (recorded) body.recorded_at = recorded;
          await api('/prices', { method: 'POST', body });
          toast(t('manager.priceSaved'));
        }
        editingPrice = null;
        go('prices');
      } catch (err) {
        showError(err, form);
        setBusy(btn, false);
      }
    });

    if (editingPrice) editingPrice = null; // used once; a later visit starts fresh
  }

  // -------------------------------------------------------------------------
  // Market info
  // -------------------------------------------------------------------------
  async function renderMarket() {
    if (!markets.length) {
      panel.innerHTML = noMarketNote();
      return;
    }
    const market = markets.find((m) => m.id === priceMarketId) || markets[0];
    panel.innerHTML = `<div class="box">
      <div class="box-head"><div><h2>${esc(t('manager.marketInfoTitle'))}</h2><p class="small muted mt-8">${esc(t('manager.marketInfoSubtitle'))}</p></div></div>
      <form data-market-form novalidate>
        <div data-form-alert hidden></div>
        <div class="form-grid">
          ${markets.length > 1 ? `<div class="field span-2"><label for="mk-pick">${esc(t('manager.market'))}</label><select id="mk-pick" class="select">${marketOptions(market.id)}</select></div>` : ''}
          <div class="field">
            <label for="mk-name">${esc(t('manager.marketName'))}</label>
            <input id="mk-name" class="input" type="text" value="${esc(market.name)}" readonly>
          </div>
          <div class="field">
            <label for="mk-district">${esc(t('admin.marketDistrict'))}</label>
            <input id="mk-district" class="input" type="text" value="${esc(market.district)}" readonly>
          </div>
          <div class="field">
            <label for="mk-muni">${esc(t('admin.marketMunicipality'))} <span class="req">*</span></label>
            <input id="mk-muni" name="municipality" class="input" type="text" required maxlength="80" value="${esc(market.municipality || '')}">
          </div>
          <div class="field">
            <label for="mk-address">${esc(t('manager.address'))} <span class="req">*</span></label>
            <input id="mk-address" name="address" class="input" type="text" required maxlength="200" value="${esc(market.address || '')}">
          </div>
          <div class="field">
            <label for="mk-lat">${esc(t('manager.latitude'))}</label>
            <input id="mk-lat" name="latitude" class="input" type="number" step="0.000001" min="-90" max="90" value="${esc(market.latitude ?? '')}">
          </div>
          <div class="field">
            <label for="mk-lng">${esc(t('manager.longitude'))}</label>
            <input id="mk-lng" name="longitude" class="input" type="number" step="0.000001" min="-180" max="180" value="${esc(market.longitude ?? '')}">
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">${icon('check', 18)}<span>${esc(t('common.save'))}</span></button>
        </div>
      </form>
    </div>`;

    const form = panel.querySelector('[data-market-form]');
    const pick = form.querySelector('#mk-pick');
    if (pick) pick.addEventListener('change', () => { priceMarketId = pick.value; renderMarket(); });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(form);
      const payload = {
        municipality: form.municipality.value.trim(),
        address: form.address.value.trim(),
        latitude: form.latitude.value === '' ? null : Number(form.latitude.value),
        longitude: form.longitude.value === '' ? null : Number(form.longitude.value)
      };
      if (!payload.municipality || payload.municipality.length < 2) return showError({ code: 'VALIDATION', field: 'municipality', message: 'municipality is required' }, form);
      if (!payload.address || payload.address.length < 2) return showError({ code: 'VALIDATION', field: 'address', message: 'address is required' }, form);
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('common.loading'));
      try {
        const res = await api(`/markets/${market.id}`, { method: 'PUT', body: payload });
        const idx = markets.findIndex((m) => m.id === market.id);
        if (idx >= 0) markets[idx] = res.data;
        toast(t('manager.marketSaved'));
        renderMarket();
      } catch (err) {
        showError(err, form);
        setBusy(btn, false);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Announcements
  // -------------------------------------------------------------------------
  async function renderAnnouncements() {
    if (!markets.length) {
      panel.innerHTML = noMarketNote();
      return;
    }
    const annBox = document.createElement('div');
    panel.innerHTML = `<div class="dash-grid">
      <div class="box">
        <div class="box-head"><h2>${esc(t('manager.annFormTitle'))}</h2></div>
        <p class="small muted mb-16">${esc(t('manager.annSubtitle'))}</p>
        <form data-ann-form novalidate>
          <div data-form-alert hidden></div>
          <div class="stack">
            <div class="field">
              <label for="an-market">${esc(t('manager.market'))} <span class="req">*</span></label>
              <select id="an-market" name="market_id" class="select">${marketOptions(priceMarketId || markets[0].id)}</select>
            </div>
            <div class="field">
              <label for="an-title">${esc(t('manager.annTitleLabel'))} <span class="req">*</span></label>
              <input id="an-title" name="title" class="input" type="text" required minlength="2" maxlength="120" placeholder="${esc(t('manager.annTitlePlaceholder'))}">
            </div>
            <div class="field">
              <label for="an-desc">${esc(t('manager.annTextLabel'))} <span class="req">*</span></label>
              <textarea id="an-desc" name="description" class="textarea" required minlength="2" maxlength="2000" placeholder="${esc(t('manager.annTextPlaceholder'))}"></textarea>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${icon('bell', 18)}<span>${esc(t('manager.annPublish'))}</span></button>
          </div>
        </form>
      </div>
      <div class="box" data-ann-list>${loadingHtml()}</div>
    </div>`;
    annBox.remove();
    const listBox = panel.querySelector('[data-ann-list]');
    const form = panel.querySelector('[data-ann-form]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api('/announcements/mine');
        const rows = res.data || [];
        if (!rows.length) {
          listBox.innerHTML = `<h2>${esc(t('manager.annTitle'))}</h2>` + emptyHtml({ title: t('manager.annEmpty'), iconName: 'bell' });
          return;
        }
        listBox.innerHTML = `<h2>${esc(t('manager.annTitle'))}</h2>
          <div class="list">${rows.map((a) => `<article class="announce-card">
            <div class="row-between">
              <h3>${esc(a.title)}</h3>
              <span class="badge ${a.is_active ? 'badge-green' : 'badge-plain'}">${esc(t(a.is_active ? 'manager.annActive' : 'manager.annInactive'))}</span>
            </div>
            <p>${esc(a.description)}</p>
            <div class="announce-meta">
              <span>${icon('store', 14)}${esc(a.markets?.name || '')}</span>
              <span>${icon('calendar', 14)}${esc(fmtDate(a.published_at))}</span>
              ${a.is_active ? `<button type="button" class="btn btn-danger btn-sm" data-archive="${esc(a.id)}">${icon('trash', 14)}<span>${esc(t('manager.annArchive'))}</span></button>` : ''}
            </div>
          </article>`).join('')}</div>`;
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    listBox.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-archive]');
      if (!btn) return;
      btn.disabled = true;
      try {
        await api(`/announcements/${btn.dataset.archive}`, { method: 'DELETE' });
        toast(t('manager.annArchived'));
        load();
      } catch (err) {
        showError(err);
        btn.disabled = false;
      }
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(form);
      const payload = {
        market_id: form.market_id.value,
        title: form.elements.namedItem('title').value.trim(),
        description: form.description.value.trim()
      };
      if (!payload.title || payload.title.length < 2) return showError({ code: 'VALIDATION', field: 'title', message: 'title is required' }, form);
      if (!payload.description || payload.description.length < 2) return showError({ code: 'VALIDATION', field: 'description', message: 'description is required' }, form);
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('common.loading'));
      try {
        await api('/announcements', { method: 'POST', body: payload });
        toast(t('manager.annPublished'));
        form.reset();
        setBusy(btn, false);
        load();
      } catch (err) {
        showError(err, form);
        setBusy(btn, false);
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // History
  // -------------------------------------------------------------------------
  async function renderHistory() {
    panel.innerHTML = `
      <div class="box-head">
        <div><h2>${esc(t('manager.historyTitle'))}</h2><p class="small muted mt-8">${esc(t('manager.historySubtitle'))}</p></div>
        <div class="inline-form">
          <label class="sr-only" for="hs-status">${esc(t('manager.filterStatus'))}</label>
          <select id="hs-status" class="select">${optionsHtml([{ value: '', label: t('farmer.allStatuses') }, ...['unverified', 'verified', 'rejected'].map((s) => ({ value: s, label: t(`verify.${s}`) }))], historyFilter)}</select>
        </div>
      </div>
      <div data-list>${loadingHtml()}</div>`;
    const box = panel.querySelector('[data-list]');
    const sel = panel.querySelector('#hs-status');
    async function load() {
      box.innerHTML = loadingHtml();
      try {
        const res = await api(`/prices/history${buildQuery({ verification_status: historyFilter, pageSize: 50 })}`);
        box.innerHTML = priceTable(res.data || []);
      } catch (err) {
        console.error(err);
        box.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }
    sel.addEventListener('change', () => { historyFilter = sel.value; load(); });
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
      else if (name === 'prices') await renderManage();
      else if (name === 'add') await renderPriceForm();
      else if (name === 'market') await renderMarket();
      else if (name === 'announcements') await renderAnnouncements();
      else if (name === 'history') await renderHistory();
      else {
        panel.innerHTML = `<div data-profile></div>`;
        await mountProfile(panel.querySelector('[data-profile]'));
      }
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    }
  }

  panel.addEventListener('click', async (event) => {
    const gotoAdd = event.target.closest('[data-goto="add"]');
    if (gotoAdd) editingPrice = null;
    const editBtn = event.target.closest('[data-edit-price]');
    if (editBtn) {
      try {
        const res = await api('/prices/history?pageSize=100');
        const row = (res.data || []).find((r) => r.id === editBtn.dataset.editPrice);
        if (row) {
          editingPrice = row;
          priceMarketId = row.market_id;
          go('add');
        } else {
          toast(t('common.somethingWrong'), 'error');
        }
      } catch (err) {
        showError(err);
      }
    }
  });

  window.addEventListener('hashchange', () => show(window.location.hash.slice(1) || 'overview'));
  show(window.location.hash.slice(1) || 'overview');
}
