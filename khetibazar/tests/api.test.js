// API tests: runs the real Express app (routes, middleware, validators, helpers)
// against an in-memory Supabase double that applies the same access rules.
const test = require('node:test');
const assert = require('node:assert/strict');

const configPath = require.resolve('../server/config/supabase');
const fake = require('./helpers/fakeSupabase');
require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: fake };

const app = require('../server/app');

let server;
let base;
let demo;

async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (_) { json = { raw: text }; }
  return { status: res.status, body: json };
}

async function login(email, password = 'Demo@1234') {
  const r = await api('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, `login failed for ${email}: ${JSON.stringify(r.body)}`);
  return r.body.data;
}

test.before(async () => {
  demo = fake.seedDemo();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('public catalogue endpoints and health check', async () => {
  const health = await api('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.data.ok, true);

  const crops = await api('GET', '/api/crops');
  assert.equal(crops.status, 200);
  assert.equal(crops.body.data.length, 8);
  assert.equal(crops.body.data.find((c) => c.name_en === 'Tomato').name_ne, 'गोलभेडा');

  const markets = await api('GET', '/api/markets?district=Sunsari');
  assert.equal(markets.status, 200);
  assert.ok(markets.body.data.length >= 3);
  assert.ok(markets.body.data.every((m) => m.district === 'Sunsari'));

  const one = await api('GET', `/api/markets/${demo.markets[0].id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.data.name, 'Biratnagar Market');

  const missing = await api('GET', '/api/markets/00000000-0000-4000-8000-000000000000');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');

  const unknown = await api('GET', '/api/nope');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error.code, 'NOT_FOUND');
});

test('market prices: list, compare, filter and label demo data', async () => {
  const tomatoId = demo.crops.find((c) => c.name_en === 'Tomato').id;
  const list = await api('GET', `/api/prices?crop_id=${tomatoId}&district=Morang`);
  assert.equal(list.status, 200);
  assert.ok(list.body.data.length >= 1);
  assert.ok(list.body.data.every((p) => p.source_type === 'demo'));
  assert.equal(list.body.data[0].source_name, 'Demo data (not live prices)');
  assert.equal(list.body.data[0].markets.name, 'Biratnagar Market');
  assert.equal(list.body.data[0].crops.name_ne, 'गोलभेडा');
  assert.ok(list.body.meta.total >= 1);

  const compare = await api('GET', `/api/prices/compare?crop_id=${tomatoId}&district=Sunsari`);
  assert.equal(compare.status, 200);
  const names = compare.body.data.map((r) => r.markets.name).sort();
  assert.deepEqual(names, ['Dharan Market', 'Inaruwa Market', 'Itahari Market']);
  assert.equal(compare.body.summary.count, 3);
  assert.equal(compare.body.summary.min, 44);
  assert.equal(compare.body.summary.max, 48);
  assert.equal(compare.body.summary.average, 45.67);

  const bad = await api('GET', '/api/prices?crop_id=abc');
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'VALIDATION');

  const history = await api('GET', '/api/prices/history');
  assert.equal(history.status, 401);

  const absent = await api('GET', '/api/prices/compare?crop_id=9999');
  assert.equal(absent.status, 200);
  assert.deepEqual(absent.body.data, []);
  assert.equal(absent.body.summary.count, 0);
  assert.equal(absent.body.summary.average, null);
});

let newFarmer;
let newFarmerSession;
let newFarmerToken;
let listingId;
let listingImagePath;
let buyerSession;
let otherBuyer;
let enquiryId;

test('registration, validation and login for a new farmer', async () => {
  const bad = await api('POST', '/api/auth/register', { body: { email: 'not-an-email', password: 'short' } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'VALIDATION');

  const weak = await api('POST', '/api/auth/register', {
    body: { full_name: 'Test Farmer', email: 'newfarmer@test.np', password: 'short', phone: '9800000099', district: 'Morang', municipality: 'Biratnagar', role: 'farmer' }
  });
  assert.equal(weak.status, 400);
  assert.equal(weak.body.error.field, 'password');

  const sneaky = await api('POST', '/api/auth/register', {
    body: { full_name: 'Test Farmer', email: 'newfarmer@test.np', password: 'GoodPass123', phone: '9800000099', district: 'Morang', municipality: 'Biratnagar', role: 'admin' }
  });
  assert.equal(sneaky.status, 400);
  assert.equal(sneaky.body.error.field, 'role');

  const ok = await api('POST', '/api/auth/register', {
    body: { full_name: 'Test Farmer', email: 'NewFarmer@Test.np', password: 'GoodPass123', phone: '980-000-0099', district: 'Morang', municipality: 'Biratnagar', role: 'farmer', preferred_language: 'en' }
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.ok(ok.body.data.session.access_token);
  assert.equal(ok.body.data.profile.role, 'farmer');
  assert.equal(ok.body.data.profile.phone, '9800000099');
  assert.equal(ok.body.data.profile.preferred_language, 'en');
  assert.equal(ok.body.data.profile.email, 'newfarmer@test.np');
  newFarmer = ok.body.data.profile;
  newFarmerSession = ok.body.data.session;
  newFarmerToken = ok.body.data.session.access_token;

  const dup = await api('POST', '/api/auth/register', {
    body: { full_name: 'Again', email: 'newfarmer@test.np', password: 'GoodPass123', phone: '9800000099', district: 'Morang', municipality: 'Biratnagar', role: 'buyer' }
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'EMAIL_TAKEN');

  const wrong = await api('POST', '/api/auth/login', { body: { email: 'newfarmer@test.np', password: 'WrongPass123' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');

  const good = await api('POST', '/api/auth/login', { body: { email: 'newfarmer@test.np', password: 'GoodPass123' } });
  assert.equal(good.status, 200);
  assert.equal(good.body.data.profile.id, newFarmer.id);

  const refreshed = await api('POST', '/api/auth/refresh', { body: { refresh_token: newFarmerSession.refresh_token } });
  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.body.data.session.access_token);
  assert.notEqual(refreshed.body.data.session.access_token, newFarmerToken);

  const badRefresh = await api('POST', '/api/auth/refresh', { body: { refresh_token: 'not-a-real-token' } });
  assert.equal(badRefresh.status, 401);
  assert.equal(badRefresh.body.error.code, 'INVALID_SESSION');

  const noProfile = await api('GET', '/api/profile');
  assert.equal(noProfile.status, 401);
});

test('profile update allows only basic fields', async () => {
  const me = await api('GET', '/api/profile', { token: newFarmerToken });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.full_name, 'Test Farmer');

  const updated = await api('PUT', '/api/profile', {
    token: newFarmerToken,
    body: { full_name: 'Test Farmer Updated', municipality: 'Itahari', preferred_language: 'ne' }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.full_name, 'Test Farmer Updated');
  assert.equal(updated.body.data.municipality, 'Itahari');

  const escalation = await api('PUT', '/api/profile', { token: newFarmerToken, body: { role: 'admin', is_active: false } });
  assert.equal(escalation.status, 400);
  assert.equal(escalation.body.error.code, 'NOTHING_TO_UPDATE');

  const invalid = await api('PUT', '/api/profile', { token: newFarmerToken, body: { phone: 'call me maybe' } });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.field, 'phone');
});

test('farmer publishes an image, creates, edits, sells and relists a listing', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  const upload = await api('POST', '/api/uploads/image', {
    token: newFarmerToken, body: { data_url: `data:image/png;base64,${png}` }
  });
  assert.equal(upload.status, 201, JSON.stringify(upload.body));
  assert.ok(upload.body.data.path.startsWith(`${newFarmer.id}/`));
  listingImagePath = upload.body.data.path;

  const fakeUpload = await api('POST', '/api/uploads/image', {
    token: newFarmerToken, body: { data_url: 'data:image/png;base64,AAAA' }
  });
  assert.equal(fakeUpload.status, 415);

  const bigUpload = await api('POST', '/api/uploads/image', {
    token: newFarmerToken, body: { data_url: `data:image/png;base64,${Buffer.alloc(1600000, 1).toString('base64')}` }
  });
  assert.equal(bigUpload.status, 413);

  const buyerUpload = await api('POST', '/api/uploads/image', {
    token: (await login('buyer@demo.test')).session.access_token, body: { data_url: `data:image/png;base64,${png}` }
  });
  assert.equal(buyerUpload.status, 403);

  const tomatoId = demo.crops.find((c) => c.name_en === 'Tomato').id;
  const baseListing = {
    crop_id: tomatoId, title: 'Organic tomatoes from Itahari', quantity: 60, unit: 'kg',
    expected_price: 47, district: 'Sunsari', municipality: 'Itahari', contact_phone: '+977 9812345678'
  };

  const badUnit = await api('POST', '/api/listings', { token: newFarmerToken, body: { ...baseListing, unit: 'bag' } });
  assert.equal(badUnit.status, 400);
  assert.equal(badUnit.body.error.field, 'unit');

  const badImage = await api('POST', '/api/listings', {
    token: newFarmerToken, body: { ...baseListing, image_path: `${demo.farmer.id}/stolen.jpg` }
  });
  assert.equal(badImage.status, 400);
  assert.equal(badImage.body.error.field, 'image_path');

  const created = await api('POST', '/api/listings', {
    token: newFarmerToken, body: { ...baseListing, image_path: listingImagePath, description: 'Fresh from the farm today' }
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  listingId = created.body.data.id;
  assert.equal(created.body.data.seller_name, 'Test Farmer Updated');
  assert.equal(created.body.data.status, 'active');
  assert.equal(created.body.data.price_unit, 'kg');
  assert.equal(created.body.data.contact_phone, '+9779812345678');

  const buyerCreate = await api('POST', '/api/listings', {
    token: (await login('buyer@demo.test')).session.access_token, body: baseListing
  });
  assert.equal(buyerCreate.status, 403);

  // Public marketplace: search, filter, sort and pagination.
  const search = await api('GET', '/api/listings?q=organic%20tomatoes');
  assert.equal(search.status, 200);
  assert.ok(search.body.data.some((l) => l.id === listingId));
  assert.ok(search.body.data.every((l) => l.crops && l.crops.name_en));
  assert.equal(search.body.meta.total, 1);

  const byDistrict = await api('GET', '/api/listings?district=Jhapa&sort=price_asc');
  assert.equal(byDistrict.status, 200);
  assert.ok(byDistrict.body.data.length >= 2);
  assert.ok(byDistrict.body.data.every((l) => l.district === 'Jhapa'));
  const prices = byDistrict.body.data.map((l) => l.expected_price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));

  const byPrice = await api('GET', '/api/listings?max_price=50&min_quantity=100');
  assert.equal(byPrice.status, 200);
  assert.ok(byPrice.body.data.every((l) => l.expected_price <= 50 && l.quantity >= 100));

  const paged = await api('GET', '/api/listings?pageSize=2&page=2');
  assert.equal(paged.status, 200);
  assert.equal(paged.body.data.length, 2);
  assert.equal(paged.body.meta.page, 2);
  assert.ok(paged.body.meta.totalPages >= 3);

  const detail = await api('GET', `/api/listings/${listingId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.title, 'Organic tomatoes from Itahari');
  assert.equal(detail.body.data.crops.name_ne, 'गोलभेडा');

  // Another user cannot edit it.
  const managerToken = (await login('manager@demo.test')).session.access_token;
  const hijack = await api('PUT', `/api/listings/${listingId}`, { token: managerToken, body: { title: 'Mine now' } });
  assert.equal(hijack.status, 403);

  const mine = await api('GET', '/api/listings/mine?status=active', { token: newFarmerToken });
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.data.map((l) => l.id), [listingId]);

  const edited = await api('PUT', `/api/listings/${listingId}`, {
    token: newFarmerToken, body: { expected_price: 49, description: 'Price updated after harvest' }
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.data.expected_price, 49);

  const badStatus = await api('PATCH', `/api/listings/${listingId}/status`, { token: newFarmerToken, body: { status: 'removed' } });
  assert.equal(badStatus.status, 400);

  const sold = await api('PATCH', `/api/listings/${listingId}/status`, { token: newFarmerToken, body: { status: 'sold' } });
  assert.equal(sold.status, 200);
  assert.equal(sold.body.data.status, 'sold');

  const hidden = await api('GET', `/api/listings/${listingId}`);
  assert.equal(hidden.status, 404, 'sold listing is not public');

  const relisted = await api('PATCH', `/api/listings/${listingId}/status`, { token: newFarmerToken, body: { status: 'active' } });
  assert.equal(relisted.status, 200);
  assert.equal(relisted.body.data.status, 'active');
  assert.ok(new Date(relisted.body.data.expires_at) > new Date());
});

test('buyer sends an enquiry and the farmer manages it', async () => {
  buyerSession = await login('buyer@demo.test');
  otherBuyer = fake.__createUser({ email: 'otherbuyer@test.np', full_name: 'Other Buyer', role: 'buyer' });
  const otherToken = fake.__sessionFor(otherBuyer.id);

  const stock = (await api('GET', `/api/listings/${listingId}`)).body.data;
  assert.ok(stock, 'listing is public before the enquiry');

  const invalid = await api('POST', '/api/enquiries', {
    token: buyerSession.session.access_token,
    body: { listing_id: listingId, buyer_name: 'Hari', contact_phone: '9800000003', required_quantity: 0 }
  });
  assert.equal(invalid.status, 400);

  const created = await api('POST', '/api/enquiries', {
    token: buyerSession.session.access_token,
    body: { listing_id: listingId, buyer_name: 'Hari Prasad Traders', contact_phone: '9800000003', required_quantity: 25, message: 'Please deliver on Friday.' }
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  enquiryId = created.body.data.id;
  assert.equal(created.body.data.status, 'pending');
  assert.equal(created.body.data.farmer_id, newFarmer.id);

  // A farmer cannot send buyer enquiries.
  const farmerAsBuyer = await api('POST', '/api/enquiries', {
    token: newFarmerToken,
    body: { listing_id: listingId, buyer_name: 'X', contact_phone: '9800000003', required_quantity: 1 }
  });
  assert.equal(farmerAsBuyer.status, 403);

  // Visibility: buyer sees own, other buyer sees none, farmer sees the enquiry.
  const buyerList = await api('GET', '/api/enquiries', { token: buyerSession.session.access_token });
  assert.equal(buyerList.status, 200);
  const buyerIds = buyerList.body.data.map((e) => e.id);
  assert.ok(buyerIds.includes(enquiryId));
  assert.ok(buyerIds.includes(fake.__store.enquiries.find((e) => e.buyer_id === demo.buyer.id).id));
  assert.ok(buyerList.body.data.every((e) => e.buyer_id === demo.buyer.id), 'buyers see only their own enquiries');

  const otherList = await api('GET', '/api/enquiries', { token: otherToken });
  assert.equal(otherList.status, 200);
  assert.equal(otherList.body.data.length, 0);
  const otherDetail = await api('GET', `/api/enquiries/${enquiryId}`, { token: otherToken });
  assert.equal(otherDetail.status, 404);

  const otherHijack = await api('PATCH', `/api/enquiries/${enquiryId}/status`, { token: otherToken, body: { status: 'accepted' } });
  assert.equal(otherHijack.status, 403);

  const buyerUpdate = await api('PATCH', `/api/enquiries/${enquiryId}/status`, { token: buyerSession.session.access_token, body: { status: 'accepted' } });
  assert.equal(buyerUpdate.status, 403);

  const farmerList = await api('GET', '/api/enquiries?status=pending', { token: newFarmerToken });
  assert.equal(farmerList.status, 200);
  assert.equal(farmerList.body.data.length, 1);
  assert.equal(farmerList.body.data[0].product_listings.title, 'Organic tomatoes from Itahari');
  assert.equal(farmerList.body.data[0].product_listings.crops.name_ne, 'गोलभेडा');

  const contacted = await api('PATCH', `/api/enquiries/${enquiryId}/status`, { token: newFarmerToken, body: { status: 'contacted' } });
  assert.equal(contacted.status, 200);
  assert.equal(contacted.body.data.status, 'contacted');

  const accepted = await api('PATCH', `/api/enquiries/${enquiryId}/status`, { token: newFarmerToken, body: { status: 'accepted' } });
  assert.equal(accepted.body.data.status, 'accepted');

  const badStatus = await api('PATCH', `/api/enquiries/${enquiryId}/status`, { token: newFarmerToken, body: { status: 'pending' } });
  assert.equal(badStatus.status, 400);
});

test('a farmer removes a listing; removed listings refuse new enquiries', async () => {
  const tomatoId = demo.crops.find((c) => c.name_en === 'Tomato').id;
  const created = await api('POST', '/api/listings', {
    token: newFarmerToken,
    body: { crop_id: tomatoId, title: 'Small tomato lot', quantity: 10, unit: 'kg', district: 'Sunsari', municipality: 'Itahari', contact_phone: '9812345678' }
  });
  assert.equal(created.status, 201);
  const id = created.body.data.id;

  const removed = await api('DELETE', `/api/listings/${id}`, { token: newFarmerToken });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.data.status, 'removed');

  const gone = await api('GET', `/api/listings/${id}`);
  assert.equal(gone.status, 404);

  const again = await api('PUT', `/api/listings/${id}`, { token: newFarmerToken, body: { title: 'Back again' } });
  assert.equal(again.status, 404);

  const enquiry = await api('POST', '/api/enquiries', {
    token: buyerSession.session.access_token,
    body: { listing_id: id, buyer_name: 'Hari', contact_phone: '9800000003', required_quantity: 5 }
  });
  assert.equal(enquiry.status, 409);
  assert.equal(enquiry.body.error.code, 'LISTING_UNAVAILABLE');
});

let managerSession;

test('market manager adds, edits and reviews prices for the assigned market only', async () => {
  managerSession = await login('manager@demo.test');
  assert.equal(managerSession.profile.role, 'market_manager');
  const token = managerSession.session.access_token;
  const dharan = demo.markets.find((m) => m.name === 'Dharan Market');
  const biratnagar = demo.markets.find((m) => m.name === 'Biratnagar Market');
  const tomatoId = demo.crops.find((c) => c.name_en === 'Tomato').id;

  const mine = await api('GET', '/api/markets/mine', { token });
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.data.map((m) => m.name), ['Dharan Market']);

  const payload = { market_id: dharan.id, crop_id: tomatoId, min_price: 42, max_price: 50, average_price: 46, unit: 'kg' };
  const otherMarket = await api('POST', '/api/prices', { token, body: { ...payload, market_id: biratnagar.id } });
  assert.equal(otherMarket.status, 403);

  const badOrder = await api('POST', '/api/prices', { token, body: { ...payload, min_price: 50, max_price: 60, average_price: 90 } });
  assert.equal(badOrder.status, 400);
  assert.equal(badOrder.body.error.code, 'VALIDATION');

  const created = await api('POST', '/api/prices', { token, body: payload });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const priceId = created.body.data.id;
  assert.equal(created.body.data.source_type, 'manager');
  assert.equal(created.body.data.verification_status, 'unverified');
  assert.equal(created.body.data.submitted_by, demo.manager.id);
  assert.equal(created.body.data.source_name, 'Dharan Market');

  // Public compare now returns the manager price (newest) for Dharan, Tomato, kg.
  const compare = await api('GET', `/api/prices/compare?crop_id=${tomatoId}&markets=${dharan.id}`);
  assert.equal(compare.status, 200);
  assert.equal(compare.body.data.length, 1);
  assert.equal(compare.body.data[0].id, priceId);
  assert.equal(compare.body.data[0].source_type, 'manager');

  const history = await api('GET', '/api/prices/history', { token });
  assert.equal(history.status, 200);
  assert.ok(history.body.data.every((p) => p.submitted_by === demo.manager.id));
  assert.ok(history.body.data.some((p) => p.id === priceId));

  const edited = await api('PUT', `/api/prices/${priceId}`, { token, body: { average_price: 47 } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.data.average_price, 47);

  const badEdit = await api('PUT', `/api/prices/${priceId}`, { token, body: { average_price: 80 } });
  assert.equal(badEdit.status, 400);

  // Manager updates their own market contact details, but not another market.
  const marketEdit = await api('PUT', `/api/markets/${dharan.id}`, { token, body: { address: 'Dharan market yard, east gate' } });
  assert.equal(marketEdit.status, 200);
  assert.equal(marketEdit.body.data.address, 'Dharan market yard, east gate');
  const otherEdit = await api('PUT', `/api/markets/${biratnagar.id}`, { token, body: { address: 'Not mine' } });
  assert.equal(otherEdit.status, 404);

  // Manager cannot verify their own price through the admin route.
  const selfVerify = await api('PATCH', `/api/admin/prices/${priceId}`, { token, body: { verification_status: 'verified' } });
  assert.equal(selfVerify.status, 403);

  // Announcements: own market only.
  const ann = await api('POST', '/api/announcements', {
    token, body: { market_id: dharan.id, title: 'Market opens at 5 AM', description: 'This week the market opens at 5 AM.' }
  });
  assert.equal(ann.status, 201);
  const annOther = await api('POST', '/api/announcements', {
    token, body: { market_id: biratnagar.id, title: 'Not my market', description: 'Should not be allowed.' }
  });
  assert.equal(annOther.status, 403);
  const publicAnn = await api('GET', '/api/announcements');
  assert.equal(publicAnn.status, 200);
  assert.ok(publicAnn.body.data.some((a) => a.title === 'Market opens at 5 AM'));
  const archived = await api('DELETE', `/api/announcements/${ann.body.data.id}`, { token });
  assert.equal(archived.status, 200);
  assert.equal(archived.body.data.is_active, false);
});

test('admin overview, users, moderation, prices, crops and activity', async () => {
  const admin = await login('admin@demo.test');
  const token = admin.session.access_token;

  const forbidden = await api('GET', '/api/admin/stats', { token: managerSession.session.access_token });
  assert.equal(forbidden.status, 403);
  const noToken = await api('GET', '/api/admin/stats');
  assert.equal(noToken.status, 401);

  const stats = await api('GET', '/api/admin/stats', { token });
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.markets, 5);
  assert.equal(stats.body.data.requests_pending, 1);
  assert.equal(stats.body.data.managers, 1);
  assert.ok(stats.body.data.users >= 7);

  const users = await api('GET', '/api/admin/users?role=farmer&q=Sita', { token });
  assert.equal(users.status, 200);
  assert.equal(users.body.data.length, 1);
  assert.equal(users.body.data[0].full_name, 'Sita Devi Sharma');
  assert.equal(users.body.data[0].email, 'farmer2@demo.test');

  // Suspend the new farmer, check the login is blocked and reactivate.
  const suspendSelf = await api('PATCH', `/api/admin/users/${admin.profile.id}/status`, { token, body: { is_active: false } });
  assert.equal(suspendSelf.status, 400);
  const suspend = await api('PATCH', `/api/admin/users/${newFarmer.id}/status`, { token, body: { is_active: false } });
  assert.equal(suspend.status, 200);
  assert.equal(suspend.body.data.is_active, false);
  const blockedLogin = await api('POST', '/api/auth/login', { body: { email: 'newfarmer@test.np', password: 'GoodPass123' } });
  assert.equal(blockedLogin.status, 403);
  assert.equal(blockedLogin.body.error.code, 'ACCOUNT_SUSPENDED');
  const blockedApi = await api('GET', '/api/profile', { token: newFarmerToken });
  assert.equal(blockedApi.status, 403);
  const reactivate = await api('PATCH', `/api/admin/users/${newFarmer.id}/status`, { token, body: { is_active: true } });
  assert.equal(reactivate.status, 200);

  // Manager application approval.
  const requests = await api('GET', '/api/admin/manager-requests?status=pending', { token });
  assert.equal(requests.status, 200);
  assert.equal(requests.body.data.length, 1);
  const req = requests.body.data[0];
  assert.equal(req.applicant.email, 'farmer2@demo.test');
  assert.equal(req.market.name, 'Birtamod Market');

  const approved = await api('PATCH', `/api/admin/manager-requests/${req.id}`, { token, body: { action: 'approve' } });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  assert.equal(approved.body.data.status, 'approved');
  const twice = await api('PATCH', `/api/admin/manager-requests/${req.id}`, { token, body: { action: 'reject' } });
  assert.equal(twice.status, 400);

  const newManager = await login('farmer2@demo.test');
  assert.equal(newManager.profile.role, 'market_manager');
  const newManagerMarkets = await api('GET', '/api/markets/mine', { token: newManager.session.access_token });
  assert.deepEqual(newManagerMarkets.body.data.map((m) => m.name), ['Birtamod Market']);

  // Buyer applies to manage a market; admin rejects; the buyer applies again.
  const buyerApply = await api('POST', '/api/manager-requests', {
    token: buyerSession.session.access_token, body: { market_id: demo.markets[2].id, note: 'I work at Inaruwa market.' }
  });
  assert.equal(buyerApply.status, 201);
  const reject = await api('PATCH', `/api/admin/manager-requests/${buyerApply.body.data.id}`, { token, body: { action: 'reject' } });
  assert.equal(reject.status, 200);
  assert.equal(reject.body.data.status, 'rejected');
  const mineReq = await api('GET', '/api/manager-requests/mine', { token: buyerSession.session.access_token });
  assert.equal(mineReq.status, 200);
  assert.equal(mineReq.body.data[0].status, 'rejected');
  const applyAgain = await api('POST', '/api/manager-requests', { token: buyerSession.session.access_token, body: { note: 'Second application' } });
  assert.equal(applyAgain.status, 201);

  // Role change: promote the other buyer and check access.
  const promote = await api('PATCH', `/api/admin/users/${otherBuyer.id}/role`, { token, body: { role: 'market_manager', market_id: demo.markets[2].id } });
  assert.equal(promote.status, 200);
  assert.equal(promote.body.data.role, 'market_manager');
  const selfRole = await api('PATCH', `/api/admin/users/${admin.profile.id}/role`, { token, body: { role: 'buyer' } });
  assert.equal(selfRole.status, 400);

  // Verify the manager price, then the manager can no longer edit it.
  const pending = await api('GET', '/api/admin/prices?verification_status=unverified', { token });
  assert.ok(pending.body.data.length >= 1);
  const managerPrice = pending.body.data.find((p) => p.submitted_by === demo.manager.id && p.average_price === 47);
  assert.ok(managerPrice, 'manager price is listed for admin review');
  const verify = await api('PATCH', `/api/admin/prices/${managerPrice.id}`, { token, body: { verification_status: 'verified' } });
  assert.equal(verify.status, 200);
  assert.equal(verify.body.data.verification_status, 'verified');
  const lockedEdit = await api('PUT', `/api/prices/${managerPrice.id}`, { token: managerSession.session.access_token, body: { average_price: 48 } });
  assert.equal(lockedEdit.status, 403);

  // Official price entry is clearly labelled and can be deleted.
  const official = await api('POST', '/api/admin/prices', {
    token,
    body: { market_id: demo.markets[0].id, crop_id: demo.crops[0].id, min_price: 40, max_price: 50, average_price: 46, unit: 'kg', source_type: 'official', source_name: 'Official source (example entry)' }
  });
  assert.equal(official.status, 201);
  assert.equal(official.body.data.verification_status, 'verified');
  const removedPrice = await api('DELETE', `/api/admin/prices/${official.body.data.id}`, { token });
  assert.equal(removedPrice.status, 200);

  // Listing moderation: remove a demo listing, then restore it.
  const target = demo.farmer.id;
  const allListings = await api('GET', '/api/admin/listings?q=Fresh%20red%20tomatoes', { token });
  assert.equal(allListings.status, 200);
  const targetListing = allListings.body.data.find((l) => l.farmer_id === target);
  assert.ok(targetListing);
  const removeListing = await api('PATCH', `/api/admin/listings/${targetListing.id}/status`, { token, body: { status: 'removed' } });
  assert.equal(removeListing.status, 200);
  assert.equal((await api('GET', `/api/listings/${targetListing.id}`)).status, 404);
  const restoreListing = await api('PATCH', `/api/admin/listings/${targetListing.id}/status`, { token, body: { status: 'active' } });
  assert.equal(restoreListing.status, 200);
  assert.equal((await api('GET', `/api/listings/${targetListing.id}`)).status, 200);

  // Reports: buyer reports, admin resolves.
  const report = await api('POST', '/api/reports', {
    token: buyerSession.session.access_token, body: { listing_id: listingId, reason: 'wrong_price', description: 'The price changed.' }
  });
  assert.equal(report.status, 201);
  const reports = await api('GET', '/api/admin/reports?status=open', { token });
  assert.equal(reports.status, 200);
  assert.equal(reports.body.data.length, 1);
  assert.equal(reports.body.data[0].product_listings.title, 'Organic tomatoes from Itahari');
  const resolve = await api('PATCH', `/api/admin/reports/${report.body.data.id}`, { token, body: { status: 'resolved' } });
  assert.equal(resolve.status, 200);
  assert.equal(resolve.body.data.status, 'resolved');

  // Markets and crops administration.
  const newMarket = await api('POST', '/api/markets', { token, body: { name: 'Pathari Market', district: 'Morang', municipality: 'Pathari Sanischare' } });
  assert.equal(newMarket.status, 201);
  assert.equal(newMarket.body.data.is_verified, true);
  const dupMarket = await api('POST', '/api/markets', { token, body: { name: 'Pathari Market', district: 'Morang', municipality: 'Pathari Sanischare' } });
  assert.equal(dupMarket.status, 409);
  const closedMarket = await api('PUT', `/api/markets/${newMarket.body.data.id}`, { token, body: { is_active: false } });
  assert.equal(closedMarket.status, 200);
  const publicMarkets = await api('GET', '/api/markets');
  assert.ok(!publicMarkets.body.data.some((m) => m.name === 'Pathari Market'));
  const allMarkets = await api('GET', '/api/markets?all=1', { token });
  assert.ok(allMarkets.body.data.some((m) => m.name === 'Pathari Market'));

  const newCrop = await api('POST', '/api/admin/crops', { token, body: { name_en: 'Bitter Gourd', name_ne: 'करेला', category: 'vegetable' } });
  assert.equal(newCrop.status, 201);
  const dupCrop = await api('POST', '/api/admin/crops', { token, body: { name_en: 'Bitter Gourd', name_ne: 'करेला' } });
  assert.equal(dupCrop.status, 409);
  const hideCrop = await api('PUT', `/api/admin/crops/${newCrop.body.data.id}`, { token, body: { is_active: false } });
  assert.equal(hideCrop.status, 200);
  const publicCrops = await api('GET', '/api/crops');
  assert.ok(!publicCrops.body.data.some((c) => c.name_en === 'Bitter Gourd'));
  const adminCrops = await api('GET', '/api/admin/crops', { token });
  assert.ok(adminCrops.body.data.some((c) => c.name_en === 'Bitter Gourd'));

  // Activity log shows the changes above.
  const activity = await api('GET', '/api/admin/activity?entity_type=profiles', { token });
  assert.equal(activity.status, 200);
  assert.ok(activity.body.data.length >= 2);
  assert.ok(activity.body.data.some((a) => a.actor && a.actor.email === 'admin@demo.test'));
});

test('contact messages: public form stores a message for the admin inbox', async () => {
  const bad = await api('POST', '/api/contact', { body: { name: 'A', email: 'bad', subject: '', message: '' } });
  assert.equal(bad.status, 400);

  const sent = await api('POST', '/api/contact', {
    body: { name: 'Bishnu Farmer', email: 'bishnu@example.np', phone: '9812345678', subject: 'Question about prices', message: 'How do I compare tomato prices?' }
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.data.ok, true);

  const anonRead = await api('GET', '/api/admin/messages');
  assert.equal(anonRead.status, 401);

  const admin = await login('admin@demo.test');
  const token = admin.session.access_token;
  const list = await api('GET', '/api/admin/messages?status=new', { token });
  assert.equal(list.status, 200);
  assert.equal(list.body.data.length, 1);
  assert.equal(list.body.data[0].subject, 'Question about prices');

  const read = await api('PATCH', `/api/admin/messages/${list.body.data[0].id}`, { token, body: { status: 'read' } });
  assert.equal(read.status, 200);
  assert.equal(read.body.data.status, 'read');

  const manager = await login('manager@demo.test');
  const denied = await api('GET', '/api/admin/messages', { token: manager.session.access_token });
  assert.equal(denied.status, 403);
});

test('logout revokes the session', async () => {
  const session = await login('buyer@demo.test');
  const token = session.session.access_token;
  assert.equal((await api('GET', '/api/profile', { token })).status, 200);
  const out = await api('POST', '/api/auth/logout', { token });
  assert.equal(out.status, 200);
  const after = await api('GET', '/api/profile', { token });
  assert.equal(after.status, 401);
  assert.equal(after.body.error.code, 'INVALID_SESSION');
});

test('malformed JSON and unknown fields are handled safely', async () => {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json'
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error.code, 'BAD_REQUEST');

  const unknown = await api('POST', '/api/listings', {
    token: newFarmerToken,
    body: { crop_id: 1, title: 'Valid title', quantity: 1, unit: 'kg', district: 'Morang', municipality: 'Biratnagar', contact_phone: '9800000001', farmer_id: demo.admin.id, status: 'removed' }
  });
  assert.equal(unknown.status, 201);
  assert.equal(unknown.body.data.farmer_id, newFarmer.id, 'farmer_id from the browser is ignored');
  assert.equal(unknown.body.data.status, 'active', 'status from the browser is ignored');
});
