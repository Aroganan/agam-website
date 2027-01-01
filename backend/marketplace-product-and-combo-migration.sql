-- Run after marketplace-sales-migration.sql, inventory-migration.sql, and
-- product-archive-migration.sql.
alter table public.marketplace_products
  alter column inventory_location set default 'Jaffna';
update public.marketplace_products
set inventory_location = 'Jaffna'
where inventory_location is null
   or btrim(inventory_location) = ''
   or upper(btrim(inventory_location)) = 'UNASSIGNED';

create table if not exists public.marketplace_product_costs (
  product_id uuid primary key references public.marketplace_products(id) on delete cascade,
  purchase_price numeric(12, 2) check (purchase_price >= 0),
  updated_at timestamptz not null default now()
);

alter table public.marketplace_product_costs enable row level security;
drop policy if exists "Admins can view marketplace product costs" on public.marketplace_product_costs;
create policy "Admins can view marketplace product costs"
  on public.marketplace_product_costs for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));
drop policy if exists "Admins can add marketplace product costs" on public.marketplace_product_costs;
create policy "Admins can add marketplace product costs"
  on public.marketplace_product_costs for insert to authenticated
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));
drop policy if exists "Admins can update marketplace product costs" on public.marketplace_product_costs;
create policy "Admins can update marketplace product costs"
  on public.marketplace_product_costs for update to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));
drop policy if exists "Admins can delete marketplace product costs" on public.marketplace_product_costs;
create policy "Admins can delete marketplace product costs"
  on public.marketplace_product_costs for delete to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));

create table if not exists public.marketplace_combo_offers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  description text not null default '' check (length(description) <= 1200),
  price_amount numeric(12, 2) not null check (price_amount > 0),
  currency_code text not null default 'LKR' check (currency_code in ('LKR', 'USD')),
  is_available boolean not null default true,
  is_published boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at is null or ends_at is null or starts_at < ends_at)
);

create table if not exists public.marketplace_combo_offer_items (
  offer_id uuid not null references public.marketplace_combo_offers(id) on delete cascade,
  product_id uuid not null references public.marketplace_products(id) on delete cascade,
  quantity integer not null check (quantity between 1 and 1000),
  primary key (offer_id, product_id)
);

alter table public.marketplace_sales
  add column if not exists product_name_snapshot text not null default '',
  add column if not exists combo_offer_id uuid references public.marketplace_combo_offers(id) on delete set null,
  add column if not exists combo_name_snapshot text not null default '';

update public.marketplace_sales as sale
set product_name_snapshot = product.name
from public.marketplace_products as product
where sale.product_id = product.id
  and sale.product_name_snapshot = '';

alter table public.marketplace_sales
  alter column product_id drop not null;

alter table public.marketplace_sales
  drop constraint if exists marketplace_sales_product_id_fkey;
alter table public.marketplace_sales
  add constraint marketplace_sales_product_id_fkey
  foreign key (product_id) references public.marketplace_products(id) on delete set null;

create table if not exists public.marketplace_combo_sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.marketplace_sales(id) on delete cascade,
  product_id uuid references public.marketplace_products(id) on delete set null,
  product_name text not null,
  quantity integer not null check (quantity > 0),
  buy_price numeric(12, 2) not null check (buy_price >= 0),
  currency_code text not null check (currency_code in ('LKR', 'USD'))
);

create index if not exists marketplace_combo_offer_items_product_id
  on public.marketplace_combo_offer_items (product_id);
create index if not exists marketplace_combo_sale_items_sale_id
  on public.marketplace_combo_sale_items (sale_id);
create index if not exists marketplace_sales_combo_offer_id
  on public.marketplace_sales (combo_offer_id);

alter table public.marketplace_combo_offers enable row level security;
drop policy if exists "Anyone can view current marketplace combo offers" on public.marketplace_combo_offers;
create policy "Anyone can view current marketplace combo offers"
  on public.marketplace_combo_offers for select to anon, authenticated
  using (
    is_published and is_available
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
  );
drop policy if exists "Admins can view all marketplace combo offers" on public.marketplace_combo_offers;
create policy "Admins can view all marketplace combo offers"
  on public.marketplace_combo_offers for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));
drop policy if exists "Admins can delete marketplace combo offers" on public.marketplace_combo_offers;
create policy "Admins can delete marketplace combo offers"
  on public.marketplace_combo_offers for delete to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));

