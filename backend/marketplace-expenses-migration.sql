-- Run after marketplace-sales-migration.sql in the Supabase SQL editor.
create table if not exists public.marketplace_expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (length(category) between 1 and 80),
  description text not null default '' check (length(description) <= 240),
  amount numeric(12, 2) not null check (amount > 0),
  currency_code text not null default 'LKR' check (currency_code in ('LKR', 'USD')),
  expense_date date not null default current_date,
  sale_id uuid references public.marketplace_sales(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.marketplace_expenses enable row level security;

drop policy if exists "Admins can view marketplace expenses" on public.marketplace_expenses;
create policy "Admins can view marketplace expenses"
  on public.marketplace_expenses for select to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can add marketplace expenses" on public.marketplace_expenses;
create policy "Admins can add marketplace expenses"
  on public.marketplace_expenses for insert to authenticated
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can update marketplace expenses" on public.marketplace_expenses;
create policy "Admins can update marketplace expenses"
  on public.marketplace_expenses for update to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can delete marketplace expenses" on public.marketplace_expenses;
create policy "Admins can delete marketplace expenses"
  on public.marketplace_expenses for delete to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

create index if not exists marketplace_expenses_expense_date
  on public.marketplace_expenses (expense_date desc);
create index if not exists marketplace_expenses_sale_id
  on public.marketplace_expenses (sale_id);
