-- KhetiBazar (खेतीबजार) — database schema, triggers, privileged functions and Row Level Security.
-- Run this file first in the Supabase SQL editor, then 002_storage.sql, then optionally seed.sql.
--
-- Design: every API request uses the caller's Supabase access token with the anon key.
-- Row Level Security is the final authority for who can read or write each row.
-- No service-role key is needed by the application.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone is null or phone ~ '^\+?[0-9]{7,15}$'),
  district text check (district is null or char_length(district) <= 80),
  municipality text check (municipality is null or char_length(municipality) <= 80),
  role text not null default 'buyer' check (role in ('farmer', 'buyer', 'market_manager', 'admin')),
  preferred_language text not null default 'ne' check (preferred_language in ('ne', 'en')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table markets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  district text not null check (char_length(district) between 2 and 80),
  municipality text not null check (char_length(municipality) between 2 and 80),
  address text check (address is null or char_length(address) <= 200),
  latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  manager_id uuid references profiles (id) on delete set null,
  is_verified boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (name, district)
);

create table crops (
  id int generated always as identity primary key,
  name_en text not null unique check (char_length(name_en) between 2 and 80),
  name_ne text not null check (char_length(name_ne) between 1 and 80),
  category text not null default 'vegetable' check (category in ('vegetable', 'fruit', 'grain', 'spice', 'other')),
  image_url text,
  is_active boolean not null default true
);

create table market_prices (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references markets (id) on delete cascade,
  crop_id int not null references crops (id),
  min_price numeric(12, 2) not null check (min_price >= 0),
  max_price numeric(12, 2) not null check (max_price >= 0),
  average_price numeric(12, 2) not null check (average_price >= 0),
  unit text not null check (unit in ('kg', 'quintal', 'ton', 'crate', 'piece', 'dozen')),
  source_type text not null check (source_type in ('official', 'manager', 'demo')),
  source_name text not null check (char_length(source_name) between 2 and 160),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'verified', 'rejected')),
  recorded_at date not null default current_date check (recorded_at <= current_date),
  submitted_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (min_price <= average_price and average_price <= max_price)
);