alter table public.marketplace_combo_offer_items enable row level security;
drop policy if exists "Anyone can view current marketplace combo offer items" on public.marketplace_combo_offer_items;
create policy "Anyone can view current marketplace combo offer items"
  on public.marketplace_combo_offer_items for select to anon, authenticated
  using (exists (
    select 1
    from public.marketplace_combo_offers as offer
    where offer.id = offer_id
      and offer.is_published and offer.is_available
      and (offer.starts_at is null or offer.starts_at <= now())
      and (offer.ends_at is null or offer.ends_at >= now())
  ));
drop policy if exists "Admins can view all marketplace combo offer items" on public.marketplace_combo_offer_items;
create policy "Admins can view all marketplace combo offer items"
  on public.marketplace_combo_offer_items for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));

alter table public.marketplace_combo_sale_items enable row level security;
drop policy if exists "Admins can view combo sale item snapshots" on public.marketplace_combo_sale_items;
create policy "Admins can view combo sale item snapshots"
  on public.marketplace_combo_sale_items for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));

create or replace function public.enforce_marketplace_category_limit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  category_total integer;
begin
  if btrim(coalesce(new.category, '')) = '' then
    raise exception 'Choose a product category.';
  end if;

  if tg_op = 'UPDATE' and lower(btrim(new.category)) = lower(btrim(old.category)) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('marketplace_product_category_limit'));
  if tg_op = 'UPDATE' then
    select count(distinct lower(btrim(category)))
    into category_total
    from public.marketplace_products
    where btrim(coalesce(category, '')) <> '' and id <> old.id;
    if exists (
      select 1 from public.marketplace_products
      where lower(btrim(category)) = lower(btrim(new.category)) and id <> old.id
    ) then
      return new;
    end if;
  else
    select count(distinct lower(btrim(category)))
    into category_total
    from public.marketplace_products
    where btrim(coalesce(category, '')) <> '';
    if exists (
      select 1 from public.marketplace_products
      where lower(btrim(category)) = lower(btrim(new.category))
    ) then
      return new;
    end if;
  end if;

  if category_total >= 5 then
    raise exception 'The store already has five categories. Reuse an existing category before adding another.';
  end if;

  return new;
end;
$$;

drop trigger if exists marketplace_products_category_limit on public.marketplace_products;
create trigger marketplace_products_category_limit
  before insert or update on public.marketplace_products
  for each row execute function public.enforce_marketplace_category_limit();

create or replace function public.hide_combo_offers_before_product_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.marketplace_combo_offers
  set is_published = false, is_available = false, updated_at = now()
  where id in (
    select offer_id from public.marketplace_combo_offer_items where product_id = old.id
  );
  return old;
end;
$$;

drop trigger if exists marketplace_products_hide_combo_offers on public.marketplace_products;
create trigger marketplace_products_hide_combo_offers
  before delete on public.marketplace_products
  for each row execute function public.hide_combo_offers_before_product_delete();

