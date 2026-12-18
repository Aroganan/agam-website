-- Run this migration once in the Supabase SQL editor before using inventory features.
alter table public.marketplace_products
  add column if not exists inventory_code text,
  add column if not exists inventory_location text not null default 'UNASSIGNED',
  add column if not exists stock_quantity integer not null default 0;

update public.marketplace_products
set inventory_code = 'AGM-' || upper(substr(replace(id::text, '-', ''), 1, 8))
where inventory_code is null or btrim(inventory_code) = '';

alter table public.marketplace_products
  alter column inventory_code set not null;

alter table public.marketplace_products
  drop constraint if exists marketplace_products_stock_quantity_check;
alter table public.marketplace_products
  add constraint marketplace_products_stock_quantity_check check (stock_quantity >= 0);

create unique index if not exists marketplace_products_inventory_code_key
  on public.marketplace_products (inventory_code);

create index if not exists marketplace_products_inventory_search
  on public.marketplace_products (inventory_location, inventory_code);