create table product_listings (
  id uuid primary key default gen_random_uuid(),
  farmer_id uuid not null references profiles (id) on delete cascade,
  seller_name text not null default '',
  crop_id int not null references crops (id),
  title text not null check (char_length(title) between 2 and 120),
  description text check (description is null or char_length(description) <= 1000),
  quantity numeric(12, 2) not null check (quantity > 0),
  unit text not null check (unit in ('kg', 'quintal', 'ton', 'crate', 'piece', 'dozen')),
  expected_price numeric(12, 2) check (expected_price is null or expected_price >= 0),
  price_unit text check (price_unit is null or price_unit in ('kg', 'quintal', 'ton', 'crate', 'piece', 'dozen')),
  district text not null check (char_length(district) between 2 and 80),
  municipality text not null check (char_length(municipality) between 2 and 80),
  location_details text check (location_details is null or char_length(location_details) <= 200),
  image_path text check (image_path is null or image_path ~ '^[0-9a-fA-F-]{36}/[A-Za-z0-9._-]+$'),
  harvest_date date,
  contact_phone text not null check (contact_phone ~ '^\+?[0-9]{7,15}$'),
  status text not null default 'active' check (status in ('active', 'sold', 'expired', 'removed')),
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table enquiries (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references product_listings (id) on delete cascade,
  buyer_id uuid not null references profiles (id) on delete cascade,
  farmer_id uuid not null references profiles (id) on delete cascade,
  buyer_name text not null check (char_length(buyer_name) between 2 and 120),
  contact_phone text not null check (contact_phone ~ '^\+?[0-9]{7,15}$'),
  required_quantity numeric(12, 2) not null check (required_quantity > 0),
  message text check (message is null or char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending', 'contacted', 'accepted', 'rejected', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references markets (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  description text not null check (char_length(description) between 2 and 2000),
  published_at timestamptz not null default now(),
  created_by uuid not null references profiles (id) on delete cascade,
  is_active boolean not null default true
);

create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references profiles (id) on delete cascade,
  listing_id uuid not null references product_listings (id) on delete cascade,
  reason text not null check (reason in ('fake_listing', 'wrong_price', 'spam', 'abuse', 'other')),
  description text check (description is null or char_length(description) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

create table manager_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  market_id uuid references markets (id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles (id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (char_length(email) between 5 and 254),
  phone text check (phone is null or phone ~ '^\+?[0-9]{7,15}$'),
  subject text not null check (char_length(subject) between 2 and 120),
  message text not null check (char_length(message) between 5 and 2000),
  status text not null default 'new' check (status in ('new', 'read')),
  created_at timestamptz not null default now()
);

create table audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index profiles_role_idx on profiles (role);
create index markets_district_idx on markets (district, is_active);
create index markets_manager_idx on markets (manager_id);
create index crops_active_idx on crops (is_active);
create index market_prices_crop_idx on market_prices (crop_id, recorded_at desc);
create index market_prices_market_idx on market_prices (market_id, crop_id, recorded_at desc);
create index market_prices_submitted_idx on market_prices (submitted_by);
create index listings_browse_idx on product_listings (status, crop_id, district);
create index listings_farmer_idx on product_listings (farmer_id, created_at desc);
create index listings_created_idx on product_listings (created_at desc);
create index enquiries_buyer_idx on enquiries (buyer_id, created_at desc);
create index enquiries_farmer_idx on enquiries (farmer_id, created_at desc);
create index enquiries_listing_idx on enquiries (listing_id);
create index announcements_market_idx on announcements (market_id, published_at desc);
create index reports_status_idx on reports (status, created_at desc);
create index manager_requests_status_idx on manager_requests (status, created_at desc);
create unique index manager_requests_one_pending_idx on manager_requests (user_id) where status = 'pending';
create index audit_logs_created_idx on audit_logs (created_at desc);
create index contact_messages_status_idx on contact_messages (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Helper functions used by policies
-- ---------------------------------------------------------------------------

-- Role of the caller. Returns null when the account is suspended or missing.
create function my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and is_active
$$;

-- True when the caller is an active, verified manager of market m.
create function manages(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(my_role() = 'market_manager' and exists (
    select 1 from markets
    where id = m and manager_id = auth.uid() and is_verified and is_active
  ), false)
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Signup: create the profile. A browser can only choose farmer or buyer.
-- District, municipality and language come from signup metadata.
create function new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, phone, district, municipality, preferred_language, role)
  values (
    new.id,
    lower(new.email),
    left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120),
    nullif(left(coalesce(new.raw_user_meta_data->>'phone', ''), 20), ''),
    nullif(left(coalesce(new.raw_user_meta_data->>'district', ''), 80), ''),
    nullif(left(coalesce(new.raw_user_meta_data->>'municipality', ''), 80), ''),
    case when new.raw_user_meta_data->>'preferred_language' = 'en' then 'en' else 'ne' end,
    case when new.raw_user_meta_data->>'role' = 'farmer' then 'farmer' else 'buyer' end
  );
  return new;
end $$;

create trigger on_signup after insert on auth.users
for each row execute function new_user();

-- Listings: copy the seller name and keep updated_at current.
create function fill_listing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select full_name into new.seller_name from profiles where id = new.farmer_id;
    new.seller_name := coalesce(new.seller_name, '');
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger listings_fill before insert or update on product_listings
for each row execute function fill_listing();

-- Enquiries: the server decides the farmer and forces the pending status.
-- Only active, unexpired listings can receive enquiries.
create function fill_enquiry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select farmer_id into new.farmer_id from product_listings
      where id = new.listing_id and status = 'active' and expires_at > now();
    if new.farmer_id is null then
      raise exception using errcode = 'KB001', message = 'this listing is no longer available';
    end if;
    new.status := 'pending';
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger enquiries_fill before insert or update on enquiries
for each row execute function fill_enquiry();

-- Audit trail for important changes. Runs as the function owner so API users
-- never get write access to audit_logs.
create function log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  detail jsonb := jsonb_build_object('new', case when tg_op = 'DELETE' then null else to_jsonb(new) end);
begin
  if tg_op = 'UPDATE' then
    detail := jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new));
  end if;
  insert into audit_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), tg_table_name || '.' || lower(tg_op), tg_table_name, rec->>'id', detail);
  return null;