create or replace function public.save_marketplace_combo_offer(
  p_offer_id uuid,
  p_name text,
  p_description text,
  p_price_amount numeric,
  p_currency_code text,
  p_is_available boolean,
  p_is_published boolean,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  saved_offer_id uuid;
  item jsonb;
  item_count integer;
  distinct_item_count integer;
  item_product_id uuid;
  item_quantity integer;
  item_currency text;
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Administrator access is required.';
  end if;
  if length(btrim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Combo name must be between 1 and 120 characters.';
  end if;
  if length(coalesce(p_description, '')) > 1200 then
    raise exception 'Combo description must be no longer than 1200 characters.';
  end if;
  if p_price_amount is null or p_price_amount <= 0 or p_currency_code is null or p_currency_code not in ('LKR', 'USD') then
    raise exception 'Enter a positive combo price and a supported currency.';
  end if;
  if p_starts_at is not null and p_ends_at is not null and p_starts_at >= p_ends_at then
    raise exception 'The offer end date must be after its start date.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'A combo offer must contain a product list.';
  end if;
  if jsonb_array_length(p_items) < 2 or jsonb_array_length(p_items) > 10 then
    raise exception 'A combo offer must contain 2 to 10 different products.';
  end if;

  select count(*), count(distinct value->>'product_id')
  into item_count, distinct_item_count
  from jsonb_array_elements(p_items);
  if item_count <> distinct_item_count then
    raise exception 'A product can only appear once in a combo offer.';
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    if coalesce(item->>'quantity', '') !~ '^[1-9][0-9]*$' then
      raise exception 'Each combo quantity must be a positive whole number.';
    end if;
    item_product_id := (item->>'product_id')::uuid;
    item_quantity := (item->>'quantity')::integer;
    select currency_code into item_currency
    from public.marketplace_products
    where id = item_product_id and archived_at is null and is_available and is_published;
    if not found then
      raise exception 'Every combo product must be active, published and available.';
    end if;
    if item_currency <> p_currency_code then
      raise exception 'All products in a combo must use the offer currency.';
    end if;
    if item_quantity > 1000 then
      raise exception 'Combo item quantities cannot exceed 1000.';
    end if;
  end loop;

  if p_offer_id is null then
    insert into public.marketplace_combo_offers
      (name, description, price_amount, currency_code, is_available, is_published, starts_at, ends_at)
    values
      (btrim(p_name), coalesce(p_description, ''), p_price_amount, p_currency_code, p_is_available, p_is_published, p_starts_at, p_ends_at)
    returning id into saved_offer_id;
  else
    update public.marketplace_combo_offers
    set name = btrim(p_name), description = coalesce(p_description, ''),
        price_amount = p_price_amount, currency_code = p_currency_code,
        is_available = p_is_available, is_published = p_is_published,
        starts_at = p_starts_at, ends_at = p_ends_at, updated_at = now()
    where id = p_offer_id
    returning id into saved_offer_id;
    if saved_offer_id is null then
      raise exception 'Combo offer was not found.';
    end if;
    delete from public.marketplace_combo_offer_items where offer_id = saved_offer_id;
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    insert into public.marketplace_combo_offer_items (offer_id, product_id, quantity)
    values (saved_offer_id, (item->>'product_id')::uuid, (item->>'quantity')::integer);
  end loop;
  return saved_offer_id;
end;
$$;

create or replace function public.record_marketplace_combo_sale(
  p_sale_id uuid,
  p_combo_offer_id uuid,
  p_quantity_sold integer,
  p_sold_price numeric,
  p_sold_at date,
  p_customer text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  saved_sale_id uuid;
  offer public.marketplace_combo_offers%rowtype;
  item record;
  old_item record;
  total_buy_price numeric(12, 2) := 0;
  expected_components integer;
  active_components integer;
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Administrator access is required.';
  end if;
  if p_quantity_sold is null or p_quantity_sold < 1 then
    raise exception 'Combo quantity must be a positive whole number.';
  end if;
  if p_sold_price is null or p_sold_price <= 0 or p_sold_at is null then
    raise exception 'Enter a valid selling price and sale date.';
  end if;

  if p_sale_id is not null then
    select * into old_item from public.marketplace_sales
    where id = p_sale_id and combo_offer_id is not null for update;
    if not found then
      raise exception 'Only a saved combo sale can be updated as a combo.';
    end if;
    for old_item in
      select product_id, quantity
      from public.marketplace_combo_sale_items
      where sale_id = p_sale_id and product_id is not null
      order by product_id
    loop
      update public.marketplace_products
      set stock_quantity = stock_quantity + old_item.quantity,
          is_available = true, updated_at = now()
      where id = old_item.product_id;
    end loop;
    delete from public.marketplace_combo_sale_items where sale_id = p_sale_id;
  end if;

  select * into offer from public.marketplace_combo_offers
  where id = p_combo_offer_id and is_available
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
  for update;
  if not found then
    raise exception 'Combo offer is not currently available.';
  end if;

  select count(*), count(product.id)
  into expected_components, active_components
  from public.marketplace_combo_offer_items as offer_item
  left join public.marketplace_products as product
    on product.id = offer_item.product_id and product.archived_at is null
  where offer_item.offer_id = p_combo_offer_id;
  if expected_components < 2 or active_components <> expected_components then
    raise exception 'This combo has a deleted or archived component and cannot be sold.';
  end if;

  for item in
    select offer_item.product_id, offer_item.quantity as units_per_combo,
           product.name, product.stock_quantity, product.currency_code, product.is_available,
           product_cost.purchase_price
    from public.marketplace_combo_offer_items as offer_item
    join public.marketplace_products as product on product.id = offer_item.product_id
    left join public.marketplace_product_costs as product_cost on product_cost.product_id = product.id
    where offer_item.offer_id = p_combo_offer_id and product.archived_at is null
    order by product.id
    for update of product
  loop
    if item.currency_code <> offer.currency_code then
      raise exception 'Combo product currency no longer matches the offer.';
    end if;
    if not item.is_available then
      raise exception 'Combo component is marked unavailable: %.', item.name;
    end if;
    if item.purchase_price is null then
      raise exception 'Enter purchase costs for every product in this combo before recording its sale.';
    end if;
    if item.stock_quantity < item.units_per_combo * p_quantity_sold then
      raise exception 'Insufficient stock for combo component: %.', item.name;
    end if;
    total_buy_price := total_buy_price + item.purchase_price * item.units_per_combo;
  end loop;

  if p_sale_id is null then
    insert into public.marketplace_sales
      (product_id, product_name_snapshot, combo_offer_id, combo_name_snapshot,
       quantity_sold, buy_price, sold_price, currency_code, sold_at, notes)
    values
      (null, offer.name, offer.id, offer.name, p_quantity_sold, total_buy_price,
       p_sold_price, offer.currency_code, p_sold_at,
       jsonb_build_object('customer', left(coalesce(p_customer, ''), 120),
                          'note', left(coalesce(p_note, ''), 200),
                          'combo_offer_id', offer.id)::text)
    returning id into saved_sale_id;
  else
    saved_sale_id := p_sale_id;
    update public.marketplace_sales
    set product_id = null, product_name_snapshot = offer.name,
        combo_offer_id = offer.id, combo_name_snapshot = offer.name,
        quantity_sold = p_quantity_sold, buy_price = total_buy_price,
        sold_price = p_sold_price, currency_code = offer.currency_code,
        sold_at = p_sold_at,
        notes = jsonb_build_object('customer', left(coalesce(p_customer, ''), 120),
                                   'note', left(coalesce(p_note, ''), 200),
                                   'combo_offer_id', offer.id)::text
    where id = saved_sale_id;
  end if;

  for item in
    select offer_item.product_id, offer_item.quantity as units_per_combo,
           product.name, product_cost.purchase_price
    from public.marketplace_combo_offer_items as offer_item
    join public.marketplace_products as product on product.id = offer_item.product_id
    join public.marketplace_product_costs as product_cost on product_cost.product_id = product.id
    where offer_item.offer_id = p_combo_offer_id
    order by product.id
  loop
    update public.marketplace_products
    set stock_quantity = stock_quantity - item.units_per_combo * p_quantity_sold,
        is_available = stock_quantity - item.units_per_combo * p_quantity_sold > 0,
        updated_at = now()
    where id = item.product_id;
    insert into public.marketplace_combo_sale_items
      (sale_id, product_id, product_name, quantity, buy_price, currency_code)
    values
      (saved_sale_id, item.product_id, item.name,
       item.units_per_combo * p_quantity_sold, item.purchase_price, offer.currency_code);
  end loop;
  return saved_sale_id;
end;
$$;

create or replace function public.delete_marketplace_combo_sale(p_sale_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  item record;
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Administrator access is required.';
  end if;
  perform 1 from public.marketplace_sales
  where id = p_sale_id and (combo_offer_id is not null or combo_name_snapshot <> '') for update;
  if not found then
    raise exception 'Combo sale was not found.';
  end if;
  for item in
    select product_id, quantity
    from public.marketplace_combo_sale_items
    where sale_id = p_sale_id and product_id is not null
    order by product_id
  loop
    update public.marketplace_products
    set stock_quantity = stock_quantity + item.quantity,
        is_available = true, updated_at = now()
    where id = item.product_id;
  end loop;
  delete from public.marketplace_sales where id = p_sale_id;
end;
$$;

revoke all on function public.save_marketplace_combo_offer(uuid, text, text, numeric, text, boolean, boolean, timestamptz, timestamptz, jsonb) from public;
revoke all on function public.record_marketplace_combo_sale(uuid, uuid, integer, numeric, date, text, text) from public;
revoke all on function public.delete_marketplace_combo_sale(uuid) from public;
grant execute on function public.save_marketplace_combo_offer(uuid, text, text, numeric, text, boolean, boolean, timestamptz, timestamptz, jsonb) to authenticated;
grant execute on function public.record_marketplace_combo_sale(uuid, uuid, integer, numeric, date, text, text) to authenticated;
grant execute on function public.delete_marketplace_combo_sale(uuid) to authenticated;
