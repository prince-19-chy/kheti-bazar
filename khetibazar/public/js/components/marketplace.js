// Reusable marketplace search widget (marketplace page and buyer dashboard).
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api, buildQuery } from '../api.js';
import {
  esc, digits, loadingHtml, emptyHtml, optionsHtml, pagerHtml, wirePager, cropName, formAlert, errorMessage
} from '../ui.js';
import { listingCard } from './listing.js';

export async function mountMarketplace(root, { initial = {} } = {}) {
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
    q: initial.q || '',
    crop_id: initial.crop_id ? String(initial.crop_id) : '',
    district: initial.district || '',
    municipality: initial.municipality || '',
    min_quantity: initial.min_quantity || '',
    max_price: initial.max_price || '',
    sort: initial.sort || 'newest',
    page: Number(initial.page) > 0 ? Number(initial.page) : 1
  };

  const cropOptions = crops.map((c) => ({ value: c.id, label: cropName(c) }));
  root.innerHTML = `
    <form class="panel" data-filters novalidate>
      <div class="panel-title"><h2>${esc(t('mp.filtersTitle'))}</h2></div>
      <div class="filters">
        <div class="field span-2">
          <label for="mp-q">${esc(t('mp.search'))}</label>
          <input id="mp-q" name="q" class="input" type="search" maxlength="80" value="${esc(state.q)}" placeholder="${esc(t('mp.searchPlaceholder'))}">
        </div>
        <div class="field">
          <label for="mp-crop">${esc(t('mp.crop'))}</label>
          <select id="mp-crop" name="crop_id" class="select">
            ${optionsHtml([{ value: '', label: t('common.allCrops') }, ...cropOptions], state.crop_id)}
          </select>
        </div>
        <div class="field">
          <label for="mp-district">${esc(t('mp.district'))}</label>
          <select id="mp-district" name="district" class="select">
            ${optionsHtml([{ value: '', label: t('common.allDistricts') }, ...districts.map((d) => ({ value: d, label: d }))], state.district)}
          </select>
        </div>
        <div class="field">
          <label for="mp-muni">${esc(t('mp.municipality'))}</label>
          <input id="mp-muni" name="municipality" class="input" type="text" maxlength="80" value="${esc(state.municipality)}" placeholder="${esc(t('mp.municipalityPlaceholder'))}">
        </div>
        <div class="field">
          <label for="mp-minqty">${esc(t('mp.minQty'))}</label>
          <input id="mp-minqty" name="min_quantity" class="input" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(state.min_quantity)}">
        </div>
        <div class="field">
          <label for="mp-maxprice">${esc(t('mp.maxPrice'))}</label>
          <input id="mp-maxprice" name="max_price" class="input" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(state.max_price)}">
        </div>
        <div class="field">
          <label for="mp-sort">${esc(t('mp.sort'))}</label>
          <select id="mp-sort" name="sort" class="select">
            ${optionsHtml([
              { value: 'newest', label: t('mp.sortNewest') },
              { value: 'price_asc', label: t('mp.sortPriceAsc') },
              { value: 'price_desc', label: t('mp.sortPriceDesc') }
            ], state.sort)}
          </select>
        </div>
      </div>
      <div data-form-alert hidden></div>
      <div class="filter-actions mt-16">
        <button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('mp.apply'))}</span></button>
        <button type="button" class="btn btn-secondary" data-reset>${esc(t('mp.reset'))}</button>
      </div>
    </form>
    <div class="row-between mt-24 mb-16"><p class="muted" data-count></p></div>
    <div data-results>${loadingHtml()}</div>
    <div class="table-foot" data-pager hidden></div>
  `;

  const form = root.querySelector('[data-filters]');
  const results = root.querySelector('[data-results]');
  const pagerBox = root.querySelector('[data-pager]');
  const countBox = root.querySelector('[data-count]');

  function params() {
    return {
      q: state.q,
      crop_id: state.crop_id,
      district: state.district,
      municipality: state.municipality,
      min_quantity: state.min_quantity,
      max_price: state.max_price,
      sort: state.sort,
      page: state.page,
      pageSize: 12
    };
  }

  async function load() {
    results.innerHTML = loadingHtml();
    pagerBox.hidden = true;
    formAlert(form, '');
    try {
      const res = await api(`/listings${buildQuery(params())}`, { auth: false });
      const rows = res.data || [];
      const total = res.meta?.total ?? rows.length;
      countBox.textContent = t('mp.results', { total: digits(total) });
      if (!rows.length) {
        results.innerHTML = emptyHtml({
          title: t('mp.emptyTitle'),
          text: t('mp.emptyText'),
          iconName: 'cart',
          cta: `<a class="btn btn-primary" href="/pages/prices.html">${esc(t('common.viewAll'))} — ${esc(t('nav.prices'))}</a>`
        });
        return;
      }
      results.innerHTML = `<div class="card-grid">${rows.map(listingCard).join('')}</div>`;
      pagerBox.innerHTML = pagerHtml(res.meta);
      pagerBox.hidden = !pagerBox.innerHTML;
      wirePager(pagerBox, res.meta, (page) => { state.page = page; load(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    } catch (err) {
      console.error(err);
      countBox.textContent = '';
      results.innerHTML = emptyHtml({ title: t('common.somethingWrong'), text: errorMessage(err), iconName: 'alert' });
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    state.q = String(data.get('q') || '').trim();
    state.crop_id = String(data.get('crop_id') || '');
    state.district = String(data.get('district') || '');
    state.municipality = String(data.get('municipality') || '').trim();
    state.min_quantity = String(data.get('min_quantity') || '').trim();
    state.max_price = String(data.get('max_price') || '').trim();
    state.sort = String(data.get('sort') || 'newest');
    state.page = 1;
    load();
  });

  root.querySelector('[data-reset]').addEventListener('click', () => {
    Object.assign(state, { q: '', crop_id: '', district: '', municipality: '', min_quantity: '', max_price: '', sort: 'newest', page: 1 });
    root.querySelector('#mp-q').value = '';
    root.querySelector('#mp-crop').value = '';
    root.querySelector('#mp-district').value = '';
    root.querySelector('#mp-muni').value = '';
    root.querySelector('#mp-minqty').value = '';
    root.querySelector('#mp-maxprice').value = '';
    root.querySelector('#mp-sort').value = 'newest';
    load();
  });

  load();
}
