// Entry point for every page. Builds the shared header/footer, then runs the page module.
import { initLanguage, t } from './language.js';
import { getConfig } from './api.js';
import { setStorageBase, emptyHtml } from './ui.js';

const page = document.body.dataset.page || 'home';
const TITLES = {
  prices: 'prices.title', marketplace: 'mp.title', login: 'auth.loginTitle', register: 'auth.registerTitle',
  about: 'about.title', contact: 'contact.title', farmer: 'role.farmer', buyer: 'role.buyer',
  manager: 'role.market_manager', admin: 'role.admin'
};

async function boot() {
  await initLanguage();
  document.title = page === 'home' || !TITLES[page]
    ? `${t('brand.name')} — ${t('brand.tagline')}`
    : `${t(TITLES[page])} | ${t('brand.name')}`;
  const [shell, config] = await Promise.all([import('./components/shell.js'), getConfig()]);
  setStorageBase(config.storage_public_url || '');
  shell.renderHeader(page);
  shell.renderMobileNav(page);
  shell.renderFooter();

  const main = document.getElementById('main');
  if (!main) return;
  try {
    const mod = await import(`./pages/${page}.js`);
    await mod.default(main);
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="wrap section-tight">${emptyHtml({ title: t('common.somethingWrong'), text: '', iconName: 'alert' })}</div>`;
  }
}

boot();
