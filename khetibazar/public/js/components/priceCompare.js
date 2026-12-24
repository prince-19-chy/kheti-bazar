// Reusable market price comparison widget (prices page, farmer and buyer dashboards).
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api, buildQuery } from '../api.js';
import {
  esc, fmtPrice, digits, loadingHtml, emptyHtml, demoBanner, optionsHtml, pagerHtml, wirePager
} from '../ui.js';
import { priceHead, priceRow } from './listing.js';

function summaryTile(label, value, cls = '') {
  return `<div class="stat-tile ${cls}"><div class="stat-label">${esc(label)}</div><div class="stat-value">${value}</div></div>`;
}

function tableHtml(rows) {
  if (!rows.length) return emptyHtml({ title: t('prices.emptyTitle'), text: t('prices.emptyText'), iconName: 'chart' });
  return `<div class="price-preview">${priceHead()}${rows.map(priceRow).join('')}</div>`;
}

export async function mountPriceCompare(root, { recent = false, initial = {} } = {}) {
  root.innerHTML = loadingHtml();
  let crops;
  let markets;
  try {
    const [c, m] = await Promise.all([api('/crops', { auth: false }), api('/markets', { auth: false })]);
    crops = c.data;
    markets = m.data;
  } catch (err) {
    console.error(err);
    root.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    return;
  }

  const districts = [...new Set(markets.map((m) => m.district))].sort((a, b) => a.localeCompare(b));
  const state = {
    crop_id: initial.crop_id ? String(initial.crop_id) : '',
    district: initial.district || '',
    markets: new Set((initial.markets || []).filter(Boolean)),
    page: 1
  };

  root.innerHTML = `
    <div class="panel">
      <div class="panel-title">
        <h2>${esc(t('mp.filtersTitle'))}</h2>
        <button type="button" class="btn btn-ghost btn-sm" data-clear ${state.markets.size ? '' : 'hidden'}>${esc(t('prices.clearMarkets'))}</button>
      </div>
      <div class="filters">
        <div class="field">
          <label for="pc-crop">${esc(t('prices.crop'))}</label>
          <select id="pc-crop" class="select">
            ${optionsHtml([{ value: '', label: t('common.allCrops') }, ...crops.map((c) => ({ value: c.id, label: c.name_ne && document.documentElement.lang === 'ne' ? c.name_ne : c.name_en }))], state.crop_id)}
          </select>
        </div>
        <div class="field">
          <label for="pc-district">${esc(t('prices.district'))}</label>
          <select id="pc-district" class="select">
            ${optionsHtml([{ value: '', label: t('common.allDistricts') }, ...districts.map((d) => ({ value: d, label: d }))], state.district)}
          </select>
        </div>
      </div>
      <div class="field mt-16">
        <span class="field-label">${esc(t('prices.markets'))}</span>
        <div class="chip-row" data-markets role="group" aria-label="${esc(t('prices.markets'))}"></div>
        <span class="hint">${esc(t('prices.marketsHint'))}</span>
      </div>
    </div>
    <div class="mt-16">${demoBanner()}</div>
    <div class="mt-24" data-summary></div>
    <div class="mt-16" data-table>${loadingHtml(t('prices.comparing'))}</div>
    <div class="mt-32" data-recent ${recent ? '' : 'hidden'}>
      <div class="section-head">
        <div>
          <h2>${esc(t('prices.recentTitle'))}</h2>
          <p>${esc(t('prices.recentSubtitle'))}</p>
        </div>
      </div>
      <div data-recent-body></div>
    </div>
    <div class="mt-24 note note-neutral">${icon('info', 20)}<div>${esc(t('prices.sourceNote'))}</div></div>
  `;

  const cropSelect = root.querySelector('#pc-crop');
  const districtSelect = root.querySelector('#pc-district');
  const chipRow = root.querySelector('[data-markets]');
  const clearBtn = root.querySelector('[data-clear]');
  const summaryBox = root.querySelector('[data-summary]');
  const tableBox = root.querySelector('[data-table]');
  const recentBox = root.querySelector('[data-recent-body]');

  const visibleMarkets = () => markets.filter((m) => !state.district || m.district === state.district);

  function renderChips() {
    const list = visibleMarkets();
    chipRow.innerHTML = list.map((m) =>
      `<button type="button" class="chip" data-market="${esc(m.id)}" aria-pressed="${state.markets.has(m.id)}">${icon('store', 16)}<span>${esc(m.name)}</span></button>`
    ).join('') || `<span class="muted small">${esc(t('prices.emptyRecent'))}</span>`;
    clearBtn.hidden = state.markets.size === 0;
  }

  function filterParams() {
    return {
      crop_id: state.crop_id,
      district: state.district,
      markets: [...state.markets].join(',')
    };
  }

  async function loadCompare() {
    tableBox.innerHTML = loadingHtml(t('prices.comparing'));
    summaryBox.innerHTML = '';
    try {
      const res = await api(`/prices/compare${buildQuery(filterParams())}`, { auth: false });
      const rows = res.data || [];
      const s = res.summary || {};
      if (s.count) {
        summaryBox.innerHTML = `<div class="summary-grid">
          ${summaryTile(t('prices.summaryMin'), fmtPrice(s.min), 'gold')}
          ${summaryTile(t('prices.summaryMax'), fmtPrice(s.max), 'green')}
          ${summaryTile(t('prices.summaryAvg'), fmtPrice(s.average))}
          ${summaryTile(t('prices.summaryCount'), digits(s.count))}
        </div>`;
      }
      tableBox.innerHTML = tableHtml(rows);
    } catch (err) {
      console.error(err);
      tableBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    }
  }

  async function loadRecent() {
    if (!recent) return;
    recentBox.innerHTML = loadingHtml();
    try {
      const res = await api(`/prices${buildQuery({ ...filterParams(), page: state.page, pageSize: 8 })}`, { auth: false });
      const rows = res.data || [];
      if (!rows.length) {
        recentBox.innerHTML = emptyHtml({ title: t('prices.emptyRecent'), iconName: 'chart' });
        return;
      }
      recentBox.innerHTML = `<div class="price-preview">${priceHead()}${rows.map(priceRow).join('')}</div>
        <div class="table-foot">${pagerHtml(res.meta)}</div>`;
      wirePager(recentBox, res.meta, (page) => { state.page = page; loadRecent(); });
    } catch (err) {
      console.error(err);
      recentBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    }
  }

  function reloadAll() {
    state.page = 1;
    loadCompare();
    loadRecent();
  }

  cropSelect.addEventListener('change', () => { state.crop_id = cropSelect.value; reloadAll(); });
  districtSelect.addEventListener('change', () => {
    state.district = districtSelect.value;
    const allowed = new Set(visibleMarkets().map((m) => m.id));
    for (const id of [...state.markets]) if (!allowed.has(id)) state.markets.delete(id);
    renderChips();
    reloadAll();
  });
  chipRow.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-market]');
    if (!btn) return;
    const id = btn.dataset.market;
    if (state.markets.has(id)) state.markets.delete(id);
    else state.markets.add(id);
    btn.setAttribute('aria-pressed', String(state.markets.has(id)));
    clearBtn.hidden = state.markets.size === 0;
    reloadAll();
  });
  clearBtn.addEventListener('click', () => {
    state.markets.clear();
    renderChips();
    reloadAll();
  });

  // Drop market ids that are not in the active list (e.g. from an old link).
  const known = new Set(markets.map((m) => m.id));
  for (const id of [...state.markets]) if (!known.has(id)) state.markets.delete(id);

  renderChips();
  loadCompare();
  loadRecent();
}
