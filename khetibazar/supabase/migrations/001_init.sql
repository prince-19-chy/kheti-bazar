create table profiles(id uuid primary key references auth.users on delete cascade, full_name text not null, phone text, role text not null default 'buyer' check(role in('farmer','buyer','market_manager','admin')), district text, municipality text, preferred_language text not null default 'ne', is_suspended boolean not null default false, created_at timestamptz not null default now());
create table markets(id uuid primary key default gen_random_uuid(), name text not null unique, district text not null, municipality text, address text, latitude numeric, longitude numeric, manager_id uuid references profiles, is_verified boolean not null default false, is_active boolean not null default true, created_at timestamptz not null default now());
create table crops(id uuid primary key default gen_random_uuid(), name_en text not null unique, name_ne text not null, category text not null default 'vegetable', image_url text, is_active boolean not null default true);
create table market_prices(id uuid primary key default gen_random_uuid(), market_id uuid not null references markets, crop_id uuid not null references crops, min_price numeric not null check(min_price>0), max_price numeric not null, average_price numeric not null, unit text not null default 'kg', source_type text not null check(source_type in('official','manager','demo')), source_name text not null, verification_status text not null default 'unverified' check(verification_status in('unverified','verified','rejected')), recorded_at date not null default current_date, submitted_by uuid references profiles, created_at timestamptz not null default now(), check(average_price between min_price and max_price), unique(market_id,crop_id,recorded_at,source_type));
create table product_listings(id uuid primary key default gen_random_uuid(), farmer_id uuid not null references profiles, seller_name text, crop_id uuid not null references crops, title text, description text, quantity numeric not null check(quantity>0), unit text not null check(unit in('kg','quintal','ton','crate')), expected_price numeric check(expected_price>0), price_unit text, district text not null, municipality text, location_details text, contact_phone text not null, image_path text, harvest_date date, status text not null default 'active' check(status in('active','sold','expired','removed')), expires_at timestamptz not null default now()+interval '30 days', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table enquiries(id uuid primary key default gen_random_uuid(), listing_id uuid not null references product_listings, buyer_id uuid not null references profiles, farmer_id uuid not null references profiles, buyer_name text not null, contact text not null, required_quantity numeric not null check(required_quantity>0), message text, status text not null default 'pending' check(status in('pending','contacted','accepted','rejected','closed')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table announcements(id uuid primary key default gen_random_uuid(), market_id uuid not null references markets, title text not null, description text not null, published_at timestamptz not null default now(), created_by uuid not null references profiles, is_active boolean not null default true);
create table reports(id uuid primary key default gen_random_uuid(), reporter_id uuid not null references profiles, listing_id uuid references product_listings, reason text not null, description text, status text not null default 'open' check(status in('open','closed')), created_at timestamptz not null default now());
create table audit_logs(id bigint generated always as identity primary key, actor_id uuid references profiles, action text not null, entity_type text, entity_id text, details jsonb, created_at timestamptz not null default now());
create index on market_prices(crop_id,recorded_at desc);
create index on product_listings(status,crop_id,district);
create index on enquiries(farmer_id); create index on enquiries(buyer_id);

create function my_role() returns text language sql stable security definer set search_path=public as $$select role from profiles where id=auth.uid() and not is_suspended$$;
create function manages(m uuid) returns boolean language sql stable security definer set search_path=public as $$select my_role()='admin' or (my_role()='market_manager' and exists(select 1 from markets where id=m and manager_id=auth.uid()))$$;
create function on_signup() returns trigger language plpgsql security definer set search_path=public as $$begin
 insert into profiles(id,full_name,phone,district,role) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','User'),new.raw_user_meta_data->>'phone',new.raw_user_meta_data->>'district',
 case when new.raw_user_meta_data->>'role'='farmer' then 'farmer' else 'buyer' end); return new; end$$;
create trigger signup after insert on auth.users for each row execute function on_signup();
create function set_seller() returns trigger language plpgsql security definer set search_path=public as $$begin select full_name into new.seller_name from profiles where id=new.farmer_id; return new; end$$;
create trigger seller before insert or update on product_listings for each row execute function set_seller();
create function set_farmer() returns trigger language plpgsql security definer set search_path=public as $$begin
 select farmer_id into new.farmer_id from product_listings where id=new.listing_id and status='active' and expires_at>now();
 if new.farmer_id is null then raise exception 'Listing unavailable'; end if; new.status='pending'; return new; end$$;
create trigger farmer before insert on enquiries for each row execute function set_farmer();

do $$declare t text; begin foreach t in array array['profiles','markets','crops','market_prices','product_listings','enquiries','announcements','reports','audit_logs'] loop execute format('alter table %I enable row level security',t); end loop; end$$;
create policy a on profiles for select using(id=auth.uid() or my_role()='admin');
create policy b on profiles for update using(id=auth.uid());
revoke update on profiles from anon,authenticated;
grant update(full_name,phone,district,municipality,preferred_language) on profiles to authenticated;
create policy a on markets for select using(true);
create policy b on markets for all using(my_role()='admin') with check(my_role()='admin');
create policy a on crops for select using(true);
create policy b on crops for all using(my_role()='admin') with check(my_role()='admin');
create policy a on market_prices for select using(verification_status<>'rejected' or manages(market_id));
create policy b on market_prices for insert with check(manages(market_id) and submitted_by=auth.uid() and (source_type='manager' or my_role()='admin'));
create policy c on market_prices for update using(manages(market_id)) with check(manages(market_id) and (source_type='manager' or my_role()='admin'));
create policy a on product_listings for select using(status='active' or farmer_id=auth.uid() or my_role()='admin');
create policy b on product_listings for insert with check(farmer_id=auth.uid() and my_role()='farmer');
create policy c on product_listings for update using((farmer_id=auth.uid() and my_role()='farmer' and status<>'removed') or my_role()='admin') with check(farmer_id=auth.uid() or my_role()='admin');
create policy a on enquiries for select using(auth.uid() in(buyer_id,farmer_id) or my_role()='admin');
create policy b on enquiries for insert with check(buyer_id=auth.uid() and my_role()='buyer');
create policy c on enquiries for update using((farmer_id=auth.uid() and my_role()='farmer') or my_role()='admin');
revoke update on enquiries from anon,authenticated; grant update(status,updated_at) on enquiries to authenticated;
create policy a on announcements for select using(is_active);
create policy b on announcements for insert with check(manages(market_id) and created_by=auth.uid());
create policy a on reports for select using(reporter_id=auth.uid() or my_role()='admin');
create policy b on reports for insert with check(reporter_id=auth.uid() and my_role() is not null);
create policy c on reports for update using(my_role()='admin');
create policy a on audit_logs for select using(my_role()='admin');
create policy b on audit_logs for insert with check(my_role()='admin' and actor_id=auth.uid());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('crops','crops',true,2097152,array['image/jpeg']);
create policy crop_upload on storage.objects for insert to authenticated with check(bucket_id='crops' and (storage.foldername(name))[1]=auth.uid()::text and public.my_role()='farmer');
