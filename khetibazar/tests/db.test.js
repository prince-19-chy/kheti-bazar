// Database tests: runs the real migrations and seed on PGlite (PostgreSQL in WASM)
// with small stubs for Supabase's auth and storage schemas.
// These tests check constraints, triggers, privileged functions and Row Level Security.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const root = path.join(__dirname, '..');
const sql = (name) => fs.readFileSync(path.join(root, 'supabase', name), 'utf8');

const STUBS = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create schema storage;
create table storage.buckets (
  id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
$$;
grant usage on schema auth, storage to anon, authenticated;
grant select on storage.objects to anon;
grant select, insert, update, delete on storage.objects to authenticated;
`;

const U = {
  admin: '00000000-0000-4000-8000-000000000001',
  farmerA: '00000000-0000-4000-8000-000000000002',
  farmerB: '00000000-0000-4000-8000-000000000003',
  buyerA: '00000000-0000-4000-8000-000000000004',
  buyerB: '00000000-0000-4000-8000-000000000005',
  buyerC: '00000000-0000-4000-8000-000000000006',
  buyerD: '00000000-0000-4000-8000-000000000007',
  sneaky: '00000000-0000-4000-8000-000000000008'
};

let db;
const as = async (role, id) => {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${id ? JSON.stringify({ sub: id }) : ''}', false); set role ${role};`);
};
const asUser = (id) => as('authenticated', id);
const asAnon = () => as('anon', null);
const asAdmin = async () => { await db.exec('reset role; reset request.jwt.claims;'); };
const one = async (query, params) => (await db.query(query, params)).rows[0];

async function rejects(query, params, pattern) {
  await assert.rejects(
    () => db.query(query, params),
    (err) => {
      assert.match(`${err.code || ''} ${err.message || ''}`, pattern);
      return true;
    }
  );
}

test.before(async () => {
  db = new PGlite();
  await db.exec(STUBS);
  await db.exec(sql('migrations/001_init.sql'));
  await db.exec(sql('migrations/002_storage.sql'));
  await db.exec(sql('seed.sql'));
  await asAdmin();

  const users = [
    [U.admin, 'admin@demo.test', { full_name: 'Demo Admin', role: 'admin' }],
    [U.farmerA, 'farmer.a@demo.test', { full_name: 'Ram Bahadur', role: 'farmer', phone: '+9779800000001', district: 'Morang', municipality: 'Biratnagar', preferred_language: 'ne' }],
    [U.farmerB, 'farmer.b@demo.test', { full_name: 'Sita Devi', role: 'farmer', phone: '+9779800000002', district: 'Jhapa', municipality: 'Birtamod' }],
    [U.buyerA, 'buyer.a@demo.test', { full_name: 'Hari Trader', role: 'buyer', phone: '+9779800000003', district: 'Sunsari', municipality: 'Dharan' }],
    [U.buyerB, 'buyer.b@demo.test', { full_name: 'Gita Buyer', role: 'buyer' }],
    [U.buyerC, 'buyer.c@demo.test', { full_name: 'Kiran Buyer', role: 'buyer' }],
    [U.buyerD, 'buyer.d@demo.test', { full_name: 'Mina Buyer', role: 'buyer' }],
    [U.sneaky, 'sneaky@demo.test', { full_name: 'Sneaky', role: 'admin' }]
  ];
  for (const [id, email, meta] of users) {
    await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, email, meta]);
  }
  // The demo admin is promoted the same way an operator would do it: once, in SQL.
  await db.query("update profiles set role = 'admin' where id = $1", [U.admin]);
});

test.after(async () => {
  if (db) await db.close();
});

test('signup trigger allows only farmer or buyer and copies profile fields', async () => {
  await asAdmin();
  const p = await one('select * from profiles where id = $1', [U.farmerA]);
  assert.equal(p.role, 'farmer');
  assert.equal(p.full_name, 'Ram Bahadur');
  assert.equal(p.email, 'farmer.a@demo.test');
  assert.equal(p.district, 'Morang');
  assert.equal(p.preferred_language, 'ne');
  const sneaky = await one('select role from profiles where id = $1', [U.sneaky]);
  assert.equal(sneaky.role, 'buyer', 'metadata cannot grant admin at signup');
  const metaManager = await one('select role from profiles where id = $1', [U.buyerB]);
  assert.equal(metaManager.role, 'buyer');
});

