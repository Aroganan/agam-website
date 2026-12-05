alter table public.marketplace_products
  add column if not exists brand text not null default '',
  add column if not exists category text not null default '',
  add column if not exists short_description text not null default '',
  add column if not exists keywords text[] not null default '{}',
  add column if not exists price_amount numeric(12, 2),
  add column if not exists currency_code text not null default 'LKR',
  add column if not exists discount_type text not null default 'percentage',
  add column if not exists discount_value numeric(12, 2) not null default 0,
  add column if not exists discount_start_at timestamptz,
  add column if not exists discount_end_at timestamptz,
  add column if not exists rating numeric(2, 1),
  add column if not exists rating_count integer not null default 0,
  add column if not exists image_paths text[] not null default '{}';

update public.marketplace_products
set image_paths = array[image_path]
where cardinality(image_paths) = 0;

update public.marketplace_products
set price_amount = price_lkr,
    short_description = coalesce(nullif(left(description, 240), ''), name)
where price_amount is null or short_description = '';

alter table public.marketplace_products
  alter column price_amount set not null,
  alter column description set default '',
  alter column price_lkr drop not null;

alter table public.marketplace_products
  drop constraint if exists marketplace_products_description_check,
  drop constraint if exists marketplace_products_brand_check,
  drop constraint if exists marketplace_products_category_check,
  drop constraint if exists marketplace_products_price_amount_check,
  drop constraint if exists marketplace_products_short_description_check,
  drop constraint if exists marketplace_products_currency_code_check,
  drop constraint if exists marketplace_products_discount_type_check,
  drop constraint if exists marketplace_products_discount_value_check,
  drop constraint if exists marketplace_products_rating_check,
  drop constraint if exists marketplace_products_rating_count_check,
  drop constraint if exists marketplace_products_discount_period_check,
  drop constraint if exists marketplace_products_image_paths_check;

alter table public.marketplace_products
  add constraint marketplace_products_description_check check (length(description) <= 5000),
  add constraint marketplace_products_brand_check check (length(brand) <= 120),
  add constraint marketplace_products_category_check check (length(category) <= 80),
  add constraint marketplace_products_price_amount_check check (price_amount > 0),
  add constraint marketplace_products_short_description_check check (length(short_description) between 1 and 240),
  add constraint marketplace_products_currency_code_check check (currency_code in ('LKR', 'USD')),
  add constraint marketplace_products_discount_type_check check (discount_type in ('percentage', 'fixed')),
  add constraint marketplace_products_discount_value_check check (discount_value >= 0),
  add constraint marketplace_products_rating_check check (rating between 0 and 5),
  add constraint marketplace_products_rating_count_check check (rating_count >= 0),
  add constraint marketplace_products_discount_period_check check (
    discount_start_at is null or discount_end_at is null or discount_start_at < discount_end_at
  ),
  add constraint marketplace_products_image_paths_check check (
    cardinality(image_paths) between 1 and 5
  );
