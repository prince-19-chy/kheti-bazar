// Site chrome: header, mobile bottom navigation, footer.
import { t, getLang, wireLanguageSwitch } from '../language.js';
import { icon } from '../icons.js';
import { getSession } from '../api.js';
import { roleHome } from '../auth.js';
import { esc, fmtNumber } from '../ui.js';

const NAV_ITEMS = [
  { id: 'home', href: '/', key: 'nav.home' },
  { id: 'prices', href: '/pages/prices.html', key: 'nav.prices' },
  { id: 'buy', href: '/pages/marketplace.html', key: 'nav.buy' }
];

function shortName(name) {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  return first.length > 14 ? `${first.slice(0, 13)}…` : first;
}

export function renderHeader(page) {
  const skip = document.querySelector('.skip-link');
  if (skip) skip.textContent = t('a11y.skip');
  const host = document.getElementById('site-header');
  if (!host) return;
  const profile = getSession()?.profile || null;
  const lang = getLang();
  const dashHref = profile ? roleHome(profile.role) : '/pages/login.html';

  const links = NAV_ITEMS.map((item) =>
    `<a class="nav-link ${page === item.id ? 'active' : ''}" href="${item.href}" ${page === item.id ? 'aria-current="page"' : ''}>${esc(t(item.key))}</a>`
  ).join('');

  host.innerHTML = `<header class="site-header">
    <div class="wrap header-inner">
      <a class="logo" href="/" aria-label="${esc(t('brand.name'))} — ${esc(t('brand.tagline'))}">
        <img class="logo-mark" src="/assets/logo.svg" alt="" width="40" height="40">
        <span class="brand-text">
          <span class="brand-name">${esc(t('brand.name'))}</span>
          <span class="brand-sub">${esc(t('brand.sub'))}</span>
        </span>
      </a>
      <nav class="nav-desktop" aria-label="${esc(t('nav.menu'))}">${links}</nav>
      <div class="header-actions">
        <div class="lang-switch" role="group" aria-label="${esc(t('a11y.language'))}">
          <button type="button" class="lang-btn ${lang === 'ne' ? 'active' : ''}" data-lang="ne" aria-pressed="${lang === 'ne'}">नेपाली</button>
          <button type="button" class="lang-btn ${lang === 'en' ? 'active' : ''}" data-lang="en" aria-pressed="${lang === 'en'}">EN</button>
        </div>
        ${profile
          ? `<a class="header-user" href="${dashHref}">${icon('user', 18)}<span>${esc(shortName(profile.full_name))}</span></a>`
          : `<a class="btn btn-primary header-login" href="/pages/login.html">${esc(t('nav.login'))}</a>`}
      </div>
    </div>
  </header>`;

  wireLanguageSwitch(host);
}

export function renderMobileNav(page) {
  const host = document.getElementById('site-mobile-nav');
  if (!host) return;
  const profile = getSession()?.profile || null;
  const sellHref = profile?.role === 'farmer' ? '/pages/farmer.html#add' : '/pages/register.html?role=farmer';
  const accountHref = profile ? roleHome(profile.role) : '/pages/login.html';
  const items = [
    { id: 'home', href: '/', label: t('nav.home'), iconName: 'home' },
    { id: 'prices', href: '/pages/prices.html', label: t('nav.prices'), iconName: 'chart' },
    { id: 'buy', href: '/pages/marketplace.html', label: t('nav.buy'), iconName: 'cart' },
    { id: 'sell', href: sellHref, label: t('nav.sell'), iconName: 'sell' },
    { id: 'account', href: accountHref, label: profile ? t('nav.account') : t('nav.login'), iconName: 'user' }
  ];
  host.innerHTML = `<nav class="mobile-nav" aria-label="${esc(t('nav.menu'))}">
    <div class="mobile-nav-inner">
      ${items.map((item) => `<a class="mobile-nav-item ${page === item.id ? 'active' : ''}" href="${item.href}">
        ${icon(item.iconName, 22)}<span>${esc(item.label)}</span>
      </a>`).join('')}
    </div>
  </nav>`;
}

export function renderFooter() {
  const host = document.getElementById('site-footer');
  if (!host) return;
  const year = new Date().getFullYear();
  host.innerHTML = `<footer class="site-footer">
    <div class="wrap">
      <div class="footer-main">
        <div class="footer-brand">
          <a class="logo" href="/">
            <img class="logo-mark" src="/assets/logo.svg" alt="" width="40" height="40">
            <span class="brand-text">
              <span class="brand-name">${esc(t('brand.name'))}</span>
              <span class="brand-sub">${esc(t('brand.sub'))}</span>
            </span>
          </a>
          <p>${esc(t('brand.tagline'))}</p>
        </div>
        <div class="footer-col">
          <div class="footer-title">${esc(t('footer.platform'))}</div>
          <ul>
            <li><a class="footer-link" href="/">${esc(t('nav.home'))}</a></li>
            <li><a class="footer-link" href="/pages/prices.html">${esc(t('nav.prices'))}</a></li>
            <li><a class="footer-link" href="/pages/marketplace.html">${esc(t('nav.buy'))}</a></li>
            <li><a class="footer-link" href="/pages/about.html">${esc(t('footer.about'))}</a></li>
            <li><a class="footer-link" href="/pages/contact.html">${esc(t('footer.contact'))}</a></li>
            <li><a class="footer-link" href="/pages/about.html#terms">${esc(t('footer.terms'))}</a></li>
          </ul>
        </div>
        <div class="footer-col">
          <div class="footer-title">${esc(t('footer.marketLinks'))}</div>
          <ul>
            <li><a class="footer-link" href="/pages/register.html?role=farmer">${esc(t('nav.sell'))}</a></li>
            <li><a class="footer-link" href="/pages/register.html?role=buyer">${esc(t('auth.roleBuyer'))}</a></li>
            <li><a class="footer-link" href="/pages/login.html">${esc(t('nav.login'))}</a></li>
            <li><a class="footer-link" href="/pages/prices.html">${esc(t('prices.title'))}</a></li>
          </ul>
        </div>
        <div class="footer-col footer-govt-col">
          <div class="footer-title">${esc(t('footer.govt'))}</div>
          <ul>
            <li><a class="footer-link" href="https://moald.gov.np" target="_blank" rel="noopener noreferrer">${icon('arrow', 14)}${esc(t('footer.govtMoald'))}</a></li>
            <li><a class="footer-link" href="https://ampis.gov.np" target="_blank" rel="noopener noreferrer">${icon('arrow', 14)}${esc(t('footer.govtAmpis'))}</a></li>
            <li><a class="footer-link" href="https://doa.gov.np" target="_blank" rel="noopener noreferrer">${icon('arrow', 14)}${esc(t('footer.govtDoa'))}</a></li>
          </ul>
          <p class="footer-note">${esc(t('footer.govtNote'))}</p>
        </div>
      </div>
      <div class="footer-bottom">
        <p>${esc(t('footer.rights').replace('2026', String(year)))}</p>
        <p>${esc(t('footer.demo'))}</p>
      </div>
    </div>
  </footer>`;
}

// Demo helper used by dev tools only; keeps number formatting consistent in aria labels.
export function formatCount(value) {
  return fmtNumber(value, 0);
}
