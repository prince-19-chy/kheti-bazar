-- KhetiBazar — product image storage (Supabase Storage).
-- Run after 001_init.sql in the Supabase SQL editor.
--
-- The bucket is public for reading, so listing images show on the marketplace.
-- Uploads, replacements and deletes are allowed only inside the user's own folder:
--   listing-images/<user id>/<file>
-- The API validates and uploads with the caller's token, so these policies apply.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-images', 'listing-images', true, 1572864, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "listing_images_read" on storage.objects for select
  using (bucket_id = 'listing-images');

create policy "listing_images_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "listing_images_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "listing_images_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-images' and (storage.foldername(name))[1] = auth.uid()::text);