test('seed data is labelled demo and idempotent', async () => {
  await asAdmin();
  assert.equal(Number((await one('select count(*)::int as n from crops')).n), 8);
  assert.equal(Number((await one('select count(*)::int as n from markets')).n), 5);
  const prices = await db.query('select source_type, source_name, verification_status from market_prices');
  assert.equal(prices.rows.length, 40);
  for (const row of prices.rows) {
    assert.equal(row.source_type, 'demo');
    assert.equal(row.source_name, 'Demo data (not live prices)');
    assert.notEqual(row.verification_status, 'verified');
  }
  const tomato = await one(`select average_price from market_prices p join markets m on m.id = p.market_id
    join crops c on c.id = p.crop_id where c.name_en = 'Tomato' and m.name = 'Biratnagar Market'`);
  assert.equal(Number(tomato.average_price), 45);
  await db.exec(sql('seed.sql'));
  assert.equal(Number((await one('select count(*)::int as n from market_prices')).n), 40);
});

test('profiles are private; public reads do not expose profiles', async () => {
  await asAnon();
  await rejects('select * from profiles', [], /permission denied/);
  await asUser(U.buyerA);
  const own = await db.query('select * from profiles');
  assert.deepEqual(own.rows.map((r) => r.id), [U.buyerA]);
  await rejects(`update profiles set role = 'admin' where id = $1`, [U.buyerA], /permission denied/);
  await db.query("update profiles set full_name = 'Hari Prasad' where id = $1", [U.buyerA]);
  await asAdmin();
  assert.equal((await one('select full_name from profiles where id = $1', [U.buyerA])).full_name, 'Hari Prasad');
});

let listingA;
let listingB;
let soldListing;

test('farmers create and manage only their own listings', async () => {
  await asUser(U.farmerA);
  const crop = await one("select id from crops where name_en = 'Tomato'");
  const created = await one(`insert into product_listings
    (farmer_id, crop_id, title, quantity, unit, expected_price, price_unit, district, municipality, contact_phone)
    values ($1, $2, 'Fresh tomatoes', 120, 'kg', 46, 'kg', 'Morang', 'Biratnagar', '+9779800000001')
    returning *`, [U.farmerA, crop.id]);
  listingA = created.id;
  assert.equal(created.seller_name, 'Ram Bahadur');
  assert.equal(created.status, 'active');

  // A farmer cannot create a listing for someone else or attach another user's image folder.
  await rejects(`insert into product_listings (farmer_id, crop_id, title, quantity, unit, district, municipality, contact_phone)
    values ($1, $2, 'Fake', 10, 'kg', 'Morang', 'Biratnagar', '9800000001')`, [U.farmerB, crop.id], /row-level security/);
  await rejects(`insert into product_listings (farmer_id, crop_id, title, quantity, unit, district, municipality, contact_phone, image_path)
    values ($1, $2, 'Stolen image', 10, 'kg', 'Morang', 'Biratnagar', '9800000001', $3)`, [U.farmerA, crop.id, `${U.farmerB}/x.jpg`], /row-level security/);

  // A buyer cannot create a listing.
  await asUser(U.buyerA);
  await rejects(`insert into product_listings (farmer_id, crop_id, title, quantity, unit, district, municipality, contact_phone)
    values ($1, $2, 'Buyer listing', 10, 'kg', 'Morang', 'Biratnagar', '9800000001')`, [U.buyerA, crop.id], /row-level security/);

  // Another farmer cannot edit or see it as their own.
  await asUser(U.farmerB);
  const upd = await db.query("update product_listings set title = 'Hijacked' where id = $1 returning id", [listingA]);
  assert.equal(upd.rows.length, 0);
  const mine = await db.query('select id from product_listings where id = $1', [listingA]);
  assert.equal(mine.rows.length, 1, 'active listing is publicly readable');
  await db.query(`insert into product_listings (farmer_id, crop_id, title, quantity, unit, district, municipality, contact_phone)
    values ($1, $2, 'Cauliflower from Jhapa', 80, 'kg', 'Jhapa', 'Birtamod', '9800000002') returning id`, [U.farmerB, crop.id]);
  await asAdmin();
  listingB = (await one("select id from product_listings where title = 'Cauliflower from Jhapa'")).id;

  await asUser(U.farmerA);
  await db.query("update product_listings set title = 'Fresh tomatoes (grade A)' where id = $1", [listingA]);

  // Soft delete (removed) hides the listing from the owner's editable set.
  await asUser(U.farmerB);
  await db.query("update product_listings set status = 'removed' where id = $1", [listingB]);
  const after = await db.query("update product_listings set title = 'Back' where id = $1 returning id", [listingB]);
  assert.equal(after.rows.length, 0);
  await asAnon();
  const hidden = await db.query('select id from product_listings where id = $1', [listingB]);
  assert.equal(hidden.rows.length, 0);
  await asUser(U.farmerB);
  await db.query('update product_listings set status = $2 where id = $1', [listingB, 'removed']);
});

