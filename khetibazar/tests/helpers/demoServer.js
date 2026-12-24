// DEV / DEMO ONLY — never deploy this file as the application.
// Runs the real Express API and real frontend with an in-memory test double
// instead of Supabase, so the complete app can be tried without credentials.
// Every price it shows is labelled "Demo data (not live prices)".
const path = require('node:path');

const configPath = require.resolve('../../server/config/supabase');
const fake = require('./fakeSupabase');
require.cache[configPath] = { id: configPath, filename: configPath, loaded: true, exports: fake };

fake.seedDemo();

const express = require('express');
const app = require('../../server/app');

const site = express();
site.disable('x-powered-by');
site.use(express.static(path.join(__dirname, '..', '..', 'public')));

// Serve images uploaded during the demo from the in-memory store.
site.get('/demo-images/listing-images/:uid/:file', (req, res) => {
  const key = `listing-images/${req.params.uid}/${req.params.file}`;
  const item = fake.__store.storage[key];
  if (!item || !item.dataUrl) return res.status(404).end();
  const [meta, b64] = item.dataUrl.split(',');
  res.type(meta.slice(5, meta.indexOf(';'))).send(Buffer.from(b64, 'base64'));
});

site.use(app);

const port = Number(process.env.PORT) || 3000;
site.listen(port, '0.0.0.0', () => {
  console.log(`KhetiBazar DEMO (in-memory data, not connected to Supabase)`);
  console.log(`Open http://localhost:${port}`);
  console.log('Demo logins (password for all: Demo@1234)');
  console.log('  farmer@demo.test   farmer');
  console.log('  buyer@demo.test    buyer');
  console.log('  manager@demo.test  market manager (Dharan Market)');
  console.log('  admin@demo.test    administrator');
});
