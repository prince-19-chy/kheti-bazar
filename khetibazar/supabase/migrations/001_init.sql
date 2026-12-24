create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '', phone text, district text, municipality text,
  role text not null default 'buyer' check (role in ('farmer','buyer','market_manager','admin')),
  preferred_language text not null default 'ne' check (preferred_language in ('ne','en')),
  is_active boolean not null default true, created_at timestamptz not null default now());
create table markets (
  id uuid primary key default gen_random_uuid(), name text not null, district text not null,
  municipality text not null, address text, latitude numeric, longitude numeric,
  manager_id uuid references profiles, is_verified boolean not null default false,
  is_active boolean not null default true, created_at timestamptz not null default now(), unique (name, district));
create table crops (
  id int generated always as identity primary key, name_en text not null unique, name_ne text not null,
  category text not null default 'vegetable', image_url text, is_active boolean not null default true);
create table market_prices (
  id uuid primary key default gen_random_uuid(), market_id uuid not null references markets,
  crop_id int not null references crops, min_price numeric not null check (min_price >= 0),
  max_price numeric not null, average_price numeric not null, unit text not null,
  source_type text not null check (source_type in ('official','manager','demo')), source_name text not null,
  verification_status text not null default 'unverified' check (verification_status in ('unverified','verified','rejected')),
  recorded_at date not null default current_date, submitted_by uuid references profiles,
  created_at timestamptz not null default now(),
  check (min_price <= average_price and average_price <= max_price));
