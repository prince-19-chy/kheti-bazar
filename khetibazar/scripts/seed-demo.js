// Optional: adds DEMONSTRATION accounts and sample content to a Supabase project.
//
// Before running:
//   1. Run supabase/migrations/001_init.sql, 002_storage.sql and seed.sql in the Supabase SQL editor.
//   2. Put SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in .env
//      (the service-role key is used ONLY by this script; the app never uses it).
//   3. Run: npm run seed
//
// All accounts and listings created here are demo data. Demo prices come from seed.sql
// and are labelled "Demo data (not live prices)". Safe to run more than once.
const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

const URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !SERVICE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env first (see .env.example).');
  process.exit(1);
}

const db = createClient(URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const PASSWORD = 'Demo@1234';

const ACCOUNTS = [
  { email: 'admin@demo.test', full_name: 'KhetiBazar Admin', role: 'admin', phone: '+9779800000000', district: 'Morang', municipality: 'Biratnagar' },
  { email: 'farmer@demo.test', full_name: 'Ram Bahadur Thapa', role: 'farmer', phone: '+9779800000001', district: 'Morang', municipality: 'Biratnagar' },
  { email: 'farmer2@demo.test', full_name: 'Sita Devi Sharma', role: 'farmer', phone: '+9779800000002', district: 'Jhapa', municipality: 'Birtamod' },
  { email: 'buyer@demo.test', full_name: 'Hari Prasad Traders', role: 'buyer', phone: '+9779800000003', district: 'Sunsari', municipality: 'Dharan' },
  { email: 'manager@demo.test', full_name: 'Dharan Market Office', role: 'market_manager', phone: '+9779800000004', district: 'Sunsari', municipality: 'Dharan' }
];

function check(result, what) {
  if (result.error) {
    console.error(`Failed: ${what}:`, result.error.message);
    process.exit(1);
  }
  return result.data;
}

async function run() {
  // The base data (markets, crops, demo prices) must exist first.
  let markets = check(await db.from('markets').select('*').order('name'), 'read markets');
  let crops = check(await db.from('crops').select('*').order('id'), 'read crops');
  if (!markets.length || !crops.length) {
    console.error('Markets or crops are missing. Run supabase/migrations/001_init.sql and supabase/seed.sql first.');
    process.exit(1);
  }

  // 1. Demo accounts (email confirmed so they can log in at once).
  const existing = new Map();
  let page = 1;
  for (;;) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) { console.error('Cannot list users:', error.message); process.exit(1); }
    for (const u of data.users) existing.set(String(u.email).toLowerCase(), u.id);
    if (data.users.length < 1000) break;
    page += 1;
  }

  const ids = {};
  for (const account of ACCOUNTS) {
    let id = existing.get(account.email);
    if (!id) {
      const { data, error } = await db.auth.admin.createUser({
        email: account.email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: {
          full_name: account.full_name, phone: account.phone, role: account.role === 'farmer' ? 'farmer' : 'buyer',
          district: account.district, municipality: account.municipality, preferred_language: 'ne'
        }
      });
      if (error) { console.error(`Cannot create ${account.email}:`, error.message); process.exit(1); }
      id = data.user.id;
      console.log(`Created user ${account.email} (${account.role})`);
    }
    ids[account.role === 'farmer' && account.email === 'farmer2@demo.test' ? 'farmer2' : account.role] = id;

    // The signup trigger sets farmer/buyer only; the service role sets the real demo role.
    check(await db.from('profiles').upsert({
      id, email: account.email, full_name: account.full_name, phone: account.phone, district: account.district,
      municipality: account.municipality, role: account.role, preferred_language: 'ne', is_active: true
    }, { onConflict: 'id' }), `upsert profile ${account.email}`);
  }

  // 2. Manager of Dharan Market (verified) + Birtamod application.
  const dharan = markets.find((m) => m.name === 'Dharan Market') || markets[0];
  const birtamod = markets.find((m) => m.name === 'Birtamod Market') || markets[0];
  check(await db.from('markets').update({ manager_id: ids.market_manager, is_verified: true }).eq('id', dharan.id), 'assign Dharan manager');

  const pending = check(await db.from('manager_requests').select('id').eq('user_id', ids.farmer2).eq('status', 'pending'), 'read requests');
  if (!pending.length) {
    check(await db.from('manager_requests').insert({ user_id: ids.farmer2, market_id: birtamod.id, note: 'I help the vegetable sellers at Birtamod market every day.' }), 'insert manager request');
  }

  // 3. Sample active listings (only when the demo farmer has none yet).
  const existingListings = check(await db.from('product_listings').select('id').eq('farmer_id', ids.farmer).limit(1), 'read listings');
  if (!existingListings.length) {
    const crop = (name) => crops.find((c) => c.name_en === name) || crops[0];
    const rows = [
      { farmer_id: ids.farmer, crop_id: crop('Tomato').id, title: 'Fresh red tomatoes, grade A', description: 'Hand-picked this morning. Good for wholesale and retail.', quantity: 250, unit: 'kg', expected_price: 46, price_unit: 'kg', district: 'Morang', municipality: 'Biratnagar', location_details: 'Biratnagar fruit and vegetable market', contact_phone: '+9779800000001' },
      { farmer_id: ids.farmer, crop_id: crop('Potato').id, title: 'Local potato, medium size', description: 'Stored in a dry room. Clean and sorted.', quantity: 12, unit: 'quintal', expected_price: 3900, price_unit: 'quintal', district: 'Morang', municipality: 'Biratnagar', location_details: 'Rangeli road, 2 km from ring road', contact_phone: '+9779800000001' },
      { farmer_id: ids.farmer, crop_id: crop('Green Chilli').id, title: 'Spicy green chilli, daily supply', description: 'Daily supply available for hotels and traders.', quantity: 40, unit: 'kg', expected_price: 98, price_unit: 'kg', district: 'Morang', municipality: 'Biratnagar', location_details: 'Biratnagar vegetable market', contact_phone: '+9779800000001' },
      { farmer_id: ids.farmer2, crop_id: crop('Cauliflower').id, title: 'White cauliflower, fresh harvest', description: 'Cut today from the field. Sold with leaves.', quantity: 80, unit: 'kg', expected_price: 62, price_unit: 'kg', district: 'Jhapa', municipality: 'Birtamod', location_details: 'Birtamod-4, near the bus park', contact_phone: '+9779800000002' },
      { farmer_id: ids.farmer2, crop_id: crop('Cabbage').id, title: 'Green cabbage, per crate', description: 'Each crate is about 25 kg.', quantity: 30, unit: 'crate', expected_price: 700, price_unit: 'crate', district: 'Jhapa', municipality: 'Birtamod', location_details: 'Mechinagar road', contact_phone: '+9779800000002' },
      { farmer_id: ids.farmer2, crop_id: crop('Cucumber').id, title: 'Salad cucumber, thin skin', description: 'Fresh and crisp. Pick-up from the farm.', quantity: 100, unit: 'kg', expected_price: 46, price_unit: 'kg', district: 'Jhapa', municipality: 'Birtamod', location_details: 'Shivasatakshi road', contact_phone: '+9779800000002' }
    ];
    check(await db.from('product_listings').insert(rows), 'insert demo listings');
    console.log(`Created ${rows.length} demo listings`);
  }

  // 4. One demo enquiry and one announcement (only when missing).
  const listings = check(await db.from('product_listings').select('id').eq('farmer_id', ids.farmer).eq('status', 'active').limit(1), 'read listings');
  if (listings.length) {
    const enquiries = check(await db.from('enquiries').select('id').eq('buyer_id', ids.buyer).limit(1), 'read enquiries');
    if (!enquiries.length) {
      check(await db.from('enquiries').insert({
        listing_id: listings[0].id, buyer_id: ids.buyer, buyer_name: 'Hari Prasad Traders',
        contact_phone: '+9779800000003', required_quantity: 50, message: 'Can you deliver 50 kg to Dharan on Friday morning?'
      }), 'insert demo enquiry');
    }
  }
  const announcements = check(await db.from('announcements').select('id').eq('market_id', dharan.id).limit(1), 'read announcements');
  if (!announcements.length) {
    check(await db.from('announcements').insert({
      market_id: dharan.id, created_by: ids.market_manager, title: 'Dharan market opens at 5 AM this week',
      description: 'Due to the vegetable supply, the market will open at 5 AM from Sunday to Wednesday.'
    }), 'insert demo announcement');
  }

  console.log('\nDemo accounts are ready. Password for all: ' + PASSWORD);
  for (const a of ACCOUNTS) console.log(`  ${a.email.padEnd(20)} ${a.role}`);
  console.log('\nAll prices and listings are demonstration data, not live market information.');
}

run().catch((e) => { console.error(e); process.exit(1); });
