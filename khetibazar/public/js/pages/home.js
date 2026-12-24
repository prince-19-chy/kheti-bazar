// Home page: hero, market price preview, latest crops, how it works, CTA.
import { t } from '../language.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import {
  esc, fmtPrice, fmtDate, digits, loadingHtml, emptyHtml, cropName, cropSlug, unitLabel,
  demoBanner, sourceBadge, verifyBadge
} from '../ui.js';
import { listingCard } from '../components/listing.js';

function renderPreview(box, rows, crops) {
  if (!rows.length) {
    box.innerHTML = emptyHtml({ title: t('home.emptyPrices'), iconName: 'chart' });
    return;
  }
  const cropIds = new Set(rows.map((r) => r.crop_id));
  const withData = crops.filter((c) => cropIds.has(c.id));
  const tomato = withData.find((c) => c.name_en === 'Tomato');
  let activeId = tomato ? tomato.id : withData[0].id;

  const draw = () => {
    const list = rows
      .filter((r) => r.crop_id === activeId)
      .sort((a, b) => Number(b.average_price) - Number(a.average_price));
    box.innerHTML = `
      <div class="chip-row mb-16" role="group" aria-label="${esc(t('prices.crop'))}">
        ${withData.map((c) => `<button type="button" class="chip" data-crop="${c.id}" aria-pressed="${c.id === activeId}">${esc(cropName(c))}</button>`).join('')}
      </div>
      <div class="price-preview">
        <div class="price-row head">
          <div>${esc(t('prices.tableMarket'))}</div>
          <div>${esc(t('prices.tableAverage'))}</div>
          <div>${esc(t('prices.tableRange'))}</div>
          <div>${esc(t('prices.tableDate'))}</div>
          <div>${esc(t('prices.tableSource'))}</div>
        </div>
        ${list.map((r) => `<div class="price-row">
          <div class="price-crop">
            <img src="/assets/img/${cropSlug(r.crops?.name_en)}.webp" alt="" width="40" height="40" loading="lazy">
            <div>${esc(r.markets?.name || '')}<small>${esc(r.markets?.district || '')}</small></div>
          </div>
          <div class="price-avg">${fmtPrice(r.average_price)}<small> / ${esc(unitLabel(r.unit))}</small></div>
          <div class="price-meta p-market">${fmtPrice(r.min_price)} – ${fmtPrice(r.max_price)}</div>
          <div class="price-meta p-date">${esc(fmtDate(r.recorded_at))}</div>
          <div class="price-source">${sourceBadge(r)}${verifyBadge(r.verification_status)}</div>
        </div>`).join('')}
      </div>
      <div class="mt-16">
        <a class="btn btn-outline-green" href="/pages/prices.html?crop_id=${activeId}">${esc(t('home.previewLink'))}${icon('arrow', 18)}</a>
      </div>`;
    box.querySelectorAll('[data-crop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeId = Number(btn.dataset.crop);
        draw();
      });
    });
  };
  draw();
}

