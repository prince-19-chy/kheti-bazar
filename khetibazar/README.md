# KhetiBazar (खेतीबजार)
## Setup
1. Create a Supabase project. In the SQL Editor run `supabase/migrations/001_init.sql`, then `supabase/seed.sql` (demo prices).
2. `cp .env.example .env` and fill the URL, anon key and service-role key (server only, never commit).
3. `npm install && npm run dev`, then open http://localhost:3000
4. Register, then make yourself admin in the SQL Editor:
   `update profiles set role='admin' where id=(select id from auth.users where email='you@example.com');`
5. Demo accounts and listings: register a farmer and a buyer, publish a crop, send an enquiry. For a manager, register then assign the role and market from the admin dashboard.

## Deploy
Push to GitHub, import into Vercel (preset "Other"), add the three environment variables, deploy. Pushes redeploy automatically.

## Test checklist
Farmer: register, publish with photo, edit, mark sold, see enquiry. Buyer: search, filter, call, WhatsApp, enquire. Manager: add and update price. Admin: roles, suspend, moderate, reports.

## Not included
Full end-to-end tests, saved listings, sample users/listings/enquiries in the seed, editing or restoring markets and crops, resolving complaints beyond closing them. No AMPIS integration (no authorised API). Rate limiting is per serverless instance.

## Database permission check
`tests/rls.sql` runs on a throwaway local Postgres after `tests/stub.sql`, the migration and seed. Never run these on Supabase.
