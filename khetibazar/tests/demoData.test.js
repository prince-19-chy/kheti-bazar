// Proves that the demo data in the in-memory Supabase double does not depend on
// the wall clock, so /api/prices/compare can never flip between 48 and 46 for
// Dharan Market tomato because the machine was slow while seeding.
const test = require('node:test');
const assert = require('node:assert/strict');

const configPath = require.resolve('../server/config/supabase');
const fake = require('./helpers/fakeSupabase');
require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: fake };

const app = require('../server/app');

let server;
let base;

async function get(path) {
  const res = await fetch(`${base}${path}`);
  return { status: res.status, body: await res.json() };
}

// Replace the global clock with one that jumps forward by `stepMs` on every read.
// This simulates a slow machine or clock ticks between seeded rows. With the old
// seed (one now() per row) this made the sample manager price newer than the
// Dharan demo price, so compare returned 46 instead of 48.
function withAdvancingClock(stepMs, fn) {
  const RealDate = global.Date;
  let shift = 0;
  class TickingDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) {
        shift += stepMs;
        super(RealDate.now() + shift);
      } else {
        super(...args);
      }
    }
    static now() {
      shift += stepMs;
      return RealDate.now() + shift;
    }
  }
  global.Date = TickingDate;
  try {
    return fn();
  } finally {
    global.Date = RealDate;
  }
}

// Seed with the given function, then read the Sunsari tomato views through the
// real Express app. Timestamps are left out of the returned object, because the
// point is that ordering results stay the same when the clock moves.
async function seedAndQuery(seed) {
  const demo = seed();
  const tomato = demo.crops.find((c) => c.name_en === 'Tomato');
  const compare = await get(`/api/prices/compare?crop_id=${tomato.id}&district=Sunsari`);
  const list = await get(`/api/prices?crop_id=${tomato.id}&district=Sunsari`);
  assert.equal(compare.status, 200);
  assert.equal(list.status, 200);
  return {
    rows: compare.body.data.map((r) => ({
      market: r.markets.name,
      average: r.average_price,
      min: r.min_price,
      max: r.max_price,
      unit: r.unit,
      source_type: r.source_type,
      verification_status: r.verification_status
    })),
    summary: compare.body.summary,
    newestFirst: list.body.data.map((r) => ({
      market: r.markets.name,
      average: r.average_price,
      source_type: r.source_type
    }))
  };
}

test.before(async () => {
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

test('seedDemo: demo prices share one timestamp and the sample manager price is older', () => {
  // A clock that ticks 7 s per read: any per-row now() call would spread the
  // demo rows over several minutes.
  withAdvancingClock(7000, () => fake.seedDemo());

  const rows = fake.__store.market_prices;
  const demoRows = rows.filter((r) => r.source_type === 'demo');
  const managerRow = rows.find((r) => r.source_type === 'manager');

  assert.ok(demoRows.length > 0, 'demo prices were seeded');
  assert.equal(new Set(demoRows.map((r) => r.created_at)).size, 1, 'all demo prices share one created_at');
  assert.equal(new Set(demoRows.map((r) => r.recorded_at)).size, 1, 'all demo prices share one recorded_at');
  assert.ok(managerRow, 'sample manager price was seeded');
  assert.ok(
    Date.parse(managerRow.created_at) < Date.parse(demoRows[0].created_at),
    'sample manager price is older than the demo prices, so it can never hide them'
  );
});

test('compare: Dharan tomato is the demo price (48), not the older manager sample (46)', async () => {
  const result = await seedAndQuery(() => fake.seedDemo());

  // Dharan Market has a demo price (48) and a sample manager price (46).
  assert.deepEqual(result.rows.map((r) => r.market).sort(), ['Dharan Market', 'Inaruwa Market', 'Itahari Market']);
  const dharan = result.rows.find((r) => r.market === 'Dharan Market');
  assert.equal(dharan.average, 48);
  assert.equal(dharan.source_type, 'demo');
  assert.equal(dharan.verification_status, 'unverified');
  assert.deepEqual(result.summary, { count: 3, min: 44, max: 48, average: 45.67 });
  // The newest-first list also starts with the demo price, never the manager sample.
  assert.equal(result.newestFirst[0].market, 'Dharan Market');
  assert.equal(result.newestFirst[0].average, 48);
  assert.equal(result.newestFirst[0].source_type, 'demo');
});

test('compare: seeding under an advancing clock returns exactly the same result', async () => {
  const normal = await seedAndQuery(() => fake.seedDemo());
  const ticking = await seedAndQuery(() => withAdvancingClock(5000, () => fake.seedDemo()));

  assert.deepEqual(ticking, normal);
  assert.deepEqual(ticking.summary, { count: 3, min: 44, max: 48, average: 45.67 });
  assert.equal(ticking.rows.find((r) => r.market === 'Dharan Market').average, 48);
  assert.equal(ticking.newestFirst[0].average, 48);
});