test('listing checks reject bad data', async () => {
  await asUser(U.farmerA);
  await rejects(`insert into product_listings (farmer_id, crop_id, title, quantity, unit, district, municipality, contact_phone)
    values ($1, 1, 'Bad unit', 10, 'bag', 'Morang', 'Biratnagar', '9800000001')`, [U.farmerA], /check constraint/);
  await rejects(`insert into product_listings (farmer_id, crop_id, title, quantity, unit, district, municipality, contact_phone)
    values ($1, 1, 'Bad phone', 10, 'kg', 'Morang', 'Biratnagar', 'call me')`, [U.farmerA], /check constraint/);
  await rejects(`insert into product_listings (farmer_id, crop_id, title, quantity, unit, district, municipality, contact_phone)
    values ($1, 1, 'Bad quantity', 0, 'kg', 'Morang', 'Biratnagar', '9800000001')`, [U.farmerA], /check constraint/);
});

test('only the assigned, verified manager can submit prices for a market', async () => {
  await asAdmin();
  const market = await one("select id from markets where name = 'Dharan Market'");
  // buyerA applies to manage the Dharan market
  await asUser(U.buyerA);
  await db.query('insert into manager_requests (user_id, market_id, note) values ($1, $2, $3)', [U.buyerA, market.id, 'I work at the Dharan market office']);
  // Only one pending request per user.
  await rejects('insert into manager_requests (user_id, market_id) values ($1, $2)', [U.buyerA, market.id], /duplicate key|unique/);
  // A manager cannot approve their own request.
  const req = await one('select id from manager_requests where user_id = $1', [U.buyerA]);
  await rejects('select admin_decide_manager_request($1, true, $2)', [req.id, market.id], /KB403|administrator/);

  // Buyer cannot post a price yet.
  const crop = await one("select id from crops where name_en = 'Tomato'");
  const priceSql = `insert into market_prices (market_id, crop_id, min_price, max_price, average_price, unit, source_type, source_name, submitted_by)
    values ($1, $2, 44, 52, 48, 'kg', 'manager', 'Dharan Market', $3) returning *`;
  await rejects(priceSql, [market.id, crop.id, U.buyerA], /row-level security/);

  await asUser(U.admin);
  await db.query('select admin_decide_manager_request($1, true, $2)', [req.id, market.id]);
  await asAdmin();
  const profile = await one('select role from profiles where id = $1', [U.buyerA]);
  assert.equal(profile.role, 'market_manager');
  const after = await one('select manager_id, is_verified from markets where id = $1', [market.id]);
  assert.equal(after.manager_id, U.buyerA);
  assert.equal(after.is_verified, true);
  // The same request cannot be decided twice.
  await asUser(U.admin);
  await rejects('select admin_decide_manager_request($1, false)', [req.id], /KB400|already reviewed/);

  // Manager can submit for the assigned market.
  await asUser(U.buyerA);
  const price = await one(priceSql, [market.id, crop.id, U.buyerA]);
  assert.equal(price.source_type, 'manager');
  assert.equal(price.verification_status, 'unverified');
  // Manager cannot submit for another market.
  const biratnagar = await one("select id from markets where name = 'Biratnagar Market'");
  await rejects(priceSql, [biratnagar.id, crop.id, U.buyerA], /row-level security/);
  // Manager cannot self-verify or forge an official source.
  await rejects(`update market_prices set verification_status = 'verified' where id = $1`, [price.id], /row-level security/);
  await rejects(`insert into market_prices (market_id, crop_id, min_price, max_price, average_price, unit, source_type, source_name, submitted_by)
    values ($1, $2, 44, 52, 48, 'kg', 'official', 'AMPIS', $3)`, [market.id, crop.id, U.buyerA], /row-level security/);
  // Manager cannot change source_type to official.
  await rejects(`update market_prices set source_type = 'official' where id = $1`, [price.id], /row-level security/);
  // Average must lie between minimum and maximum.
  await rejects(`insert into market_prices (market_id, crop_id, min_price, max_price, average_price, unit, source_type, source_name, submitted_by)
    values ($1, $2, 50, 60, 90, 'kg', 'manager', 'Dharan Market', $3)`, [market.id, crop.id, U.buyerA], /check constraint/);

  // Manager can edit their own unverified price.
  await db.query('update market_prices set average_price = 49 where id = $1', [price.id]);

  // Admin verifies it; then the manager can no longer edit it.
  await asUser(U.admin);
  await db.query("update market_prices set verification_status = 'verified' where id = $1", [price.id]);
  await asUser(U.buyerA);
  const locked = await db.query('update market_prices set average_price = 50 where id = $1 returning id', [price.id]);
  assert.equal(locked.rows.length, 0);
});

