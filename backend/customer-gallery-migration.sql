create table if not exists public.customer_gallery (
  id uuid primary key default gen_random_uuid(),
  storage_path text not null unique,
  caption text not null default '' check (length(caption) <= 220),
  alt_text text not null check (length(alt_text) between 1 and 220),
  is_pinned boolean not null default false,
  pinned_at timestamptz,
  is_published boolean not null default true,
  permission_confirmed boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.customer_gallery enable row level security;

drop policy if exists "Anyone can view published customer gallery" on public.customer_gallery;
create policy "Anyone can view published customer gallery"
  on public.customer_gallery for select to anon, authenticated
  using (is_published and permission_confirmed);

drop policy if exists "Admins can view all customer gallery items" on public.customer_gallery;
create policy "Admins can view all customer gallery items"
  on public.customer_gallery for select to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can add customer gallery items" on public.customer_gallery;
create policy "Admins can add customer gallery items"
  on public.customer_gallery for insert to authenticated
  with check (
    permission_confirmed
    and exists (select 1 from public.admin_users where user_id = auth.uid())
  );

drop policy if exists "Admins can update customer gallery items" on public.customer_gallery;
create policy "Admins can update customer gallery items"
  on public.customer_gallery for update to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can delete customer gallery items" on public.customer_gallery;
create policy "Admins can delete customer gallery items"
  on public.customer_gallery for delete to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

create index if not exists customer_gallery_public_order
  on public.customer_gallery (is_published desc, is_pinned desc, created_at desc);

alter table public.customer_gallery
  add column if not exists pinned_at timestamptz;

update public.customer_gallery
set pinned_at = created_at
where is_pinned and pinned_at is null;

with excess_pins as (
  select id
  from public.customer_gallery
  where is_pinned
  order by pinned_at desc nulls last, created_at desc, id desc
  offset 9
)
update public.customer_gallery
set is_pinned = false, pinned_at = null
where id in (select id from excess_pins);

create index if not exists customer_gallery_pin_order
  on public.customer_gallery (is_pinned, pinned_at desc, created_at desc);

create or replace function public.enforce_customer_gallery_pin_limit()
returns trigger
language plpgsql
as $$
declare
  should_enforce_limit boolean := false;
begin
  if tg_op = 'INSERT' then
    if new.is_pinned then
      perform pg_advisory_xact_lock(734923, 9);
      new.pinned_at := clock_timestamp();
      should_enforce_limit := true;
    else
      new.pinned_at := null;
    end if;
  elsif new.is_pinned and not old.is_pinned then
    perform pg_advisory_xact_lock(734923, 9);
    new.pinned_at := clock_timestamp();
    should_enforce_limit := true;
  elsif not new.is_pinned then
    new.pinned_at := null;
  end if;

  if should_enforce_limit then
    update public.customer_gallery
    set is_pinned = false, pinned_at = null
    where id in (
      select id
      from public.customer_gallery
      where is_pinned and id <> new.id
      order by pinned_at desc nulls last, created_at desc, id desc
      offset 8
    );
  end if;

  return new;
end;
$$;

drop trigger if exists customer_gallery_pin_limit on public.customer_gallery;
create trigger customer_gallery_pin_limit
  before insert or update of is_pinned on public.customer_gallery
  for each row
  execute function public.enforce_customer_gallery_pin_limit();

insert into public.site_content (content_key, content_value, is_published)
values
  ('home.gallery.heading', 'Happy customers, real projects.', true),
  ('home.gallery.description', 'A few recent projects shared by AGAM 3D Solutions customers.', true)
on conflict (content_key) do nothing;
