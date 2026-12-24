# KhetiBazar (खेतीबजार)

**किसान र बजारलाई एउटै ठाउँमा।** — One simple, mobile-first agricultural marketplace for Nepal.

KhetiBazar connects farmers, buyers/traders, market managers and administrators in one place:
compare market prices, list crops for sale, send enquiries, and contact farmers directly by phone or WhatsApp.

Built with plain HTML5, CSS3, vanilla JavaScript (ES modules), Node.js/Express, Supabase (PostgreSQL, Auth, Storage) and Vercel.
No React, Vue, Next.js, TypeScript or MongoDB.

---

## What is in the app

**Public pages**
- Home: hero, market price preview (demo labelled), latest crops, how it works.
- Market prices: compare by crop, district and market; summary (min / max / average / count); recent prices; source, date and verification badges.
- Marketplace: search and filter by crop, district, municipality, minimum quantity, maximum price and sort order; pagination.
- Product details: full listing, call / WhatsApp buttons, buyer enquiry form, report form.
- Login, Register (farmer or buyer), About (with terms and privacy at `#terms`), Contact (messages go to the admin inbox).

**Dashboards**
- Farmer: overview, my listings (edit, mark sold, relist, remove), add / edit listing with photo upload, buyer enquiries with status updates, embedded price comparison, profile + market manager application.
- Buyer: overview, crop search, my enquiries, profile + market manager application.
- Market manager: overview, add / edit prices for the assigned market, market info, market notices (publish / archive), submission history, profile.
- Administrator: overview stats, users (search, role change, market assignment, suspend / reactivate), manager applications (approve with market / reject), markets, listing moderation, prices (verify / reject / reopen / delete, add official or demo prices), crops, reports, contact messages, activity log, profile.

**Languages:** Nepali (default) and English. Text is stored in `public/locales/ne.json` and `en.json`; the switch is in the header.

**Design system:** green `#176B45`, soft green `#E8F2E9`, warm white `#FAF8F1`, harvest gold `#E8AE43`, dark text `#343D32`; fonts Inter and Noto Sans Devanagari; body text 16px; tap targets 48–52px; mobile bottom navigation.

---

## Project layout

```
khetibazar/
├── index.js                     Vercel entry point → exports the Express app from server/app.js
├── public/                      Static frontend (served by Vercel / server/dev.js)
│   ├── index.html
│   ├── pages/*.html             prices, marketplace, product, login, register, about, contact, farmer, buyer, manager, admin
│   ├── css/                     main.css, components.css, responsive.css
│   ├── js/                      api.js, auth.js, language.js, ui.js, icons.js, app.js
│   │   ├── components/          shell (header/footer/nav), listing card, price compare, marketplace, profile + manager apply
│   │   └── pages/               one module per page
│   ├── locales/                 ne.json, en.json
│   └── assets/                  logo.svg, favicon.svg, img/*.webp
├── server/
│   ├── app.js                   Express app (JSON API only)
│   ├── dev.js                   Local static + API server
│   ├── config/supabase.js       anon client, caller-token client, logout, storage public URL
│   ├── middleware/              auth, roles, rate limits, error handler
│   ├── validators/              whitelist/validate every write body and query parameter
│   └── routes/                  auth, profiles, markets, prices, listings, enquiries, announcements, reports, managerRequests, contact, uploads, admin
├── supabase/
│   ├── migrations/001_init.sql  tables, checks, indexes, triggers, RPCs, grants, RLS policies
│   ├── migrations/002_storage.sql  listing-images bucket + storage policies
│   └── seed.sql                 5 markets, 8 crops, 40 clearly labelled demo prices
├── scripts/seed-demo.js         Optional demo users + sample data (needs service-role key, local use only)
├── tests/                       db.test.js (PGlite), api.test.js (Express + in-memory double), demoData.test.js, helpers/
├── vercel.json                  Vercel settings: Express preset, security headers
├── .env.example
└── package.json
```

---

## Run it without any account (demo mode)

```bash
cd khetibazar
npm install
npm run demo        # http://localhost:3000
```

`npm run demo` starts the real frontend and the real Express API with an in-memory stand-in for Supabase
(`tests/helpers/fakeSupabase.js`). Data resets on every restart. Every price is labelled **Demo data**.