test('enquiries are visible only to the buyer, the seller and the admin', async () => {
  await asUser(U.buyerC);
  const created = await one(`insert into enquiries (listing_id, buyer_id, buyer_name, contact_phone, required_quantity, message)
    values ($1, $2, 'Kiran Buyer', '+9779800000005', 50, 'Can you deliver on Friday?') returning *`, [listingA, U.buyerC]);
  assert.equal(created.farmer_id, U.farmerA, 'trigger assigns the seller');
  assert.equal(created.status, 'pending');

  const own = await db.query('select id from enquiries');
  assert.deepEqual(own.rows.map((r) => r.id), [created.id]);

  await asUser(U.buyerD);
  assert.equal((await db.query('select id from enquiries')).rows.length, 0);
  const hijack = await db.query("update enquiries set status = 'accepted' where id = $1 returning id", [created.id]);
  assert.equal(hijack.rows.length, 0);

  await asUser(U.farmerB);
  assert.equal((await db.query('select id from enquiries')).rows.length, 0);

  await asUser(U.farmerA);
  const sellerView = await db.query('select id from enquiries where id = $1', [created.id]);
  assert.equal(sellerView.rows.length, 1);
  await rejects(`update enquiries set message = 'changed' where id = $1`, [created.id], /permission denied/);
  await db.query("update enquiries set status = 'accepted' where id = $1", [created.id]);
  await asAdmin();
  assert.equal((await one('select status from enquiries where id = $1', [created.id])).status, 'accepted');

  // A sold listing cannot receive new enquiries.
  await asUser(U.farmerA);
  await db.query("update product_listings set status = 'sold' where id = $1", [listingA]);
  await asUser(U.buyerC);
  await rejects(`insert into enquiries (listing_id, buyer_id, buyer_name, contact_phone, required_quantity)
    values ($1, $2, 'Late buyer', '9800000003', 5)`, [listingA, U.buyerC], /KB001|no longer available/);

  // Sold listings leave the public marketplace.
  await asAnon();
  soldListing = await db.query('select id from product_listings where id = $1', [listingA]);
  assert.equal(soldListing.rows.length, 0);
});

