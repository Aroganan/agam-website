create table if not exists public.marketplace_products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  brand text not null default '' check (length(brand) <= 120),
  category text not null default '' check (length(category) <= 80),
  short_description text not null check (length(short_description) between 1 and 240),
  description text not null default '' check (length(description) <= 5000),
  keywords text[] not null default '{}',
  price_lkr numeric(12, 2) not null check (price_lkr > 0),
  price_amount numeric(12, 2) not null check (price_amount > 0),
  currency_code text not null default 'LKR' check (currency_code in ('LKR', 'USD')),
  discount_type text not null default 'percentage' check (discount_type in ('percentage', 'fixed')),
  discount_value numeric(12, 2) not null default 0 check (discount_value >= 0),
  discount_start_at timestamptz,
  discount_end_at timestamptz,
  rating numeric(2, 1) check (rating between 0 and 5),
  rating_count integer not null default 0 check (rating_count >= 0),
  image_path text not null,
  is_available boolean not null default true,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.marketplace_products enable row level security;

drop policy if exists "Anyone can view published marketplace products" on public.marketplace_products;
create policy "Anyone can view published marketplace products"
  on public.marketplace_products for select to anon, authenticated
  using (is_published);

drop policy if exists "Admins can view all marketplace products" on public.marketplace_products;
create policy "Admins can view all marketplace products"
  on public.marketplace_products for select to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can add marketplace products" on public.marketplace_products;
create policy "Admins can add marketplace products"
  on public.marketplace_products for insert to authenticated
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can update marketplace products" on public.marketplace_products;
create policy "Admins can update marketplace products"
  on public.marketplace_products for update to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can delete marketplace products" on public.marketplace_products;
create policy "Admins can delete marketplace products"
  on public.marketplace_products for delete to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

create index if not exists marketplace_products_public_order
  on public.marketplace_products (is_published desc, created_at desc);
