// Marketplace page: search, filters and crop cards.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { mountMarketplace } from '../components/marketplace.js';

export default async function marketplace(main) {
  const q = new URLSearchParams(window.location.search);
  main.innerHTML = `<div class="wrap">
    <div class="page-head">
      <a class="breadcrumb" href="/">${icon('home', 16)}<span>${t('nav.home')}</span></a>
      <h1>${t('mp.title')}</h1>
      <p>${t('mp.subtitle')}</p>
    </div>
    <section class="tab-panel" data-mp></section>
    <div class="note mb-24">
      ${icon('sprout', 20)}
      <div class="row-between grow">
        <span>${t('mp.cta')}</span>
        <a class="btn btn-gold btn-sm" href="/pages/register.html?role=farmer">${icon('sell', 16)}<span>${t('home.ctaSell')}</span></a>
      </div>
    </div>
  </div>`;

  await mountMarketplace(main.querySelector('[data-mp]'), {
    initial: {
      q: q.get('q') || '',
      crop_id: q.get('crop_id') || '',
      district: q.get('district') || '',
      municipality: q.get('municipality') || '',
      min_quantity: q.get('min_quantity') || '',
      max_price: q.get('max_price') || '',
      sort: q.get('sort') || 'newest',
      page: q.get('page') || 1
    }
  });
}