end $$;

create trigger audit_profiles after update of role, is_active on profiles
for each row execute function log_change();
create trigger audit_markets_insert after insert on markets
for each row execute function log_change();
create trigger audit_markets_update after update on markets
for each row execute function log_change();
create trigger audit_prices_insert after insert on market_prices
for each row execute function log_change();
create trigger audit_prices_update after update of min_price, max_price, average_price, verification_status on market_prices
for each row execute function log_change();
create trigger audit_listings_insert after insert on product_listings
for each row execute function log_change();
create trigger audit_listings_update after update of status on product_listings
for each row execute function log_change();
create trigger audit_enquiries_insert after insert on enquiries
for each row execute function log_change();
create trigger audit_enquiries_update after update of status on enquiries
for each row execute function log_change();
create trigger audit_announcements_insert after insert on announcements
for each row execute function log_change();
create trigger audit_announcements_update after update of is_active on announcements
for each row execute function log_change();
create trigger audit_reports_insert after insert on reports
for each row execute function log_change();
create trigger audit_reports_update after update of status on reports
for each row execute function log_change();
create trigger audit_requests_insert after insert on manager_requests
for each row execute function log_change();
create trigger audit_requests_update after update of status on manager_requests
for each row execute function log_change();
create trigger audit_contact_insert after insert on contact_messages
for each row execute function log_change();

-- ---------------------------------------------------------------------------
-- Privileged functions (administrator only). They are security definer, check
-- the caller's role themselves, and keep profile privileges out of API grants.
-- Custom SQLSTATE codes: KB400 = bad request, KB403 = forbidden, KB404 = not found.
-- ---------------------------------------------------------------------------

