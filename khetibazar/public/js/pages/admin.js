// Admin dashboard: users, manager applications, markets, listings, prices, crops, reports, messages, activity.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api, buildQuery } from '../api.js';
import { requireRole, logout } from '../auth.js';
import {
  esc, fmtPrice, fmtDate, fmtDateTime, unitLabel, cropName, loadingHtml, emptyHtml, badge, verifyBadge,
  sourceBadge, listingBadge, requestBadge, optionsHtml, pagerHtml, wirePager, toast, showError, clearErrors,
  setBusy, todayIso, roleLabel, digits, qsa
} from '../ui.js';
import { mountProfile } from '../components/profile.js';

const TABS = [
  ['overview', 'admin.tabOverview', 'activity'],
  ['users', 'admin.tabUsers', 'users'],
  ['requests', 'admin.tabRequests', 'shield'],
  ['markets', 'admin.tabMarkets', 'store'],
  ['listings', 'admin.tabListings', 'list'],
  ['prices', 'admin.tabPrices', 'rupee'],
  ['crops', 'admin.tabCrops', 'sprout'],
  ['reports', 'admin.tabReports', 'flag'],
  ['messages', 'admin.tabMessages', 'mail'],
  ['activity', 'admin.tabActivity', 'clock'],
  ['profile', 'admin.tabProfile', 'user']
];
const ROLES = ['farmer', 'buyer', 'market_manager', 'admin'];
const UNITS = ['kg', 'quintal', 'ton', 'crate', 'piece', 'dozen'];
const CATEGORIES = ['vegetable', 'fruit', 'grain', 'spice', 'other'];
const REPORT_REASONS = ['fake_listing', 'wrong_price', 'spam', 'abuse', 'other'];
const ENTITIES = ['profiles', 'markets', 'crops', 'market_prices', 'product_listings', 'enquiries', 'announcements', 'reports', 'manager_requests', 'contact_messages'];

function statTile(label, value, cls = '', iconName = '') {
  return `<div class="stat-tile ${cls}"><div class="stat-label">${iconName ? icon(iconName, 16) : ''}<span>${esc(label)}</span></div><div class="stat-value">${value}</div></div>`;
}

