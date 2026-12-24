// Market price comparison page.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { mountPriceCompare } from '../components/priceCompare.js';

export default async function prices(main) {
  const params = new URLSearchParams(window.location.search);
  main.innerHTML = `<div class="wrap">
    <div class="page-head">
      <a class="breadcrumb" href="/">${icon('home', 16)}<span>${t('nav.home')}</span></a>
      <h1>${t('prices.title')}</h1>
      <p>${t('prices.subtitle')}</p>
    </div>
    <section class="tab-panel" data-compare></section>
  </div>`;

  await mountPriceCompare(main.querySelector('[data-compare]'), {
    recent: true,
    initial: {
      crop_id: params.get('crop_id') || '',
      district: params.get('district') || '',
      markets: (params.get('markets') || '').split(',').filter(Boolean)
    }
  });
}
