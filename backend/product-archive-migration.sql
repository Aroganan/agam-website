-- Run after marketplace-migration.sql and marketplace-enhancements.sql.
alter table public.marketplace_products
  add column if not exists archived_at timestamptz,
  add column if not exists archived_was_published boolean;

drop policy if exists "Anyone can view published marketplace products" on public.marketplace_products;
create policy "Anyone can view published marketplace products"
  on public.marketplace_products for select to anon, authenticated
  using (is_published and archived_at is null);
