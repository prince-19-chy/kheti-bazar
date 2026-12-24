// Local development server: loads .env, serves public/ as static files and
// mounts the API. Vercel serves public/ statically and runs api/index.js.
const fs = require('node:fs');
const path = require('node:path');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[match[1]] === undefined) process.env[match[1]] = value;
  }
}

const express = require('express');
const app = require('./app');

const site = express();
site.disable('x-powered-by');
site.use(express.static(path.join(__dirname, '..', 'public')));
site.use(app);

const port = Number(process.env.PORT) || 3000;
site.listen(port, '0.0.0.0', () => {
  console.log(`KhetiBazar running at http://localhost:${port}`);
});
