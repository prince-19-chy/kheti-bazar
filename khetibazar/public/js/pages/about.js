// About page with data-source explanation and terms/privacy (#terms).
import { t } from '../language.js';
import { icon } from '../icons.js';
import { esc } from '../ui.js';

export default async function about(main) {
  main.innerHTML = `<div class="wrap">
    <div class="page-head">
      <a class="breadcrumb" href="/">${icon('home', 16)}<span>${t('nav.home')}</span></a>
      <h1>${t('about.title')}</h1>
      <p>${t('about.subtitle')}</p>
    </div>

    <section class="tab-panel">
      <div class="dash-grid">
        <div class="box">
          <h2>${icon('sprout', 20)} ${esc(t('about.missionTitle'))}</h2>
          <p>${esc(t('about.missionText'))}</p>
        </div>
        <div class="box">
          <h2>${icon('info', 20)} ${esc(t('about.demoTitle'))}</h2>
          <p>${esc(t('about.demoText'))}</p>
        </div>
      </div>

      <div class="card-grid mt-24">
        <article class="box">
          <h3>${esc(t('about.farmersTitle'))}</h3>
          <p>${esc(t('about.farmersText'))}</p>
        </article>
        <article class="box">
          <h3>${esc(t('about.buyersTitle'))}</h3>
          <p>${esc(t('about.buyersText'))}</p>
        </article>
        <article class="box">
          <h3>${esc(t('about.managersTitle'))}</h3>
          <p>${esc(t('about.managersText'))}</p>
        </article>
      </div>

      <div class="box mt-24">
        <h2>${esc(t('about.dataTitle'))}</h2>
        <div class="stack">
          <div class="row"><span class="badge badge-green">${esc(t('sourceType.official'))}</span><span class="muted">${esc(t('about.govtText'))}</span></div>
          <div class="row"><span class="badge badge-plain">${esc(t('sourceType.manager'))}</span><span class="muted">${esc(t('about.managersText'))}</span></div>
          <div class="row"><span class="badge badge-gold">${esc(t('sourceType.demo'))}</span><span class="muted">${esc(t('about.demoText'))}</span></div>
        </div>
        <p class="mt-16">${esc(t('about.dataText'))}</p>
      </div>

      <div class="box mt-24">
        <h2>${icon('shield', 20)} ${esc(t('about.govtTitle'))}</h2>
        <p>${esc(t('about.govtText'))}</p>
        <div class="row mt-16">
          <a class="btn btn-secondary btn-sm" href="https://moald.gov.np" target="_blank" rel="noopener noreferrer">${icon('arrow', 16)}<span>${esc(t('footer.govtMoald'))}</span></a>
          <a class="btn btn-secondary btn-sm" href="https://ampis.gov.np" target="_blank" rel="noopener noreferrer">${icon('arrow', 16)}<span>${esc(t('footer.govtAmpis'))}</span></a>
          <a class="btn btn-secondary btn-sm" href="https://doa.gov.np" target="_blank" rel="noopener noreferrer">${icon('arrow', 16)}<span>${esc(t('footer.govtDoa'))}</span></a>
        </div>
      </div>

      <div class="box mt-24" id="terms">
        <h2>${icon('flag', 20)} ${esc(t('about.termsTitle'))}</h2>
        <div class="stack muted">
          <p>${esc(t('about.termsP1'))}</p>
          <p>${esc(t('about.termsP2'))}</p>
          <p>${esc(t('about.termsP3'))}</p>
          <p>${esc(t('about.termsP4'))}</p>
        </div>
      </div>

      <div class="cta-band mt-32">
        <div>
          <h2>${esc(t('about.ctaTitle'))}</h2>
          <p>${esc(t('brand.tagline'))}</p>
        </div>
        <div class="row">
          <a class="btn btn-gold btn-lg" href="/pages/register.html">${esc(t('about.ctaRegister'))}</a>
          <a class="btn btn-secondary btn-lg" href="/pages/prices.html">${esc(t('about.ctaPrices'))}</a>
        </div>
      </div>
    </section>
  </div>`;
}
