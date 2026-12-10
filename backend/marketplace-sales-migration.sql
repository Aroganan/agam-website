create table if not exists public.marketplace_sales (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.marketplace_products(id) on delete restrict,
  quantity_sold integer not null check (quantity_sold > 0),
  buy_price numeric(12, 2) not null check (buy_price >= 0),
  sold_price numeric(12, 2) not null check (sold_price > 0),
  currency_code text not null default 'LKR' check (currency_code in ('LKR', 'USD')),
  sold_at date not null default current_date,
  notes text not null default '' check (length(notes) <= 500),
  created_at timestamptz not null default now()
);

alter table public.marketplace_sales enable row level security;

drop policy if exists "Admins can view marketplace sales" on public.marketplace_sales;
create policy "Admins can view marketplace sales"
  on public.marketplace_sales for select to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can add marketplace sales" on public.marketplace_sales;
create policy "Admins can add marketplace sales"
  on public.marketplace_sales for insert to authenticated
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can update marketplace sales" on public.marketplace_sales;
create policy "Admins can update marketplace sales"
  on public.marketplace_sales for update to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can delete marketplace sales" on public.marketplace_sales;
create policy "Admins can delete marketplace sales"
  on public.marketplace_sales for delete to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

create index if not exists marketplace_sales_sold_at on public.marketplace_sales (sold_at desc);
create index if not exists marketplace_sales_product_id on public.marketplace_sales (product_id);