create function admin_set_user_active(p_user uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' then
    raise exception using errcode = 'KB403', message = 'administrator access required';
  end if;
  if p_active is null then
    raise exception using errcode = 'KB400', message = 'is_active is required';
  end if;
  if not exists (select 1 from profiles where id = p_user) then
    raise exception using errcode = 'KB404', message = 'user not found';
  end if;
  if p_user = auth.uid() and not p_active then
    raise exception using errcode = 'KB400', message = 'you cannot suspend your own account';
  end if;
  update profiles set is_active = p_active where id = p_user;
end $$;

create function admin_set_user_role(p_user uuid, p_role text, p_market uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  cur_role text;
begin
  if my_role() is distinct from 'admin' then
    raise exception using errcode = 'KB403', message = 'administrator access required';
  end if;
  if p_role is null or p_role not in ('farmer', 'buyer', 'market_manager', 'admin') then
    raise exception using errcode = 'KB400', message = 'invalid role';
  end if;
  select role into cur_role from profiles where id = p_user for update;
  if not found then
    raise exception using errcode = 'KB404', message = 'user not found';
  end if;
  if p_user = auth.uid() and p_role <> cur_role then
    raise exception using errcode = 'KB400', message = 'you cannot change your own role';
  end if;
  if p_role = 'market_manager' then
    if p_market is not null then
      update markets set manager_id = p_user, is_verified = true where id = p_market and is_active;
      if not found then
        raise exception using errcode = 'KB400', message = 'market not found or inactive';
      end if;
    end if;
  else
    update markets set manager_id = null where manager_id = p_user;
  end if;
  update profiles set role = p_role where id = p_user;
end $$;

create function admin_decide_manager_request(p_request uuid, p_approve boolean, p_market uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  r manager_requests%rowtype;
  m uuid;
  active boolean;
begin
  if my_role() is distinct from 'admin' then
    raise exception using errcode = 'KB403', message = 'administrator access required';
  end if;
  select * into r from manager_requests where id = p_request for update;
  if not found then
    raise exception using errcode = 'KB404', message = 'request not found';
  end if;
  if r.status <> 'pending' then
    raise exception using errcode = 'KB400', message = 'this request was already reviewed';
  end if;
  if p_approve is null then
    raise exception using errcode = 'KB400', message = 'decision is required';
  end if;
  if p_approve then
    m := coalesce(p_market, r.market_id);
    if m is null then
      raise exception using errcode = 'KB400', message = 'choose a market for this manager';
    end if;
    select is_active into active from profiles where id = r.user_id;
    if active is null then
      raise exception using errcode = 'KB404', message = 'user not found';
    end if;
    if not active then
      raise exception using errcode = 'KB400', message = 'the user is suspended';
    end if;
    update markets set manager_id = r.user_id, is_verified = true where id = m and is_active;
    if not found then
      raise exception using errcode = 'KB400', message = 'market not found or inactive';
    end if;
    update profiles set role = 'market_manager' where id = r.user_id;
    update manager_requests
      set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), market_id = m
      where id = p_request;
  else
    update manager_requests
      set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
      where id = p_request;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table profiles enable row level security;
alter table markets enable row level security;
alter table crops enable row level security;
alter table market_prices enable row level security;
alter table product_listings enable row level security;
alter table enquiries enable row level security;
alter table announcements enable row level security;
alter table reports enable row level security;
alter table manager_requests enable row level security;
alter table contact_messages enable row level security;
alter table audit_logs enable row level security;

revoke all on profiles, markets, crops, market_prices, product_listings, enquiries,
  announcements, reports, manager_requests, contact_messages, audit_logs from anon, authenticated;

-- Public read access
grant select on markets, crops, market_prices, product_listings, announcements to anon, authenticated;

-- Signed-in users
grant select on profiles, enquiries, reports, manager_requests to authenticated;
grant select on audit_logs to authenticated;
grant insert on product_listings, enquiries, market_prices, announcements, reports,
  manager_requests, markets, crops, contact_messages to authenticated;
grant insert on contact_messages to anon;
grant select, update (status) on contact_messages to authenticated;
grant update (full_name, phone, district, municipality, preferred_language) on profiles to authenticated;
grant update (crop_id, title, description, quantity, unit, expected_price, price_unit, district,
  municipality, location_details, contact_phone, image_path, harvest_date, status, expires_at)
  on product_listings to authenticated;
grant update (status) on enquiries to authenticated;
grant update (status) on reports to authenticated;
grant update on market_prices, markets, crops, announcements to authenticated;
grant delete on market_prices to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- profiles
create policy profiles_read on profiles for select to authenticated
  using (id = auth.uid() or my_role() = 'admin');
create policy profiles_update_own on profiles for update to authenticated
  using (id = auth.uid() and my_role() is not null)
  with check (id = auth.uid());

-- markets
create policy markets_read on markets for select
  using (is_active or my_role() = 'admin' or manager_id = auth.uid());
create policy markets_admin_insert on markets for insert to authenticated
  with check (my_role() = 'admin');
create policy markets_admin_update on markets for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');
create policy markets_manager_update on markets for update to authenticated
  using (manages(id))
  with check (manages(id) and is_verified and is_active and manager_id = auth.uid());

-- crops
create policy crops_read on crops for select using (true);
create policy crops_admin on crops for all to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- market_prices
create policy prices_read on market_prices for select using (true);
create policy prices_admin on market_prices for all to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');
create policy prices_manager_insert on market_prices for insert to authenticated
  with check (manages(market_id) and source_type = 'manager'
    and verification_status = 'unverified' and submitted_by = auth.uid());
create policy prices_manager_update on market_prices for update to authenticated
  using (manages(market_id) and source_type = 'manager'
    and verification_status = 'unverified' and submitted_by = auth.uid())
  with check (manages(market_id) and source_type = 'manager'
    and verification_status = 'unverified' and submitted_by = auth.uid());

-- product_listings
create policy listings_read on product_listings for select
  using ((status = 'active' and expires_at > now()) or farmer_id = auth.uid() or my_role() = 'admin');
create policy listings_farmer_insert on product_listings for insert to authenticated
  with check (farmer_id = auth.uid() and my_role() = 'farmer' and status = 'active'
    and expires_at <= now() + interval '31 days'
    and (image_path is null or image_path like auth.uid()::text || '/%'));
create policy listings_farmer_update on product_listings for update to authenticated
  using (farmer_id = auth.uid() and my_role() = 'farmer' and status <> 'removed')
  with check (farmer_id = auth.uid() and my_role() = 'farmer'
    and (image_path is null or image_path like auth.uid()::text || '/%'));
create policy listings_admin_update on product_listings for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- enquiries: only the buyer, the seller and administrators can read a row.
create policy enquiries_read on enquiries for select to authenticated
  using (auth.uid() in (buyer_id, farmer_id) or my_role() = 'admin');
create policy enquiries_buyer_insert on enquiries for insert to authenticated
  with check (buyer_id = auth.uid() and my_role() = 'buyer' and status = 'pending');
create policy enquiries_update on enquiries for update to authenticated
  using ((farmer_id = auth.uid() and my_role() = 'farmer') or my_role() = 'admin')
  with check ((farmer_id = auth.uid() and my_role() = 'farmer') or my_role() = 'admin');

-- announcements
create policy announcements_read on announcements for select
  using (is_active or my_role() = 'admin' or manages(market_id));
create policy announcements_insert on announcements for insert to authenticated
  with check (my_role() = 'admin' or (manages(market_id) and created_by = auth.uid() and is_active));
create policy announcements_update on announcements for update to authenticated
  using (my_role() = 'admin' or manages(market_id))
  with check (my_role() = 'admin' or (manages(market_id) and created_by = auth.uid()));

-- reports
create policy reports_read on reports for select to authenticated
  using (reporter_id = auth.uid() or my_role() = 'admin');
create policy reports_insert on reports for insert to authenticated
  with check (reporter_id = auth.uid() and my_role() is not null and status = 'open');
create policy reports_admin_update on reports for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- manager_requests: users apply; only the admin RPC decides.
create policy requests_read on manager_requests for select to authenticated
  using (user_id = auth.uid() or my_role() = 'admin');
create policy requests_insert on manager_requests for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending' and my_role() in ('farmer', 'buyer'));

-- contact_messages: anyone may send a message; only administrators can read them.
create policy contact_insert on contact_messages for insert to anon, authenticated
  with check (status = 'new');
create policy contact_read on contact_messages for select to authenticated
  using (my_role() = 'admin');
create policy contact_update on contact_messages for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- audit_logs: read-only for administrators; rows are written by triggers only.
create policy audit_read on audit_logs for select to authenticated
  using (my_role() = 'admin');

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke all on function new_user() from public;
revoke all on function fill_listing() from public;
revoke all on function fill_enquiry() from public;
revoke all on function log_change() from public;
revoke all on function my_role() from public;
revoke all on function manages(uuid) from public;
revoke all on function admin_set_user_active(uuid, boolean) from public;
revoke all on function admin_set_user_role(uuid, text, uuid) from public;
revoke all on function admin_decide_manager_request(uuid, boolean, uuid) from public;

grant execute on function my_role() to anon, authenticated;
grant execute on function manages(uuid) to anon, authenticated;
grant execute on function admin_set_user_active(uuid, boolean) to authenticated;
grant execute on function admin_set_user_role(uuid, text, uuid) to authenticated;
grant execute on function admin_decide_manager_request(uuid, boolean, uuid) to authenticated;