test('administrator functions are protected and audited', async () => {
  await asUser(U.admin);
  await rejects('select admin_set_user_active($1, false)', [U.admin], /KB400|cannot suspend your own/);
  await rejects('select admin_set_user_role($1, $2)', [U.admin, 'buyer'], /KB400|cannot change your own/);
  await asUser(U.farmerA);
  await rejects('select admin_set_user_active($1, false)', [U.buyerB], /KB403/);
  await rejects('select admin_set_user_role($1, $2)', [U.buyerB, 'admin'], /KB403/);

  await asUser(U.admin);
  await db.query('select admin_set_user_active($1, false)', [U.buyerB]);
  await asAdmin();
  assert.equal((await one('select is_active from profiles where id = $1', [U.buyerB])).is_active, false);
  await asUser(U.buyerB);
  assert.equal((await one('select my_role() as role')).role, null, 'suspended account has no role');
  await rejects(`insert into reports (reporter_id, listing_id, reason) values ($1, $2, 'spam')`, [U.buyerB, listingA], /row-level security/);

  await asUser(U.admin);
  const logs = await db.query("select action, entity_type from audit_logs where entity_type = 'profiles' order by id");
  assert.ok(logs.rows.some((r) => r.action === 'profiles.update'));
  await asUser(U.buyerC);
  assert.equal((await db.query('select * from audit_logs')).rows.length, 0);
  await asUser(U.admin);
  const adminLogs = await db.query('select count(*)::int as n from audit_logs');
  assert.ok(adminLogs.rows[0].n > 0);
});

test('announcements: only the market manager or admin can publish', async () => {
  await asAdmin();
  const market = await one("select id from markets where name = 'Dharan Market'");
  const other = await one("select id from markets where name = 'Biratnagar Market'");
  const anon = await db.query('select count(*)::int as n from announcements');
  assert.equal(anon.rows[0].n, 0);
  // manager of Dharan (buyerA) posts for Dharan
  await asUser(U.buyerA);
  await db.query('insert into announcements (market_id, title, description, created_by) values ($1, $2, $3, $4)',
    [market.id, 'Market open on Saturday', 'The Dharan market will open at 6 AM.', U.buyerA]);
  await rejects('insert into announcements (market_id, title, description, created_by) values ($1, $2, $3, $4)',
    [other.id, 'Not my market', 'Should fail', U.buyerA], /row-level security/);
  await rejects('insert into announcements (market_id, title, description, created_by) values ($1, $2, $3, $4)',
    [market.id, 'Forged author', 'Should fail', U.admin], /row-level security/);
  // farmer cannot post
  await asUser(U.farmerA);
  await rejects('insert into announcements (market_id, title, description, created_by) values ($1, $2, $3, $4)',
    [market.id, 'Farmer notice', 'Should fail', U.farmerA], /row-level security/);
  await asAnon();
  assert.equal((await db.query('select count(*)::int as n from announcements')).rows[0].n, 1);
});

test('reports and market/crop admin policies', async () => {
  await asUser(U.buyerC);
  await db.query("insert into reports (reporter_id, listing_id, reason, description) values ($1, $2, 'wrong_price', 'Price looks wrong')", [U.buyerC, listingA]);
  await rejects(`insert into reports (reporter_id, listing_id, reason) values ($1, $2, 'wrong_price')`, [U.buyerD, listingA], /row-level security/);
  const mine = await db.query('select id from reports');
  assert.equal(mine.rows.length, 1);
  assert.equal((await db.query("update reports set status = 'resolved' returning id")).rows.length, 0);

  // Non-admins cannot add markets or crops.
  await rejects("insert into markets (name, district, municipality) values ('Fake Market', 'Morang', 'Biratnagar')", [], /row-level security/);
  await asUser(U.farmerA);
  await rejects("insert into crops (name_en, name_ne) values ('Fake', 'नक्कली')", [], /row-level security/);

  // The Dharan manager can update contact details of the assigned market only.
  await asUser(U.buyerA);
  const ok = await db.query("update markets set address = 'Dharan market yard' where name = 'Dharan Market' returning id");
  assert.equal(ok.rows.length, 1);
  await rejects("update markets set is_verified = false where name = 'Dharan Market'", [], /row-level security/);
  const other = await db.query("update markets set address = 'Changed' where name = 'Biratnagar Market' returning id");
  assert.equal(other.rows.length, 0);

  await asUser(U.admin);
  await db.query("update reports set status = 'resolved' where reporter_id = $1", [U.buyerC]);
  await db.query("insert into markets (name, district, municipality, is_verified) values ('New Market', 'Morang', 'Pathari', true)");
  await db.query("insert into crops (name_en, name_ne) values ('Bitter Gourd', 'करेला')");
});