Demo logins (password for all: `Demo@1234`):

| Email | Role |
| --- | --- |
| `farmer@demo.test` | Farmer (Ram Bahadur Thapa) |
| `buyer@demo.test` | Buyer (Hari Prasad Traders) |
| `manager@demo.test` | Market manager (Dharan Market) |
| `admin@demo.test` | Administrator |

> The demo server is for local use only. Never deploy `tests/helpers/demoServer.js`.

---

## Run with a real Supabase project

1. Create a Supabase project.
2. In the Supabase SQL editor, run in this order:
   1. `supabase/migrations/001_init.sql`
   2. `supabase/migrations/002_storage.sql`
   3. `supabase/seed.sql` (optional demo prices, clearly labelled `source_type = 'demo'`)
3. Copy `.env.example` to `.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Project Settings → API).
4. `npm install && npm run dev`, then open http://localhost:3000
5. Create the first administrator: register a normal account, find its user id in Supabase (Authentication → Users), then run in the SQL editor:

   ```sql
   update profiles set role = 'admin' where id = '<your user id>';
   ```

Optional: `scripts/seed-demo.js` creates demo users (`admin@demo.test`, `farmer@demo.test`, `farmer2@demo.test`, `buyer@demo.test`, `manager@demo.test`, password `Demo@1234`) and sample listings, an enquiry, an announcement and a manager request. It is the only script that uses `SUPABASE_SERVICE_ROLE_KEY`; run it locally with `npm run seed`. Do not set the service-role key on the deployed site.

### Supabase Auth settings
- If email confirmation is enabled, registration returns a "confirm your email" message and the user must open the link before login.
- Signups can only become `farmer` or `buyer`. The database trigger `new_user()` forces this; staff roles are assigned only by an administrator through the admin RPCs.

---

## Tests

```bash
cd khetibazar
npm test
```

- `tests/db.test.js` runs the real migration SQL on PGlite (Postgres in WASM) with small Supabase auth/storage stubs and checks tables, triggers, RPCs, RLS policies and storage rules.
- `tests/api.test.js` runs the real Express app against an in-memory Supabase double and checks every route, role rule, validation error, rate-limit-related behaviour and error format.
- `tests/demoData.test.js` checks that the demo seed uses one timestamp for its rows and that `/api/prices/compare` returns the same result even when the clock ticks forward during seeding.

All suites passed locally (28 tests). They do **not** replace a test against a live Supabase project.

---

## API summary

All responses use `{ "data": ..., "meta"?: ... }` on success and `{ "error": { "code", "message", "field"? } }` on failure.

| Area | Routes |
| --- | --- |
| Config / health | `GET /api/health`, `GET /api/config`, `GET /api/crops` |
| Auth | `POST /api/auth/register`, `/login`, `/refresh`, `/logout` |
| Profile | `GET /api/profile`, `PUT /api/profile` |
| Markets | `GET /api/markets`, `GET /api/markets/mine`, `GET /api/markets/:id`, `POST /api/markets` (admin), `PUT /api/markets/:id` (admin / own market manager) |
| Prices | `GET /api/prices`, `GET /api/prices/compare`, `GET /api/prices/history` (manager/admin), `POST /api/prices`, `PUT /api/prices/:id` (manager, own unverified rows) |
| Listings | `GET /api/listings`, `GET /api/listings/mine`, `GET /api/listings/:id`, `POST /api/listings`, `PUT /api/listings/:id`, `PATCH /api/listings/:id/status`, `DELETE /api/listings/:id` |
| Enquiries | `GET /api/enquiries`, `GET /api/enquiries/:id`, `POST /api/enquiries` (buyer), `PATCH /api/enquiries/:id/status` (farmer/admin) |
| Uploads | `POST /api/uploads/image` (farmer, JPEG/PNG/WebP data URL ≤ 1.5 MB, magic-byte checked) |
| Announcements | `GET /api/announcements`, `GET /api/announcements/mine`, `POST /api/announcements`, `PUT /api/announcements/:id`, `DELETE /api/announcements/:id` |
| Reports / contact | `POST /api/reports`, `GET /api/reports/mine`, `POST /api/contact` |
| Manager requests | `GET /api/manager-requests/mine`, `POST /api/manager-requests` |
| Admin | `GET /api/admin/stats`, `/users`, `/manager-requests`, `/listings`, `/prices`, `/reports`, `/messages`, `/crops`, `/activity`; `PATCH /api/admin/users/:id/status`, `/users/:id/role`, `/manager-requests/:id`, `/listings/:id/status`, `/prices/:id`, `/reports/:id`, `/messages/:id`; `POST /api/admin/prices`, `/crops`; `PUT /api/admin/crops/:id`; `DELETE /api/admin/prices/:id` |

Rate limits: API 240 requests/min, auth 60 per 15 min, uploads 40 per 10 min, contact 15 per 10 min.

---

## Price data policy (important)

- **Demo data** — `source_type = 'demo'`, `source_name = 'Demo data (not live prices)'`. Always shown with a "Demo data" badge and banner. Seed prices are demo only.
- **Market manager** — a verified manager records prices for the market assigned to them. They appear as "From market manager" / "Pending check" and become **Verified** only after an administrator checks them. Managers cannot edit verified or rejected rows.
- **Government source (AMPIS)** — the label and source type exist, but there is **no AMPIS integration**. Government prices can be entered only by an administrator, manually, after real official access exists. Nothing is scraped or presented as government data without permission.
- Rejected prices are never shown publicly.

KhetiBazar does not take payments and does not deliver goods. The deal, payment, quality and delivery are between the farmer and the buyer.

---

## Security notes

- The browser never receives Supabase keys. It talks only to `/api/*` on the same origin and holds its own session tokens in `localStorage`.
- The server uses the anon key with the caller's access token, so **Row Level Security is the final authority**. No service-role key is used by the app.
- Every write body and query parameter is validated and whitelisted on the server; roles come from the database profile, never from the browser.
- Photos are shrunk in the browser, checked by magic bytes on the server, limited to 1.5 MB and stored only under the uploader's own folder in the `listing-images` bucket.
- Suspended accounts cannot log in or use authenticated routes. An administrator cannot suspend themselves or change their own role.

---

## Deploy to Vercel

1. Push the repository to GitHub (`khetibazar` is a folder inside the repository, not the repository root).
2. In Vercel, import the repository and set **Root Directory = `khetibazar`**.
3. Framework Preset: **Express**. Vercel detects it from `package.json` (dependency `express`) and the root `index.js`, and `vercel.json` also sets `"framework": "express"`. Build Command, Output Directory and Install Command stay empty / default.
4. Add environment variables for **Production** and **Preview**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   Do **not** add `SUPABASE_SERVICE_ROLE_KEY` (the seed script uses it locally only) and do not add `PORT`.
5. Deploy. Routing after deploy:
   - Files in `public/` (`/index.html`, `/pages/*.html`, `/css/`, `/js/`, `/locales/`, `/assets/`) are served by Vercel's CDN at the same paths.
   - Every other request, including every `/api/*` path, goes to the Express app in `server/app.js` through the root `index.js`. Express sees the real path (for example `/api/prices/compare`).
   - There is no rewrite rule in `vercel.json`. An older setup rewrote `/api/*` to `/api`, but then Express could see only `/api` and lose the sub-path; the Express preset already sends all non-static paths to the app with the full path.
6. Node.js version is pinned to `24.x` in `package.json` (`engines.node`); the Supabase libraries need Node 22 or newer. Vercel's default (26.x) also works, but `24.x` matches local development.
7. In Supabase, open **Authentication → URL Configuration** and set **Site URL** to the Vercel address (for example `https://<project>.vercel.app`) so email-confirmation links return to the deployed site.
8. After the first deploy, open `/api/health` (expects `{"data":{"ok":true,...}}`) and `/` on the Vercel URL, then test: register, confirm email, login, photo upload, and one full journey per role.

### Not verified yet
- This code was tested locally with the demo server, the API test double and PGlite. It has **not** been run against a live Supabase project or a real Vercel deployment, because no Supabase project credentials or Vercel login were available. Vercel routing was checked against the official Vercel Express runtime code and simulated locally, not on Vercel itself.
