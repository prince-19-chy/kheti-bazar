# KhetiBazar (खेतीबजार)
किसान र बजारलाई एउटै ठाउँमा।

## Setup
1. In the Supabase SQL editor run `supabase/migrations/001_init.sql`, then (optional, demo only) `supabase/seed.sql`.
2. `cp .env.example .env` and add your project URL and anon/publishable key.
3. `npm install && npm run dev`, then open http://localhost:3000/api/crops
4. First admin: register, then in the SQL editor run `update profiles set role='admin' where id='<your user id>';`

## Deploy
Push to GitHub, import into Vercel, set the two variables from `.env.example`. No service-role key is needed yet.

## Architecture
Browser → Supabase Auth (signup metadata: full_name, phone, role) → Express API with `Authorization: Bearer <token>` → Postgres with RLS.

## API
- GET /api/crops, /api/markets; GET, PUT /api/profile
- GET /api/prices, /prices/compare, /prices/history; POST, PUT /api/prices (manager)
- GET, POST /api/listings; GET, PUT, DELETE /api/listings/:id; PATCH /:id/status
- GET, POST /api/enquiries; GET /:id; PATCH /:id/status

## Status
- [x] Planning and foundation: schema, RLS, core API (not yet run or tested)
- [ ] Public pages, login/registration, Nepali/English, image upload
- [ ] Farmer and buyer dashboards
- [ ] Manager and admin screens and APIs, announcements, reports, audit logging
- [ ] Sample users/listings/enquiries, tests, deployment check