test('contact messages: anyone can send, only administrators can read', async () => {
  await asAnon();
  await db.query(`insert into contact_messages (name, email, subject, message)
    values ('Bishnu Farmer', 'bishnu@example.np', 'Question about prices', 'How do I read the price table?')`);
  await rejects(`select * from contact_messages`, [], /permission denied/);
  await asUser(U.farmerA);
  assert.equal((await db.query('select * from contact_messages')).rows.length, 0);
  await db.query("insert into contact_messages (name, email, subject, message) values ('Ram', 'ram@example.np', 'Help', 'Please help me with my listing.')");
  assert.equal((await db.query("update contact_messages set status = 'read' returning id")).rows.length, 0);
  await asUser(U.admin);
  const messages = await db.query('select id, status from contact_messages');
  assert.equal(messages.rows.length, 2);
  await db.query("update contact_messages set status = 'read'");
  await asAdmin();
  const logs = await db.query("select count(*)::int as n from audit_logs where entity_type = 'contact_messages'");
  assert.equal(logs.rows[0].n, 2);
});

test('storage policies restrict listing images to the user folder', async () => {
  await asUser(U.farmerA);
  await db.query("insert into storage.objects (bucket_id, name) values ('listing-images', $1)", [`${U.farmerA}/tomato.jpg`]);
  await rejects("insert into storage.objects (bucket_id, name) values ('listing-images', $1)", [`${U.farmerB}/tomato.jpg`], /row-level security/);
  await asUser(U.farmerB);
  const stolen = await db.query("delete from storage.objects where name = $1 returning id", [`${U.farmerA}/tomato.jpg`]);
  assert.equal(stolen.rows.length, 0);
  await asUser(U.farmerA);
  const own = await db.query("delete from storage.objects where name = $1 returning id", [`${U.farmerA}/tomato.jpg`]);
  assert.equal(own.rows.length, 1);
});

test('manager request: a rejected request can be submitted again; approval needs a market', async () => {
  await asUser(U.farmerB);
  await db.query('insert into manager_requests (user_id, note) values ($1, $2)', [U.farmerB, 'I sell at the Birtamod market']);
  const req = await one('select id from manager_requests where user_id = $1 and status = $2', [U.farmerB, 'pending']);
  await asUser(U.admin);
  await rejects('select admin_decide_manager_request($1, true, null)', [req.id], /KB400|choose a market/);
  await db.query('select admin_decide_manager_request($1, false)', [req.id]);
  await asUser(U.farmerB);
  await db.query('insert into manager_requests (user_id, note) values ($1, $2)', [U.farmerB, 'Second try']);
  const again = await db.query('select id from manager_requests where user_id = $1', [U.farmerB]);
  assert.equal(again.rows.length, 2);
  const birtamod = await one("select id from markets where name = 'Birtamod Market'");
  await asUser(U.admin);
  await db.query('select admin_decide_manager_request($1, true, $2)', [again.rows.find((r) => r.id !== req.id).id, birtamod.id]);
  await asAdmin();
  assert.equal((await one('select role from profiles where id = $1', [U.farmerB])).role, 'market_manager');
  assert.equal((await one('select manager_id from markets where id = $1', [birtamod.id])).manager_id, U.farmerB);
});
