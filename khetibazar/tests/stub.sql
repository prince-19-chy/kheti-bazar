-- local stand-in for Supabase's auth and storage schemas. Never run on Supabase.
create role anon; create role authenticated;
create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create schema storage; create table storage.buckets(id text,name text,public bool,file_size_limit int,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text); create function storage.foldername(n text) returns text[] language sql as $$select string_to_array(n,'/')$$;
grant usage on schema public,auth to anon,authenticated;
alter default privileges in schema public grant all on tables to anon,authenticated;