create table product_listings (
  id uuid primary key default gen_random_uuid(), farmer_id uuid not null references profiles,
  seller_name text not null default '', crop_id int not null references crops, title text not null,
  description text, quantity numeric not null check (quantity > 0),
  unit text not null check (unit in ('kg','quintal','ton','crate','piece')),
  expected_price numeric check (expected_price >= 0), price_unit text, district text not null,
  municipality text not null, location_details text, image_path text, harvest_date date,
  contact_phone text not null check (contact_phone ~ '^\+?[0-9]{7,15}$'),
  status text not null default 'active' check (status in ('active','sold','expired','removed')),
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table enquiries (
  id uuid primary key default gen_random_uuid(), listing_id uuid not null references product_listings,
  buyer_id uuid not null references profiles, farmer_id uuid not null references profiles,
  buyer_name text not null, contact_phone text not null check (contact_phone ~ '^\+?[0-9]{7,15}$'),
  required_quantity numeric not null check (required_quantity > 0), message text,
  status text not null default 'pending' check (status in ('pending','contacted','accepted','rejected','closed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table announcements (
  id uuid primary key default gen_random_uuid(), market_id uuid not null references markets,
  title text not null, description text not null, published_at timestamptz not null default now(),
  created_by uuid not null references profiles, is_active boolean not null default true);
create table reports (
  id uuid primary key default gen_random_uuid(), reporter_id uuid not null references profiles,
  listing_id uuid not null references product_listings, reason text not null, description text,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now());
create table audit_logs (
  id bigint generated always as identity primary key, actor_id uuid references profiles,
  action text not null, entity_type text not null, entity_id text, details jsonb,
  created_at timestamptz not null default now());
create index on product_listings (status, crop_id, district);
create index on product_listings (farmer_id);
create index on market_prices (crop_id, market_id, recorded_at desc);
create index on enquiries (buyer_id);
create index on enquiries (farmer_id);

create function my_role() returns text language sql stable security definer set search_path = public
  as $$ select role from profiles where id = auth.uid() and is_active $$;
create function manages(m uuid) returns boolean language sql stable security definer set search_path = public
  as $$ select coalesce(my_role() = 'market_manager' and exists
    (select 1 from markets where id = m and manager_id = auth.uid() and is_verified and is_active), false) $$;

-- Signup may choose farmer or buyer only.
create function new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, phone, role) values (new.id,
    coalesce(new.raw_user_meta_data->>'full_name',''), new.raw_user_meta_data->>'phone',
    case when new.raw_user_meta_data->>'role' = 'farmer' then 'farmer' else 'buyer' end);
  return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function new_user();

create function fill_listing() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select full_name into new.seller_name from profiles where id = new.farmer_id;
  end if;
  new.updated_at = now(); return new;
end $$;
create trigger fill_listing before insert or update on product_listings for each row execute function fill_listing();

create function fill_enquiry() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    select farmer_id into new.farmer_id from product_listings
      where id = new.listing_id and status = 'active' and expires_at > now();
    if new.farmer_id is null then raise exception 'listing unavailable'; end if;
    new.status = 'pending';
  end if;
  new.updated_at = now(); return new;
end $$;
create trigger fill_enquiry before insert or update on enquiries for each row execute function fill_enquiry();

do $$ declare t text; begin
  foreach t in array array['profiles','markets','crops','market_prices','product_listings','enquiries','announcements','reports','audit_logs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
  end loop;
end $$;

grant select on markets, crops, market_prices, product_listings, announcements to anon, authenticated;
grant select on profiles, enquiries, reports, audit_logs to authenticated;
grant insert on product_listings, enquiries, reports, market_prices, markets, crops, announcements to authenticated;
grant update (full_name, phone, district, municipality, preferred_language) on profiles to authenticated;
grant update (crop_id, title, description, quantity, unit, expected_price, price_unit, district, municipality,
  location_details, contact_phone, image_path, harvest_date, status) on product_listings to authenticated;
grant update (status) on enquiries, reports to authenticated;
grant update on markets, crops, market_prices, announcements to authenticated;

create policy p_read on profiles for select using (id = auth.uid() or my_role() = 'admin');
create policy p_edit on profiles for update using (id = auth.uid() and my_role() is not null);
create policy m_read on markets for select using (is_active or my_role() = 'admin');
create policy m_admin on markets for all using (my_role() = 'admin');
create policy c_read on crops for select using (true);
create policy c_admin on crops for all using (my_role() = 'admin');
create policy mp_read on market_prices for select using (true);
create policy mp_admin on market_prices for all using (my_role() = 'admin');
create policy mp_add on market_prices for insert with check
  (manages(market_id) and source_type = 'manager' and verification_status = 'unverified' and submitted_by = auth.uid());
create policy mp_edit on market_prices for update using (manages(market_id) and source_type = 'manager')
  with check (manages(market_id) and source_type = 'manager' and verification_status = 'unverified' and submitted_by = auth.uid());
create policy l_read on product_listings for select using
  ((status = 'active' and expires_at > now()) or farmer_id = auth.uid() or my_role() = 'admin');
create policy l_add on product_listings for insert with check
  (farmer_id = auth.uid() and my_role() = 'farmer' and status = 'active' and expires_at <= now() + interval '31 days');
create policy l_edit on product_listings for update
  using ((farmer_id = auth.uid() and my_role() = 'farmer' and status <> 'removed') or my_role() = 'admin')
  with check (farmer_id = auth.uid() or my_role() = 'admin');
create policy e_read on enquiries for select using (auth.uid() in (buyer_id, farmer_id) or my_role() = 'admin');
create policy e_add on enquiries for insert with check (buyer_id = auth.uid() and my_role() = 'buyer');
create policy e_edit on enquiries for update using ((farmer_id = auth.uid() and my_role() = 'farmer') or my_role() = 'admin');
create policy a_read on announcements for select using (is_active or my_role() = 'admin' or manages(market_id));
create policy a_write on announcements for all using (my_role() = 'admin' or manages(market_id))
  with check (my_role() = 'admin' or (manages(market_id) and created_by = auth.uid()));
create policy r_read on reports for select using (reporter_id = auth.uid() or my_role() = 'admin');
create policy r_add on reports for insert with check (reporter_id = auth.uid() and my_role() is not null and status = 'open');
create policy r_edit on reports for update using (my_role() = 'admin');
create policy log_read on audit_logs for select using (my_role() = 'admin');