export default async function home(main) {
  main.innerHTML = `
    <section class="hero">
      <div class="wrap hero-grid">
        <div>
          <span class="hero-badge"><span class="dot"></span>${esc(t('home.eyebrow'))}</span>
          <h1>${esc(t('home.title'))}</h1>
          <p class="hero-lead">${esc(t('home.subtitle'))}</p>
          <div class="hero-actions">
            <a class="btn btn-primary btn-lg" href="/pages/prices.html">${icon('chart', 20)}<span>${esc(t('home.ctaPrices'))}</span></a>
            <a class="btn btn-gold btn-lg" href="/pages/register.html?role=farmer">${icon('sprout', 20)}<span>${esc(t('home.ctaSell'))}</span></a>
          </div>
          <div class="hero-trust">
            <span>${icon('check', 18)}${esc(t('home.trust1'))}</span>
            <span>${icon('check', 18)}${esc(t('home.trust2'))}</span>
            <span>${icon('check', 18)}${esc(t('home.trust3'))}</span>
          </div>
        </div>
        <div class="hero-media">
          <div class="hero-media-frame">
            <img src="/assets/img/hero.webp" alt="${esc(t('brand.tagline'))}" width="720" height="540" fetchpriority="high">
          </div>
          <div class="hero-chip">
            <span class="icon-box">${icon('sprout', 20)}</span>
            <span>${esc(t('home.heroChip'))}</span>
          </div>
        </div>
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap">
        <div class="section-head">
          <div>
            <span class="eyebrow">${esc(t('nav.prices'))}</span>
            <h2>${esc(t('home.previewTitle'))}</h2>
            <p>${esc(t('home.previewSubtitle'))}</p>
          </div>
          <a class="link-arrow" href="/pages/prices.html">${esc(t('home.previewLink'))}${icon('arrow', 18)}</a>
        </div>
        <div class="mb-16">${demoBanner()}</div>
        <div data-preview>${loadingHtml()}</div>
      </div>
    </section>

    <section class="section section-tint">
      <div class="wrap">
        <div class="section-head">
          <div>
            <span class="eyebrow">${esc(t('nav.buy'))}</span>
            <h2>${esc(t('home.productsTitle'))}</h2>
            <p>${esc(t('home.productsSubtitle'))}</p>
          </div>
          <a class="link-arrow" href="/pages/marketplace.html">${esc(t('home.productsLink'))}${icon('arrow', 18)}</a>
        </div>
        <div data-products>${loadingHtml()}</div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="section-head">
          <div>
            <span class="eyebrow">${esc(t('brand.name'))}</span>
            <h2>${esc(t('home.howTitle'))}</h2>
            <p>${esc(t('home.howSubtitle'))}</p>
          </div>
        </div>
        <div class="steps">
          <article class="step">
            <div class="step-top"><span class="step-num">${digits(1)}</span><span class="step-icon">${icon('chart', 22)}</span></div>
            <h3>${esc(t('home.step1Title'))}</h3>
            <p>${esc(t('home.step1Text'))}</p>
          </article>
          <article class="step">
            <div class="step-top"><span class="step-num">${digits(2)}</span><span class="step-icon">${icon('sprout', 22)}</span></div>
            <h3>${esc(t('home.step2Title'))}</h3>
            <p>${esc(t('home.step2Text'))}</p>
          </article>
          <article class="step">
            <div class="step-top"><span class="step-num">${digits(3)}</span><span class="step-icon">${icon('phone', 22)}</span></div>
            <h3>${esc(t('home.step3Title'))}</h3>
            <p>${esc(t('home.step3Text'))}</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section-tight">
      <div class="wrap">
        <div class="cta-band">
          <div>
            <h2>${esc(t('home.ctaTitle'))}</h2>
            <p>${esc(t('home.ctaText'))}</p>
          </div>
          <a class="btn btn-gold btn-lg" href="/pages/register.html?role=farmer">${esc(t('home.ctaButton'))}</a>
        </div>
      </div>
    </section>`;

  const previewBox = main.querySelector('[data-preview]');
  const productsBox = main.querySelector('[data-products]');

  const pricesTask = (async () => {
    try {
      const [compareRes, cropRes] = await Promise.all([
        api('/prices/compare', { auth: false }),
        api('/crops', { auth: false })
      ]);
      renderPreview(previewBox, compareRes.data || [], cropRes.data || []);
    } catch (err) {
      console.error(err);
      previewBox.innerHTML = emptyHtml({ title: t('home.emptyPrices'), iconName: 'chart' });
    }
  })();

  const productsTask = (async () => {
    try {
      const res = await api('/listings?pageSize=6&sort=newest', { auth: false });
      const rows = res.data || [];
      productsBox.innerHTML = rows.length
        ? `<div class="card-grid">${rows.map(listingCard).join('')}</div>`
        : emptyHtml({
            title: t('home.emptyProducts'),
            iconName: 'cart',
            cta: `<a class="btn btn-primary" href="/pages/register.html?role=farmer">${esc(t('home.emptyProductsCta'))}</a>`
          });
    } catch (err) {
      console.error(err);
      productsBox.innerHTML = emptyHtml({ title: t('home.emptyProducts'), iconName: 'cart' });
    }
  })();

  await Promise.all([pricesTask, productsTask]);
}
