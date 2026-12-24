// Buyer dashboard: overview, crop search, my enquiries, profile.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api, buildQuery } from '../api.js';
import { requireRole, logout } from '../auth.js';
import {
  esc, fmtQty, fmtDate, unitLabel, cropName, loadingHtml, emptyHtml, enquiryBadge, optionsHtml, qsa
} from '../ui.js';
import { mountMarketplace } from '../components/marketplace.js';
import { mountProfile, mountManagerApply } from '../components/profile.js';

const TABS = [
  ['overview', 'buyer.tabOverview', 'activity'],
  ['browse', 'buyer.tabBrowse', 'search'],
  ['enquiries', 'buyer.tabEnquiries', 'mail'],
  ['profile', 'buyer.tabProfile', 'user']
];

function statTile(label, value, cls = '', iconName = '') {
  return `<div class="stat-tile ${cls}"><div class="stat-label">${iconName ? icon(iconName, 16) : ''}<span>${esc(label)}</span></div><div class="stat-value">${value}</div></div>`;
}

export default async function buyer(main) {
  const profile = await requireRole('buyer');
  if (!profile) return;

  let enquiryStatus = '';

  main.innerHTML = `<div class="wrap">
    <div class="dash-head">
      <div>
        <span class="eyebrow">${esc(t('role.buyer'))}</span>
        <h1>${esc(t('buyer.welcome', { name: profile.full_name || '' }))}</h1>
        <p>${esc(t('buyer.welcomeText'))}</p>
      </div>
      <button type="button" class="btn btn-secondary" data-logout>${icon('logout', 18)}<span>${esc(t('dash.logout'))}</span></button>
    </div>
    <nav class="tabs" role="tablist" aria-label="${esc(t('role.buyer'))}">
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
    if (btn) go(btn.dataset.tab);
  });

  async function renderOverview() {
    const res = await api('/enquiries?pageSize=50');
    const rows = res.data || [];
    const pending = rows.filter((e) => e.status === 'pending').length;
    const accepted = rows.filter((e) => e.status === 'accepted').length;
    panel.innerHTML = `
      <div class="stat-grid">
        ${statTile(t('buyer.statTotal'), String(rows.length), 'green', 'mail')}
        ${statTile(t('buyer.statPending'), String(pending), 'gold', 'clock')}
        ${statTile(t('buyer.statAccepted'), String(accepted), '', 'check')}
        ${statTile(t('prices.title'), esc(t('common.viewAll')), '', 'chart')}
      </div>
      <div class="dash-grid mt-24">
        <div class="box">
          <div class="box-head"><h2>${esc(t('dash.quickActions'))}</h2></div>
          <div class="quick-actions">
            <a class="quick-action" href="#browse"><span class="icon-box">${icon('search', 20)}</span><span>${esc(t('buyer.quickBrowse'))}</span></a>
            <a class="quick-action" href="#enquiries"><span class="icon-box">${icon('mail', 20)}</span><span>${esc(t('buyer.quickEnquiries'))}</span></a>
            <a class="quick-action" href="/pages/prices.html"><span class="icon-box">${icon('chart', 20)}</span><span>${esc(t('buyer.quickPrices'))}</span></a>
          </div>
        </div>
        <div class="box">
          <div class="box-head"><h2>${esc(t('buyer.tabEnquiries'))}</h2><a class="link-arrow" href="#enquiries">${esc(t('common.viewAll'))}${icon('arrow', 16)}</a></div>
          ${rows.length ? `<div class="list">${rows.slice(0, 3).map((e) => `<div class="list-item">
              <div class="list-main">
                <div class="list-title">${esc(e.product_listings?.title || '')}</div>
                <div class="list-sub"><span>${icon('sprout', 14)}${fmtQty(e.required_quantity)} ${esc(unitLabel(e.product_listings?.unit || ''))}</span><span>${icon('calendar', 14)}${esc(fmtDate(e.created_at))}</span></div>
              </div>
              <div class="list-side">${enquiryBadge(e.status)}</div>
            </div>`).join('')}</div>`
            : `<p class="muted small">${esc(t('buyer.noEnquiries'))}</p>`}
        </div>
      </div>`;
  }

  async function renderEnquiries() {
    panel.innerHTML = `
      <div class="box-head">
        <h2>${esc(t('buyer.tabEnquiries'))}</h2>
        <div class="inline-form">
          <label class="sr-only" for="bq-status">${esc(t('farmer.filterStatus'))}</label>
          <select id="bq-status" class="select">${optionsHtml([{ value: '', label: t('farmer.allStatuses') }, ...['pending', 'contacted', 'accepted', 'rejected', 'closed'].map((s) => ({ value: s, label: t(`enquiryStatus.${s}`) }))], enquiryStatus)}</select>
        </div>
      </div>
      <div data-list>${loadingHtml()}</div>`;
    const listBox = panel.querySelector('[data-list]');
    const sel = panel.querySelector('#bq-status');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/enquiries${buildQuery({ status: enquiryStatus, pageSize: 50 })}`);
        const rows = res.data || [];
        if (!rows.length) {
          listBox.innerHTML = emptyHtml({
            title: t('buyer.noEnquiries'),
            text: t('buyer.noEnquiriesText'),
            iconName: 'mail',
            cta: `<button type="button" class="btn btn-primary" data-goto-browse>${esc(t('buyer.browseCta'))}</button>`
          });
          return;
        }
        listBox.innerHTML = `<div class="list">${rows.map((e) => {
          const listing = e.product_listings || {};
          const id = e.listing_id;
          return `<article class="list-item">
            <div class="list-main">
              <div class="row" style="gap:8px">
                <strong class="list-title">${esc(listing.title || '')}</strong>
                ${enquiryBadge(e.status)}
              </div>
              <div class="list-sub">
                <span>${icon('tag', 14)}${esc(cropName(listing.crops || {}))}</span>
                <span>${icon('sprout', 14)}${esc(t('buyer.enquiryAbout'))}: ${fmtQty(e.required_quantity)} ${esc(unitLabel(listing.unit || ''))}</span>
                <span>${icon('calendar', 14)}${esc(fmtDate(e.created_at))}</span>
              </div>
              ${e.message ? `<p class="small mt-8">“${esc(e.message)}”</p>` : ''}
              <div class="list-actions">
                <a class="btn btn-secondary btn-sm" href="/pages/product.html?id=${encodeURIComponent(id)}">${icon('eye', 16)}<span>${esc(t('common.viewDetails'))}</span></a>
              </div>
            </div>
          </article>`;
        }).join('')}</div>`;
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    listBox.addEventListener('click', (event) => {
      if (event.target.closest('[data-goto-browse]')) go('browse');
    });
    sel.addEventListener('change', () => {
      enquiryStatus = sel.value;
      load();
    });
    load();
  }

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
      else if (name === 'browse') {
        panel.innerHTML = `<div data-mp></div>`;
        await mountMarketplace(panel.querySelector('[data-mp]'));
      } else if (name === 'enquiries') await renderEnquiries();
      else {
        panel.innerHTML = `<div data-profile></div><div class="mt-24" data-apply></div>`;
        await mountProfile(panel.querySelector('[data-profile]'));
        await mountManagerApply(panel.querySelector('[data-apply]'), profile);
      }
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
    }
  }

  window.addEventListener('hashchange', () => show(window.location.hash.slice(1) || 'overview'));
  show(window.location.hash.slice(1) || 'overview');
}