export default async function admin(main) {
  const profile = await requireRole('admin');
  if (!profile) return;

  let editingMarket = null;

  main.innerHTML = `<div class="wrap">
    <div class="dash-head">
      <div>
        <span class="eyebrow">${esc(t('role.admin'))}</span>
        <h1>${esc(t('admin.title'))}</h1>
        <p>${esc(t('admin.subtitle'))}</p>
      </div>
      <button type="button" class="btn btn-secondary" data-logout>${icon('logout', 18)}<span>${esc(t('dash.logout'))}</span></button>
    </div>
    <nav class="tabs" role="tablist" aria-label="${esc(t('role.admin'))}">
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
    if (btn.dataset.tab === 'markets') editingMarket = null;
    go(btn.dataset.tab);
  });

  // -------------------------------------------------------------------------
  // Shared helpers
  // -------------------------------------------------------------------------
  const td = (label, html, cls = '') => `<td class="${cls}" data-label="${esc(label)}">${html}</td>`;

  function tableHtml(headers, rows, emptyTitle, emptyIcon = 'list') {
    if (!rows) return emptyHtml({ title: emptyTitle, iconName: emptyIcon });
    return `<div class="table-wrap"><div class="table-scroll"><table class="table table-cards">
      <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div></div>`;
  }

  function setPager(foot, meta, onPage) {
    if (!foot) return;
    foot.innerHTML = pagerHtml(meta);
    foot.hidden = !foot.innerHTML;
    wirePager(foot, meta, onPage);
  }

  async function getAllMarkets() {
    return (await api('/markets?all=1')).data || [];
  }
  async function getAllCrops() {
    return (await api('/admin/crops')).data || [];
  }
  const cropOptions = (crops) => crops.map((c) => ({ value: c.id, label: cropName(c) }));
  const marketOptions = (markets, selected = '', includeEmpty = false) => optionsHtml(
    [...(includeEmpty ? [{ value: '', label: t('admin.reqSelectMarket') }] : []), ...markets.map((m) => ({ value: m.id, label: `${m.name} — ${m.district}` }))],
    selected
  );

  // -------------------------------------------------------------------------
  // Overview
  // -------------------------------------------------------------------------
  async function tabOverview() {
    const [statsRes, msgRes] = await Promise.all([
      api('/admin/stats'),
      api('/admin/messages?status=new&pageSize=1')
    ]);
    const s = statsRes.data || {};
    const newMessages = msgRes.meta?.total ?? 0;
    panel.innerHTML = `
      <div class="stat-grid">
        ${statTile(t('admin.statUsers'), digits(s.users ?? 0), 'green', 'users')}
        ${statTile(t('admin.statFarmers'), digits(s.farmers ?? 0), '', 'sprout')}
        ${statTile(t('admin.statBuyers'), digits(s.buyers ?? 0), '', 'cart')}
        ${statTile(t('admin.statManagers'), digits(s.managers ?? 0), '', 'store')}
        ${statTile(t('admin.statMarkets'), digits(s.markets ?? 0), '', 'store')}
        ${statTile(t('admin.statListingsActive'), digits(s.listings_active ?? 0), '', 'list')}
        ${statTile(t('admin.statListingsTotal'), digits(s.listings_total ?? 0), '', 'list')}
        ${statTile(t('admin.statEnquiries'), digits(s.enquiries_total ?? 0), '', 'mail')}
        ${statTile(t('admin.statPrices'), digits(s.prices_total ?? 0), '', 'rupee')}
        ${statTile(t('admin.statPricesUnverified'), digits(s.prices_unverified ?? 0), 'gold', 'clock')}
        ${statTile(t('admin.statReports'), digits(s.reports_open ?? 0), 'gold', 'flag')}
        ${statTile(t('admin.statRequests'), digits(s.requests_pending ?? 0), 'gold', 'shield')}
        ${statTile(t('admin.statNewMessages'), digits(newMessages), 'gold', 'mail')}
      </div>
      <div class="box mt-24">
        <div class="box-head"><h2>${esc(t('dash.quickActions'))}</h2></div>
        <div class="quick-actions">
          <a class="quick-action" href="#users"><span class="icon-box">${icon('users', 20)}</span><span>${esc(t('admin.tabUsers'))}</span></a>
          <a class="quick-action" href="#requests"><span class="icon-box">${icon('shield', 20)}</span><span>${esc(t('admin.tabRequests'))}</span></a>
          <a class="quick-action" href="#listings"><span class="icon-box">${icon('list', 20)}</span><span>${esc(t('admin.tabListings'))}</span></a>
          <a class="quick-action" href="#prices"><span class="icon-box">${icon('rupee', 20)}</span><span>${esc(t('admin.tabPrices'))}</span></a>
          <a class="quick-action" href="#reports"><span class="icon-box">${icon('flag', 20)}</span><span>${esc(t('admin.tabReports'))}</span></a>
          <a class="quick-action" href="#messages"><span class="icon-box">${icon('mail', 20)}</span><span>${esc(t('admin.tabMessages'))}</span></a>
        </div>
      </div>`;
  }

  // -------------------------------------------------------------------------
  // Users
  // -------------------------------------------------------------------------
  async function tabUsers() {
    let markets = [];
    try { markets = await getAllMarkets(); } catch (_) { /* list still works without market names */ }
    const state = { q: '', role: '', status: '', page: 1 };

    panel.innerHTML = `
      <form class="panel mb-16" data-filter novalidate>
        <div class="filters">
          <div class="field span-2">
            <label for="us-q">${esc(t('admin.searchUsers'))}</label>
            <input id="us-q" name="q" class="input" type="search" maxlength="80">
          </div>
          <div class="field">
            <label for="us-role">${esc(t('admin.changeRole'))}</label>
            <select id="us-role" name="role" class="select">${optionsHtml([{ value: '', label: t('admin.allRoles') }, ...ROLES.map((r) => ({ value: r, label: roleLabel(r) }))], '')}</select>
          </div>
          <div class="field">
            <label for="us-status">${esc(t('admin.status'))}</label>
            <select id="us-status" name="status" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, { value: 'active', label: t('admin.active') }, { value: 'suspended', label: t('admin.suspended') }], '')}</select>
          </div>
        </div>
        <div class="filter-actions mt-16"><button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('admin.apply'))}</span></button></div>
      </form>
      <div data-list>${loadingHtml()}</div>
      <div class="table-foot" data-pager hidden></div>`;

    const form = panel.querySelector('[data-filter]');
    const listBox = panel.querySelector('[data-list]');
    const foot = panel.querySelector('[data-pager]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/admin/users${buildQuery({ ...state, pageSize: 20 })}`);
        const rows = res.data || [];
        const html = rows.map((u) => {
          const managed = markets.find((m) => m.manager_id === u.id);
          return `<tr>
            ${td(t('admin.reqApplicant'), `<div class="cell-main">${esc(u.full_name || '')}</div><span class="cell-sub">${esc(u.email || '')}${u.phone ? ` · ${esc(u.phone)}` : ''}</span>`, 'cell-head')}
            ${td(t('profile.district'), esc(u.district || '—'))}
            ${td(t('admin.changeRole'), `<div class="stack" style="gap:6px;min-width:180px">
              <select class="select" data-role-select aria-label="${esc(t('admin.changeRole'))}">${optionsHtml(ROLES.map((r) => ({ value: r, label: roleLabel(r) })), u.role)}</select>
              <div data-market-wrap ${u.role === 'market_manager' ? '' : 'hidden'}>
                <select class="select" data-market-select aria-label="${esc(t('admin.assignMarket'))}">${marketOptions(markets.filter((m) => m.is_active), managed?.id || '', true)}</select>
              </div>
            </div>`)}
            ${td(t('admin.status'), u.is_active ? badge(t('admin.active'), 'badge-green') : badge(t('admin.suspended'), 'badge-red'))}
            ${td(t('admin.joined'), esc(fmtDate(u.created_at)))}
            ${td(t('admin.actions'), `<div class="actions">
              <button type="button" class="btn btn-primary btn-sm" data-save-role="${esc(u.id)}">${esc(t('admin.saveRole'))}</button>
              <button type="button" class="btn ${u.is_active ? 'btn-danger' : 'btn-secondary'} btn-sm" data-toggle-active="${esc(u.id)}" data-active="${u.is_active}">${esc(t(u.is_active ? 'admin.suspend' : 'admin.reactivate'))}</button>
            </div>`, 'cell-block')}
          </tr>`;
        }).join('');
        listBox.innerHTML = tableHtml(
          [t('admin.reqApplicant'), t('profile.district'), t('admin.changeRole'), t('admin.status'), t('admin.joined'), t('admin.actions')],
          html, t('admin.noUsers'), 'users'
        );
        setPager(foot, res.meta, (page) => { state.page = page; load(); });
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.q = form.q.value.trim();
      state.role = form.elements.namedItem('role').value;
      state.status = form.elements.namedItem('status').value;
      state.page = 1;
      load();
    });

    listBox.addEventListener('change', (event) => {
      const roleSelect = event.target.closest('[data-role-select]');
      if (roleSelect) {
        const wrap = roleSelect.closest('.stack').querySelector('[data-market-wrap]');
        if (wrap) wrap.hidden = roleSelect.value !== 'market_manager';
      }
    });

    listBox.addEventListener('click', async (event) => {
      const saveRole = event.target.closest('[data-save-role]');
      if (saveRole) {
        const wrap = saveRole.closest('tr');
        const role = wrap.querySelector('[data-role-select]').value;
        const marketId = wrap.querySelector('[data-market-select]').value;
        const body = { role };
        if (role === 'market_manager' && marketId) body.market_id = marketId;
        saveRole.disabled = true;
        try {
          await api(`/admin/users/${saveRole.dataset.saveRole}/role`, { method: 'PATCH', body });
          toast(t('admin.roleUpdated'));
          markets = await getAllMarkets();
          load();
        } catch (err) {
          showError(err);
          saveRole.disabled = false;
        }
        return;
      }
      const toggle = event.target.closest('[data-toggle-active]');
      if (toggle) {
        const active = toggle.dataset.active === 'true';
        if (active) {
          const name = toggle.closest('tr').querySelector('.cell-main')?.textContent || '';
          if (!window.confirm(t('admin.suspendConfirm', { name }))) return;
        }
        toggle.disabled = true;
        try {
          await api(`/admin/users/${toggle.dataset.toggleActive}/status`, { method: 'PATCH', body: { is_active: !active } });
          toast(t('admin.userUpdated'));
          load();
        } catch (err) {
          showError(err);
          toggle.disabled = false;
        }
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // Manager applications
  // -------------------------------------------------------------------------
  async function tabRequests() {
    let markets = [];
    try { markets = await getAllMarkets(); } catch (_) { /* ignore */ }
    const state = { status: 'pending', page: 1 };

    panel.innerHTML = `
      <form class="panel mb-16" data-filter novalidate>
        <div class="filters">
          <div class="field">
            <label for="rq-status">${esc(t('admin.status'))}</label>
            <select id="rq-status" name="status" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, ...['pending', 'approved', 'rejected'].map((s) => ({ value: s, label: t(`requestStatus.${s}`) }))], state.status)}</select>
          </div>
        </div>
        <div class="filter-actions mt-16"><button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('admin.apply'))}</span></button></div>
      </form>
      <div data-list>${loadingHtml()}</div>
      <div class="table-foot" data-pager hidden></div>`;

    const form = panel.querySelector('[data-filter]');
    const listBox = panel.querySelector('[data-list]');
    const foot = panel.querySelector('[data-pager]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/admin/manager-requests${buildQuery({ status: state.status, page: state.page, pageSize: 20 })}`);
        const rows = res.data || [];
        const html = rows.map((r) => `<tr>
          ${td(t('admin.reqApplicant'), `<div class="cell-main">${esc(r.applicant?.full_name || '')}</div><span class="cell-sub">${esc(r.applicant?.email || '')}${r.applicant?.phone ? ` · ${esc(r.applicant.phone)}` : ''}</span>`, 'cell-head')}
          ${td(t('admin.reqMarket'), esc(r.market ? `${r.market.name} — ${r.market.district}` : '—'))}
          ${td(t('admin.reqNote'), esc(r.note || '—'))}
          ${td(t('admin.colDate'), esc(fmtDate(r.created_at)))}
          ${td(t('admin.status'), requestBadge(r.status))}
          ${td(t('admin.actions'), r.status === 'pending' ? `<div class="stack" style="gap:8px;min-width:200px">
              <select class="select" data-req-market="${esc(r.id)}" aria-label="${esc(t('admin.reqSelectMarket'))}">${marketOptions(markets.filter((m) => m.is_active), r.market_id || '', true)}</select>
              <div class="actions">
                <button type="button" class="btn btn-primary btn-sm" data-decide="approve" data-req="${esc(r.id)}">${esc(t('admin.reqApprove'))}</button>
                <button type="button" class="btn btn-danger btn-sm" data-decide="reject" data-req="${esc(r.id)}">${esc(t('admin.reqReject'))}</button>
              </div>
            </div>` : '—', 'cell-block')}
        </tr>`).join('');
        listBox.innerHTML = tableHtml(
          [t('admin.reqApplicant'), t('admin.reqMarket'), t('admin.reqNote'), t('admin.colDate'), t('admin.status'), t('admin.actions')],
          html, t('admin.reqEmpty'), 'shield'
        );
        setPager(foot, res.meta, (page) => { state.page = page; load(); });
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.status = form.status.value;
      state.page = 1;
      load();
    });

    listBox.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-decide]');
      if (!btn) return;
      const id = btn.dataset.req;
      const action = btn.dataset.decide;
      const body = { action };
      if (action === 'approve') {
        const marketId = listBox.querySelector(`[data-req-market="${id}"]`)?.value || '';
        if (!marketId) return toast(t('admin.reqSelectMarket'), 'error');
        body.market_id = marketId;
      }
      btn.disabled = true;
      try {
        await api(`/admin/manager-requests/${id}`, { method: 'PATCH', body });
        toast(t(action === 'approve' ? 'admin.reqApproved' : 'admin.reqRejected'));
        load();
      } catch (err) {
        showError(err);
        btn.disabled = false;
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // Markets
  // -------------------------------------------------------------------------
  async function tabMarkets() {
    let markets = [];
    let managers = [];
    try {
      const [m, u] = await Promise.all([getAllMarkets(), api('/admin/users?role=market_manager&pageSize=50')]);
      markets = m;
      managers = u.data || [];
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      return;
    }
    const e = editingMarket;
    const managerName = (id) => managers.find((u) => u.id === id)?.full_name || t('admin.noManager');

    panel.innerHTML = `
      <div class="box mb-24">
        <div class="box-head"><h2>${esc(t(e ? 'admin.editMarket' : 'admin.addMarket'))}</h2></div>
        <form data-market-form novalidate>
          <div data-form-alert hidden></div>
          <div class="form-grid">
            <div class="field">
              <label for="am-name">${esc(t('admin.marketName'))} <span class="req">*</span></label>
              <input id="am-name" name="name" class="input" type="text" required minlength="2" maxlength="120" value="${esc(e?.name || '')}">
            </div>
            <div class="field">
              <label for="am-district">${esc(t('admin.marketDistrict'))} <span class="req">*</span></label>
              <input id="am-district" name="district" class="input" type="text" required minlength="2" maxlength="80" value="${esc(e?.district || '')}">
            </div>
            <div class="field">
              <label for="am-muni">${esc(t('admin.marketMunicipality'))} <span class="req">*</span></label>
              <input id="am-muni" name="municipality" class="input" type="text" required minlength="2" maxlength="80" value="${esc(e?.municipality || '')}">
            </div>
            <div class="field">
              <label for="am-address">${esc(t('admin.marketAddress'))}</label>
              <input id="am-address" name="address" class="input" type="text" maxlength="200" value="${esc(e?.address || '')}">
            </div>
            ${e ? `<div class="field">
              <label for="am-verified">${esc(t('admin.verified'))}</label>
              <select id="am-verified" name="is_verified" class="select">${optionsHtml([{ value: 'true', label: t('verify.verified') }, { value: 'false', label: t('verify.unverified') }], String(e.is_verified))}</select>
            </div>
            <div class="field">
              <label for="am-active">${esc(t('admin.status'))}</label>
              <select id="am-active" name="is_active" class="select">${optionsHtml([{ value: 'true', label: t('admin.activeLabel') }, { value: 'false', label: t('admin.inactiveLabel') }], String(e.is_active))}</select>
            </div>` : ''}
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${icon('check', 18)}<span>${esc(t(e ? 'admin.saveMarket' : 'admin.addMarket'))}</span></button>
            ${e ? `<button type="button" class="btn btn-ghost" data-cancel-edit>${esc(t('common.cancel'))}</button>` : ''}
          </div>
        </form>
      </div>
      <div data-list>${loadingHtml()}</div>`;

    const form = panel.querySelector('[data-market-form]');
    const listBox = panel.querySelector('[data-list]');

    function drawList() {
      const html = markets.map((m) => `<tr>
        ${td(t('admin.marketName'), `<div class="cell-main">${esc(m.name)}</div><span class="cell-sub">${esc(m.address || '')}</span>`, 'cell-head')}
        ${td(t('admin.marketDistrict'), esc(m.district))}
        ${td(t('admin.marketMunicipality'), esc(m.municipality || '—'))}
        ${td(t('admin.marketManager'), esc(managerName(m.manager_id)))}
        ${td(t('admin.status'), `${m.is_verified ? badge(t('admin.verified'), 'badge-green') : badge(t('verify.unverified'), 'badge-gold')} ${m.is_active ? badge(t('admin.activeLabel'), 'badge-plain') : badge(t('admin.inactiveLabel'), 'badge-red')}`)}
        ${td(t('admin.actions'), `<button type="button" class="btn btn-secondary btn-sm" data-edit-market="${esc(m.id)}">${icon('edit', 16)}<span>${esc(t('common.edit'))}</span></button>`, 'cell-block')}
      </tr>`).join('');
      listBox.innerHTML = tableHtml(
        [t('admin.marketName'), t('admin.marketDistrict'), t('admin.marketMunicipality'), t('admin.marketManager'), t('admin.status'), t('admin.actions')],
        html, t('admin.noData'), 'store'
      );
    }
    drawList();

    listBox.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-edit-market]');
      if (!btn) return;
      editingMarket = markets.find((m) => m.id === btn.dataset.editMarket) || null;
      tabMarkets();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    const cancel = panel.querySelector('[data-cancel-edit]');
    if (cancel) cancel.addEventListener('click', () => { editingMarket = null; tabMarkets(); });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(form);
      const payload = {
        name: form.elements.namedItem('name').value.trim(),
        district: form.elements.namedItem('district').value.trim(),
        municipality: form.municipality.value.trim()
      };
      const address = form.address.value.trim();
      if (address) payload.address = address;
      else if (e) payload.address = null;
      if (e) {
        payload.is_verified = form.is_verified.value === 'true';
        payload.is_active = form.is_active.value === 'true';
      }
      if (!payload.name || payload.name.length < 2) return showError({ code: 'VALIDATION', field: 'name', message: 'name is required' }, form);
      if (!payload.district || payload.district.length < 2) return showError({ code: 'VALIDATION', field: 'district', message: 'district is required' }, form);
      if (!payload.municipality || payload.municipality.length < 2) return showError({ code: 'VALIDATION', field: 'municipality', message: 'municipality is required' }, form);
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('common.loading'));
      try {
        if (e) await api(`/markets/${e.id}`, { method: 'PUT', body: payload });
        else await api('/markets', { method: 'POST', body: payload });
        toast(t(e ? 'admin.marketUpdated' : 'admin.marketCreated'));
        editingMarket = null;
        tabMarkets();
      } catch (err) {
        showError(err, form);
        setBusy(btn, false);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Listings moderation
  // -------------------------------------------------------------------------
  async function tabListings() {
    const state = { q: '', status: '', page: 1 };
    panel.innerHTML = `
      <form class="panel mb-16" data-filter novalidate>
        <div class="filters">
          <div class="field span-2">
            <label for="li-q">${esc(t('admin.searchListings'))}</label>
            <input id="li-q" name="q" class="input" type="search" maxlength="80">
          </div>
          <div class="field">
            <label for="li-status">${esc(t('admin.status'))}</label>
            <select id="li-status" name="status" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, ...['active', 'sold', 'expired', 'removed'].map((s) => ({ value: s, label: t(`listingStatus.${s}`) }))], '')}</select>
          </div>
        </div>
        <div class="filter-actions mt-16"><button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('admin.apply'))}</span></button></div>
      </form>
      <div data-list>${loadingHtml()}</div>
      <div class="table-foot" data-pager hidden></div>`;

    const form = panel.querySelector('[data-filter]');
    const listBox = panel.querySelector('[data-list]');
    const foot = panel.querySelector('[data-pager]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/admin/listings${buildQuery({ ...state, pageSize: 20 })}`);
        const rows = res.data || [];
        const html = rows.map((l) => `<tr>
          ${td(t('admin.colListing'), `<div class="cell-main">${esc(l.title)}</div><span class="cell-sub">${esc(cropName(l.crops || {}))} · ${esc(l.municipality)}, ${esc(l.district)}</span>`, 'cell-head')}
          ${td(t('admin.colSeller'), esc(l.seller_name || '—'))}
          ${td(t('admin.colStatus'), listingBadge(l.status))}
          ${td(t('admin.colDate'), esc(fmtDate(l.created_at)))}
          ${td(t('admin.actions'), `<div class="actions">
            <a class="btn btn-secondary btn-sm" href="/pages/product.html?id=${encodeURIComponent(l.id)}" target="_blank" rel="noopener">${icon('eye', 16)}</a>
            ${l.status === 'active' ? `<button type="button" class="btn btn-danger btn-sm" data-listing-status="removed" data-id="${esc(l.id)}">${icon('trash', 16)}<span>${esc(t('admin.removeListing'))}</span></button>` : ''}
            ${l.status === 'removed' ? `<button type="button" class="btn btn-primary btn-sm" data-listing-status="active" data-id="${esc(l.id)}">${icon('refresh', 16)}<span>${esc(t('admin.restoreListing'))}</span></button>` : ''}
          </div>`, 'cell-block')}
        </tr>`).join('');
        listBox.innerHTML = tableHtml(
          [t('admin.colListing'), t('admin.colSeller'), t('admin.colStatus'), t('admin.colDate'), t('admin.actions')],
          html, t('admin.noListings'), 'list'
        );
        setPager(foot, res.meta, (page) => { state.page = page; load(); });
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.q = form.q.value.trim();
      state.status = form.status.value;
      state.page = 1;
      load();
    });

    listBox.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-listing-status]');
      if (!btn) return;
      btn.disabled = true;
      try {
        await api(`/admin/listings/${btn.dataset.id}/status`, { method: 'PATCH', body: { status: btn.dataset.listingStatus } });
        toast(t(btn.dataset.listingStatus === 'removed' ? 'admin.listingRemoved' : 'admin.listingRestored'));
        load();
      } catch (err) {
        showError(err);
        btn.disabled = false;
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // Market prices
  // -------------------------------------------------------------------------
  async function tabPrices() {
    let markets = [];
    let crops = [];
    try {
      const [m, c] = await Promise.all([getAllMarkets(), getAllCrops()]);
      markets = m;
      crops = c;
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      return;
    }
    const state = { verification_status: '', source_type: '', page: 1 };

    panel.innerHTML = `
      <div class="box mb-24">
        <div class="box-head"><h2>${esc(t('admin.addPrice'))}</h2></div>
        <p class="small muted mb-16">${esc(t('admin.addPriceHint'))}</p>
        <form data-price-add novalidate>
          <div data-form-alert hidden></div>
          <div class="form-grid">
            <div class="field">
              <label for="ap-market">${esc(t('admin.marketName'))} <span class="req">*</span></label>
              <select id="ap-market" name="market_id" class="select">${marketOptions(markets.filter((m) => m.is_active), '', true)}</select>
            </div>
            <div class="field">
              <label for="ap-crop">${esc(t('manager.crop'))} <span class="req">*</span></label>
              <select id="ap-crop" name="crop_id" class="select">${optionsHtml([{ value: '', label: t('form.cropPlaceholder') }, ...cropOptions(crops)], '')}</select>
            </div>
            <div class="field">
              <label for="ap-min">${esc(t('manager.minPrice'))} <span class="req">*</span></label>
              <input id="ap-min" name="min_price" class="input" type="number" min="0" step="0.01" inputmode="decimal" required>
            </div>
            <div class="field">
              <label for="ap-max">${esc(t('manager.maxPrice'))} <span class="req">*</span></label>
              <input id="ap-max" name="max_price" class="input" type="number" min="0" step="0.01" inputmode="decimal" required>
            </div>
            <div class="field">
              <label for="ap-avg">${esc(t('manager.avgPrice'))} <span class="req">*</span></label>
              <input id="ap-avg" name="average_price" class="input" type="number" min="0" step="0.01" inputmode="decimal" required>
            </div>
            <div class="field">
              <label for="ap-unit">${esc(t('manager.unit'))} <span class="req">*</span></label>
              <select id="ap-unit" name="unit" class="select">${optionsHtml(UNITS.map((u) => ({ value: u, label: unitLabel(u) })), 'kg')}</select>
            </div>
            <div class="field">
              <label for="ap-source-type">${esc(t('admin.sourceType'))} <span class="req">*</span></label>
              <select id="ap-source-type" name="source_type" class="select">${optionsHtml([{ value: 'demo', label: t('sourceType.demo') }, { value: 'official', label: t('sourceType.official') }], 'demo')}</select>
            </div>
            <div class="field">
              <label for="ap-source-name">${esc(t('admin.sourceName'))} <span class="req">*</span></label>
              <input id="ap-source-name" name="source_name" class="input" type="text" maxlength="160" required value="${esc(t('admin.demoName'))}" placeholder="${esc(t('admin.sourceNamePlaceholder'))}">
            </div>
            <div class="field">
              <label for="ap-date">${esc(t('manager.recordedDate'))} <span class="req">*</span></label>
              <input id="ap-date" name="recorded_at" class="input" type="date" required max="${todayIso()}" value="${todayIso()}">
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${icon('plus', 18)}<span>${esc(t('admin.addPrice'))}</span></button>
          </div>
        </form>
      </div>
      <form class="panel mb-16" data-filter novalidate>
        <div class="filters">
          <div class="field">
            <label for="pr-verify">${esc(t('admin.filterVerification'))}</label>
            <select id="pr-verify" name="verification_status" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, ...['unverified', 'verified', 'rejected'].map((s) => ({ value: s, label: t(`verify.${s}`) }))], '')}</select>
          </div>
          <div class="field">
            <label for="pr-source">${esc(t('admin.sourceType'))}</label>
            <select id="pr-source" name="source_type" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, ...['official', 'manager', 'demo'].map((s) => ({ value: s, label: t(`sourceType.${s}`) }))], '')}</select>
          </div>
        </div>
        <div class="filter-actions mt-16"><button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('admin.apply'))}</span></button></div>
      </form>
      <div data-list>${loadingHtml()}</div>
      <div class="table-foot" data-pager hidden></div>`;

    const addForm = panel.querySelector('[data-price-add]');
    const sourceType = addForm.querySelector('[name="source_type"]');
    const sourceName = addForm.querySelector('[name="source_name"]');
    const filterForm = panel.querySelector('[data-filter]');
    const listBox = panel.querySelector('[data-list]');
    const foot = panel.querySelector('[data-pager]');

    sourceType.addEventListener('change', () => {
      if (sourceType.value === 'demo') sourceName.value = t('admin.demoName');
      else sourceName.value = '';
    });

    addForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(addForm);
      const min = Number(addForm.min_price.value);
      const max = Number(addForm.max_price.value);
      const avg = Number(addForm.average_price.value);
      const payload = {
        market_id: addForm.market_id.value,
        crop_id: Number(addForm.crop_id.value),
        min_price: min,
        max_price: max,
        average_price: avg,
        unit: addForm.unit.value,
        source_type: addForm.source_type.value,
        source_name: addForm.source_name.value.trim(),
        recorded_at: addForm.recorded_at.value
      };
      if (!payload.market_id) return showError({ code: 'VALIDATION', field: 'market_id', message: 'market_id is required' }, addForm);
      if (!addForm.crop_id.value) return showError({ code: 'VALIDATION', field: 'crop_id', message: 'crop_id is required' }, addForm);
      if (addForm.min_price.value === '' || !Number.isFinite(min) || min < 0) return showError({ code: 'VALIDATION', field: 'min_price', message: 'min_price is required' }, addForm);
      if (addForm.max_price.value === '' || !Number.isFinite(max) || max < 0) return showError({ code: 'VALIDATION', field: 'max_price', message: 'max_price is required' }, addForm);
      if (addForm.average_price.value === '' || !Number.isFinite(avg) || avg < 0) return showError({ code: 'VALIDATION', field: 'average_price', message: 'average_price is required' }, addForm);
      if (min > max || avg < min || avg > max) return showError({ code: 'VALIDATION', field: 'average_price', message: t('manager.priceHint') }, addForm);
      if (!payload.source_name || payload.source_name.length < 2) return showError({ code: 'VALIDATION', field: 'source_name', message: 'source_name is required' }, addForm);
      if (!payload.recorded_at) return showError({ code: 'VALIDATION', field: 'recorded_at', message: 'recorded_at is required' }, addForm);

      const btn = addForm.querySelector('button[type="submit"]');
      setBusy(btn, true, t('common.loading'));
      try {
        await api('/admin/prices', { method: 'POST', body: payload });
        toast(t('admin.priceAdded'));
        addForm.min_price.value = '';
        addForm.max_price.value = '';
        addForm.average_price.value = '';
        setBusy(btn, false);
        state.page = 1;
        load();
      } catch (err) {
        showError(err, addForm);
        setBusy(btn, false);
      }
    });

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/admin/prices${buildQuery({ ...state, pageSize: 20 })}`);
        const rows = res.data || [];
        const html = rows.map((r) => `<tr>
          ${td(t('manager.crop'), `<div class="cell-main">${esc(cropName(r.crops || {}))}</div><span class="cell-sub">${esc(unitLabel(r.unit))}</span>`, 'cell-head')}
          ${td(t('prices.tableMarket'), esc(r.markets?.name || ''))}
          ${td(t('admin.colPrice'), `${fmtPrice(r.min_price)} / <strong>${fmtPrice(r.average_price)}</strong> / ${fmtPrice(r.max_price)}`)}
          ${td(t('admin.colRecorded'), esc(fmtDate(r.recorded_at)))}
          ${td(t('admin.colSource'), sourceBadge(r))}
          ${td(t('admin.colVerification'), verifyBadge(r.verification_status))}
          ${td(t('admin.actions'), `<div class="actions">
            ${r.verification_status !== 'verified' ? `<button type="button" class="btn btn-primary btn-sm" data-price-action="verified" data-id="${esc(r.id)}">${icon('check', 16)}<span>${esc(t('admin.verify'))}</span></button>` : ''}
            ${r.verification_status !== 'rejected' ? `<button type="button" class="btn btn-danger btn-sm" data-price-action="rejected" data-id="${esc(r.id)}">${icon('x', 16)}<span>${esc(t('admin.rejectPrice'))}</span></button>` : ''}
            ${r.verification_status !== 'unverified' ? `<button type="button" class="btn btn-secondary btn-sm" data-price-action="unverified" data-id="${esc(r.id)}">${icon('refresh', 16)}<span>${esc(t('admin.reopen'))}</span></button>` : ''}
            <button type="button" class="btn btn-ghost btn-sm" data-delete-price="${esc(r.id)}" aria-label="${esc(t('admin.deletePrice'))}">${icon('trash', 16)}</button>
          </div>`, 'cell-block')}
        </tr>`).join('');
        listBox.innerHTML = tableHtml(
          [t('manager.crop'), t('prices.tableMarket'), t('admin.colPrice'), t('admin.colRecorded'), t('admin.colSource'), t('admin.colVerification'), t('admin.actions')],
          html, t('admin.noPrices'), 'chart'
        );
        setPager(foot, res.meta, (page) => { state.page = page; load(); });
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    filterForm.addEventListener('submit', (event) => {
      event.preventDefault();
      state.verification_status = filterForm.verification_status.value;
      state.source_type = filterForm.source_type.value;
      state.page = 1;
      load();
    });

    listBox.addEventListener('click', async (event) => {
      const action = event.target.closest('[data-price-action]');
      if (action) {
        action.disabled = true;
        try {
          await api(`/admin/prices/${action.dataset.id}`, { method: 'PATCH', body: { verification_status: action.dataset.priceAction } });
          toast(t(action.dataset.priceAction === 'verified' ? 'admin.priceVerified' : 'dash.updated'));
          load();
        } catch (err) {
          showError(err);
          action.disabled = false;
        }
        return;
      }
      const del = event.target.closest('[data-delete-price]');
      if (del) {
        if (!window.confirm(t('admin.deletePriceConfirm'))) return;
        del.disabled = true;
        try {
          await api(`/admin/prices/${del.dataset.deletePrice}`, { method: 'DELETE' });
          toast(t('admin.priceDeleted'));
          load();
        } catch (err) {
          showError(err);
          del.disabled = false;
        }
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // Crops
  // -------------------------------------------------------------------------
  async function tabCrops() {
    panel.innerHTML = `
      <div class="box mb-24">
        <div class="box-head"><h2>${esc(t('admin.addCrop'))}</h2></div>
        <form data-crop-form novalidate>
          <div data-form-alert hidden></div>
          <div class="form-grid">
            <div class="field">
              <label for="cr-en">${esc(t('admin.cropEn'))} <span class="req">*</span></label>
              <input id="cr-en" name="name_en" class="input" type="text" required minlength="2" maxlength="80">
            </div>
            <div class="field">
              <label for="cr-ne">${esc(t('admin.cropNe'))} <span class="req">*</span></label>
              <input id="cr-ne" name="name_ne" class="input" type="text" required maxlength="80">
            </div>
            <div class="field">
              <label for="cr-cat">${esc(t('admin.cropCategory'))}</label>
              <select id="cr-cat" name="category" class="select">${optionsHtml(CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) })), 'vegetable')}</select>
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" class="btn btn-primary">${icon('plus', 18)}<span>${esc(t('admin.addCrop'))}</span></button>
          </div>
        </form>
      </div>
      <div data-list>${loadingHtml()}</div>`;

    const form = panel.querySelector('[data-crop-form]');
    const listBox = panel.querySelector('[data-list]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const rows = await getAllCrops();
        const html = rows.map((c) => `<tr>
          ${td(t('admin.cropNe'), `<div class="cell-main">${esc(c.name_ne)}</div><span class="cell-sub">${esc(c.name_en)}</span>`, 'cell-head')}
          ${td(t('admin.cropCategory'), esc(t(`category.${c.category}`)))}
          ${td(t('admin.status'), c.is_active ? badge(t('admin.cropActive'), 'badge-green') : badge(t('admin.cropHidden'), 'badge-plain'))}
          ${td(t('admin.actions'), `<button type="button" class="btn btn-secondary btn-sm" data-toggle-crop="${esc(c.id)}" data-active="${c.is_active}">${icon(c.is_active ? 'eyeOff' : 'eye', 16)}<span>${esc(t(c.is_active ? 'admin.cropHide' : 'admin.cropShow'))}</span></button>`, 'cell-block')}
        </tr>`).join('');
        listBox.innerHTML = tableHtml([t('admin.cropNe'), t('admin.cropCategory'), t('admin.status'), t('admin.actions')], html, t('admin.noData'), 'sprout');
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearErrors(form);
      const nameEn = form.name_en.value.trim();
      const nameNe = form.name_ne.value.trim();
      if (nameEn.length < 2) return showError({ code: 'VALIDATION', field: 'name_en', message: 'name_en is required' }, form);
      if (!nameNe) return showError({ code: 'VALIDATION', field: 'name_ne', message: 'name_ne is required' }, form);
      const btn = form.querySelector('button[type="submit"]');
      setBusy(btn, true, t('common.loading'));
      try {
        await api('/admin/crops', { method: 'POST', body: { name_en: nameEn, name_ne: nameNe, category: form.category.value } });
        toast(t('admin.cropAdded'));
        form.reset();
        setBusy(btn, false);
        load();
      } catch (err) {
        showError(err, form);
        setBusy(btn, false);
      }
    });

    listBox.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-toggle-crop]');
      if (!btn) return;
      btn.disabled = true;
      try {
        await api(`/admin/crops/${btn.dataset.toggleCrop}`, { method: 'PUT', body: { is_active: btn.dataset.active !== 'true' } });
        toast(t('admin.cropUpdated'));
        load();
      } catch (err) {
        showError(err);
        btn.disabled = false;
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // Reports
  // -------------------------------------------------------------------------
  async function tabReports() {
    const state = { status: 'open', page: 1 };
    panel.innerHTML = `
      <form class="panel mb-16" data-filter novalidate>
        <div class="filters">
          <div class="field">
            <label for="rp-status">${esc(t('admin.status'))}</label>
            <select id="rp-status" name="status" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, ...['open', 'resolved', 'dismissed'].map((s) => ({ value: s, label: t(`reportStatus.${s}`) }))], state.status)}</select>
          </div>
        </div>
        <div class="filter-actions mt-16"><button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('admin.apply'))}</span></button></div>
      </form>
      <div data-list>${loadingHtml()}</div>
      <div class="table-foot" data-pager hidden></div>`;

    const form = panel.querySelector('[data-filter]');
    const listBox = panel.querySelector('[data-list]');
    const foot = panel.querySelector('[data-pager]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/admin/reports${buildQuery({ status: state.status, page: state.page, pageSize: 20 })}`);
        const rows = res.data || [];
        const html = rows.map((r) => {
          const listing = r.product_listings || {};
          const badgeCls = r.status === 'open' ? 'badge-gold' : r.status === 'resolved' ? 'badge-green' : '';
          return `<tr>
            ${td(t('admin.colListing'), `<div class="cell-main">${esc(listing.title || '—')}</div><span class="cell-sub">${esc(listing.seller_name || '')}</span>`, 'cell-head')}
            ${td(t('admin.colReason'), esc(t(`reason.${r.reason}`)))}
            ${td(t('admin.colDescription'), esc(r.description || '—'))}
            ${td(t('admin.colDate'), esc(fmtDate(r.created_at)))}
            ${td(t('admin.status'), badge(t(`reportStatus.${r.status}`), badgeCls))}
            ${td(t('admin.actions'), `<div class="actions">
              ${r.listing_id ? `<a class="btn btn-secondary btn-sm" href="/pages/product.html?id=${encodeURIComponent(r.listing_id)}" target="_blank" rel="noopener">${icon('eye', 16)}</a>` : ''}
              ${r.status !== 'resolved' ? `<button type="button" class="btn btn-primary btn-sm" data-report-status="resolved" data-id="${esc(r.id)}">${esc(t('admin.resolve'))}</button>` : ''}
              ${r.status !== 'dismissed' ? `<button type="button" class="btn btn-secondary btn-sm" data-report-status="dismissed" data-id="${esc(r.id)}">${esc(t('admin.dismiss'))}</button>` : ''}
              ${r.status !== 'open' ? `<button type="button" class="btn btn-ghost btn-sm" data-report-status="open" data-id="${esc(r.id)}">${esc(t('admin.reportOpen'))}</button>` : ''}
            </div>`, 'cell-block')}
          </tr>`;
        }).join('');
        listBox.innerHTML = tableHtml(
          [t('admin.colListing'), t('admin.colReason'), t('admin.colDescription'), t('admin.colDate'), t('admin.status'), t('admin.actions')],
          html, t('admin.noReports'), 'flag'
        );
        setPager(foot, res.meta, (page) => { state.page = page; load(); });
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.status = form.status.value;
      state.page = 1;
      load();
    });

    listBox.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-report-status]');
      if (!btn) return;
      btn.disabled = true;
      try {
        await api(`/admin/reports/${btn.dataset.id}`, { method: 'PATCH', body: { status: btn.dataset.reportStatus } });
        toast(t('admin.reportUpdated'));
        load();
      } catch (err) {
        showError(err);
        btn.disabled = false;
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // Contact messages
  // -------------------------------------------------------------------------
  async function tabMessages() {
    const state = { status: '', page: 1 };
    panel.innerHTML = `
      <form class="panel mb-16" data-filter novalidate>
        <div class="filters">
          <div class="field">
            <label for="ms-status">${esc(t('admin.status'))}</label>
            <select id="ms-status" name="status" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, { value: 'new', label: t('messageStatus.new') }, { value: 'read', label: t('messageStatus.read') }], '')}</select>
          </div>
        </div>
        <div class="filter-actions mt-16"><button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('admin.apply'))}</span></button></div>
      </form>
      <div data-list>${loadingHtml()}</div>
      <div class="table-foot" data-pager hidden></div>`;

    const form = panel.querySelector('[data-filter]');
    const listBox = panel.querySelector('[data-list]');
    const foot = panel.querySelector('[data-pager]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/admin/messages${buildQuery({ status: state.status, page: state.page, pageSize: 20 })}`);
        const rows = res.data || [];
        const html = rows.map((m) => `<tr>
          ${td(t('admin.colFrom'), `<div class="cell-main">${esc(m.name)}</div><span class="cell-sub">${esc(m.email)}${m.phone ? ` · ${esc(m.phone)}` : ''}</span>`, 'cell-head')}
          ${td(t('admin.colSubject'), esc(m.subject))}
          ${td(t('admin.colMessage'), `<span style="white-space:pre-line">${esc(m.message)}</span>`)}
          ${td(t('admin.colDate'), esc(fmtDate(m.created_at)))}
          ${td(t('admin.status'), badge(t(`messageStatus.${m.status}`), m.status === 'new' ? 'badge-gold' : ''))}
          ${td(t('admin.actions'), `<button type="button" class="btn ${m.status === 'new' ? 'btn-primary' : 'btn-secondary'} btn-sm" data-msg-status="${m.status === 'new' ? 'read' : 'new'}" data-id="${esc(m.id)}">${esc(t(m.status === 'new' ? 'admin.markRead' : 'admin.markNew'))}</button>`, 'cell-block')}
        </tr>`).join('');
        listBox.innerHTML = tableHtml(
          [t('admin.colFrom'), t('admin.colSubject'), t('admin.colMessage'), t('admin.colDate'), t('admin.status'), t('admin.actions')],
          html, t('admin.noMessages'), 'mail'
        );
        setPager(foot, res.meta, (page) => { state.page = page; load(); });
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.status = form.status.value;
      state.page = 1;
      load();
    });

    listBox.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-msg-status]');
      if (!btn) return;
      btn.disabled = true;
      try {
        await api(`/admin/messages/${btn.dataset.id}`, { method: 'PATCH', body: { status: btn.dataset.msgStatus } });
        toast(t('admin.messageUpdated'));
        load();
      } catch (err) {
        showError(err);
        btn.disabled = false;
      }
    });

    load();
  }

  // -------------------------------------------------------------------------
  // Activity (audit log)
  // -------------------------------------------------------------------------
  async function tabActivity() {
    const state = { entity_type: '', page: 1 };
    panel.innerHTML = `
      <form class="panel mb-16" data-filter novalidate>
        <div class="filters">
          <div class="field">
            <label for="ac-entity">${esc(t('admin.colEntity'))}</label>
            <select id="ac-entity" name="entity_type" class="select">${optionsHtml([{ value: '', label: t('admin.allStatuses') }, ...ENTITIES.map((e) => ({ value: e, label: e }))], '')}</select>
          </div>
        </div>
        <div class="filter-actions mt-16"><button type="submit" class="btn btn-primary">${icon('search', 18)}<span>${esc(t('admin.apply'))}</span></button></div>
      </form>
      <div data-list>${loadingHtml()}</div>
      <div class="table-foot" data-pager hidden></div>`;

    const form = panel.querySelector('[data-filter]');
    const listBox = panel.querySelector('[data-list]');
    const foot = panel.querySelector('[data-pager]');

    async function load() {
      listBox.innerHTML = loadingHtml();
      try {
        const res = await api(`/admin/activity${buildQuery({ entity_type: state.entity_type, page: state.page, pageSize: 30 })}`);
        const rows = res.data || [];
        const html = rows.map((r) => `<tr>
          ${td(t('admin.colTime'), esc(fmtDateTime(r.created_at)), 'cell-head')}
          ${td(t('admin.colActor'), esc(r.actor?.full_name || t('admin.systemActor')))}
          ${td(t('admin.colAction'), esc(r.action))}
          ${td(t('admin.colEntity'), esc(r.entity_type))}
          ${td(t('admin.colEntity'), `<span class="small muted">${esc(String(r.entity_id || '').slice(0, 8))}</span>`)}
        </tr>`).join('');
        listBox.innerHTML = tableHtml(
          [t('admin.colTime'), t('admin.colActor'), t('admin.colAction'), t('admin.colEntity'), 'ID'],
          html, t('admin.noActivity'), 'clock'
        );
        setPager(foot, res.meta, (page) => { state.page = page; load(); });
      } catch (err) {
        console.error(err);
        listBox.innerHTML = emptyHtml({ title: t('common.somethingWrong'), iconName: 'alert' });
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      state.entity_type = form.entity_type.value;
      state.page = 1;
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
      if (name === 'overview') await tabOverview();
      else if (name === 'users') await tabUsers();
      else if (name === 'requests') await tabRequests();
      else if (name === 'markets') await tabMarkets();
      else if (name === 'listings') await tabListings();
      else if (name === 'prices') await tabPrices();
      else if (name === 'crops') await tabCrops();
      else if (name === 'reports') await tabReports();
      else if (name === 'messages') await tabMessages();
      else if (name === 'activity') await tabActivity();
      else {
        panel.innerHTML = `<div data-profile></div>`;
        await mountProfile(panel.querySelector('[data-profile]'));
      }
    } catch (err) {
      console.error(err);
      panel.innerHTML = emptyHtml({ title: t('common.somethingWrong'), text: err?.code === 'FORBIDDEN' ? t('errors.FORBIDDEN') : '', iconName: 'alert' });
    }
  }

  window.addEventListener('hashchange', () => show(window.location.hash.slice(1) || 'overview'));
  show(window.location.hash.slice(1) || 'overview');
}
