// Listing card and market price row used on several pages.
import { t } from '../language.js';
import { icon } from '../icons.js';
import {
  esc, fmtPrice, fmtQty, fmtDate, unitLabel, cropName, cropSlug, listingImage, listingFallback,
  imgTag, telLink, waLink, sourceBadge, verifyBadge
} from '../ui.js';

export function listingCard(l) {
  const url = `/pages/product.html?id=${encodeURIComponent(l.id)}`;
  const crop = l.crops || {};
  const hasPrice = l.expected_price !== null && l.expected_price !== undefined;
  const price = hasPrice
    ? `${fmtPrice(l.expected_price)}<small> / ${esc(unitLabel(l.price_unit || l.unit))}</small>`
    : `<span class="muted">${esc(t('mp.noPrice'))}</span>`;
  const waText = t('product.whatsappMessage', { name: l.seller_name || '', title: l.title || '' });

  return `<article class="product-card">
    <a class="product-media" href="${url}" aria-label="${esc(l.title)}">
      ${imgTag(listingImage(l), cropName(crop) || l.title || '', '', listingFallback(l))}
      <span class="badge badge-gold crop-tag">${esc(cropName(crop))}</span>
    </a>
    <div class="product-body">
      <a class="product-title" href="${url}">${esc(l.title)}</a>
      <div class="product-facts">
        <span class="product-fact">${icon('pin', 16)}<span>${esc(l.municipality)}, ${esc(l.district)}</span></span>
        <span class="product-fact">${icon('sprout', 16)}<span>${esc(t('mp.qtyLabel'))}: <strong>${fmtQty(l.quantity)} ${esc(unitLabel(l.unit))}</strong></span></span>
      </div>
      <div class="product-price">${price}</div>
      <div class="product-foot">
        <span class="product-seller">${esc(t('mp.seller'))}<strong>${esc(l.seller_name || '')}</strong></span>
        <span class="small muted">${esc(fmtDate(l.created_at))}</span>
      </div>
    </div>
    <div class="product-actions">
      <a class="btn btn-primary btn-sm" href="${esc(telLink(l.contact_phone))}">${icon('phone', 16)}<span>${esc(t('common.call'))}</span></a>
      <a class="btn btn-wa btn-sm" href="${esc(waLink(l.contact_phone, waText))}" target="_blank" rel="noopener">${icon('whatsapp', 16)}<span>${esc(t('common.whatsapp'))}</span></a>
    </div>
  </article>`;
}

export function priceHead() {
  return `<div class="price-row head">
    <div>${esc(t('prices.crop'))}</div>
    <div>${esc(t('prices.tableAverage'))}</div>
    <div>${esc(t('prices.tableMarket'))} / ${esc(t('prices.district'))}</div>
    <div>${esc(t('prices.tableDate'))}</div>
    <div>${esc(t('prices.tableSource'))}</div>
  </div>`;
}

export function priceRow(row) {
  const crop = row.crops || {};
  const market = row.markets || {};
  return `<div class="price-row">
    <div class="price-crop">
      <img src="/assets/img/${cropSlug(crop.name_en)}.webp" alt="" width="40" height="40" loading="lazy">
      <div>${esc(cropName(crop))}<small>${esc(row.markets?.name || '')}</small></div>
    </div>
    <div class="price-avg">${fmtPrice(row.average_price)}<small> / ${esc(unitLabel(row.unit))}</small></div>
    <div class="price-meta p-market">${esc(market.name || '')}<br><span class="small muted">${esc(market.district || '')}</span></div>
    <div class="price-meta p-date">${esc(fmtDate(row.recorded_at))}</div>
    <div class="price-source">${sourceBadge(row)}${verifyBadge(row.verification_status)}</div>
  </div>`;
}
