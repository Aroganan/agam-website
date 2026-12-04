create extension if not exists pgcrypto;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;

drop policy if exists "Admins can read their own allowlist row" on public.admin_users;
create policy "Admins can read their own allowlist row"
  on public.admin_users for select to authenticated
  using (user_id = auth.uid());

create table if not exists public.site_content (
  content_key text primary key check (length(content_key) between 1 and 120),
  content_value text not null,
  is_published boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.site_content enable row level security;

drop policy if exists "Anyone can read published site content" on public.site_content;
create policy "Anyone can read published site content"
  on public.site_content for select to anon, authenticated
  using (is_published);

drop policy if exists "Admins can read all site content" on public.site_content;
create policy "Admins can read all site content"
  on public.site_content for select to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can create site content" on public.site_content;
create policy "Admins can create site content"
  on public.site_content for insert to authenticated
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can update site content" on public.site_content;
create policy "Admins can update site content"
  on public.site_content for update to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  service_type text not null check (service_type in ('3d-printing', 'pcb')),
  customer_name text not null check (length(customer_name) between 1 and 120),
  email text not null check (length(email) between 3 and 254),
  whatsapp text not null check (length(whatsapp) between 6 and 32),
  project_details text not null check (length(project_details) between 10 and 5000),
  dimensions text check (dimensions is null or length(dimensions) <= 500),
  quantity integer check (quantity is null or quantity between 1 and 10000),
  deadline date,
  status text not null default 'new' check (status in ('new', 'reviewing', 'quoted', 'completed', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.enquiries enable row level security;

drop policy if exists "Visitors can submit enquiries" on public.enquiries;
create policy "Visitors can submit enquiries"
  on public.enquiries for insert to anon, authenticated
  with check (status = 'new' and service_type = '3d-printing');

drop policy if exists "Admins can view enquiries" on public.enquiries;
create policy "Admins can view enquiries"
  on public.enquiries for select to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

drop policy if exists "Admins can update enquiries" on public.enquiries;
create policy "Admins can update enquiries"
  on public.enquiries for update to authenticated
  using (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.admin_users where user_id = auth.uid()
  ));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can view site media" on storage.objects;
create policy "Anyone can view site media"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'site-media');

drop policy if exists "Admins can upload site media" on storage.objects;
create policy "Admins can upload site media"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'site-media'
    and exists (select 1 from public.admin_users where user_id = auth.uid())
  );

drop policy if exists "Admins can update site media" on storage.objects;
create policy "Admins can update site media"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'site-media'
    and exists (select 1 from public.admin_users where user_id = auth.uid())
  );

drop policy if exists "Admins can delete site media" on storage.objects;
create policy "Admins can delete site media"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'site-media'
    and exists (select 1 from public.admin_users where user_id = auth.uid())
  );

insert into public.site_content (content_key, content_value, is_published)
values
  ('home.hero.heading-accent', 'real thing.', true),
  ('home.hero.intro', 'Custom 3D printing for prototypes, useful parts and the ideas you can’t stop thinking about. Thoughtfully prepared, carefully printed, ready for what’s next.', true),
  ('home.showcase.heading', 'Good ideas take shape.', true),
  ('home.showcase.prototype.title', 'Test the idea, not just the drawing.', true),
  ('home.showcase.parts.title', 'Made to fit your project.', true),
  ('home.showcase.ideas.title', 'Bring a one-off idea to life.', true),
  ('home.approach.heading', 'Care at every layer.', true),
  ('home.approach.description', 'We bring a practical mindset to every print: understand the goal, choose a sensible approach, and keep you in the loop. Add your verified company experience and completed project highlights here when you’re ready.', true),
  ('home.pcb.heading', 'From circuit idea to finished board.', true),
  ('home.pcb.description', 'Explore PCB design and fabrication support for prototypes, custom electronics and practical project builds.', true),
  ('printing.hero.heading-accent', 'good plan.', true),
  ('printing.hero.description', 'Explore the service, estimate print time and cost in your browser, and see how to move from your idea to an order.', true),
  ('printing.service.prototype.title', 'Prototypes', true),
  ('printing.service.prototype.description', 'Make a real-world version of a design so you can check its fit, form and feel.', true),
  ('printing.service.parts.title', 'Custom parts', true),
  ('printing.service.parts.description', 'Print project-specific pieces, replacement parts and practical components.', true),
  ('printing.service.ideas.title', 'One-off ideas', true),
  ('printing.service.ideas.description', 'Explore a personal or creative idea with a made-to-order print.', true),
  ('about.hero.heading-accent', 'Real collaboration.', true),
  ('about.hero.description', 'AGAM 3D Printing is built around a simple idea: useful things begin with listening. We take time to understand the project, share practical guidance and make each print with care.', true),
  ('about.value.listen.title', 'Listen first', true),
  ('about.value.listen.description', 'Every project has a purpose. We start by understanding yours before suggesting how to make it.', true),
  ('about.value.practical.title', 'Be practical', true),
  ('about.value.practical.description', 'Material, geometry and print settings all matter. We aim for a sensible solution, not unnecessary complexity.', true),
  ('about.value.clear.title', 'Keep it clear', true),
  ('about.value.clear.description', 'We explain the next steps and check important details with you before a print goes ahead.', true),
  ('about.team.heading', 'A small team, with room for your idea.', true),
  ('about.team.description', 'Add your team members’ names, roles, real experience and a short personal note here. We’ve left this section intentionally flexible so the final story reflects your actual people and background.', true),
  ('order.hero.heading-accent', 'get your project made.', true),
  ('order.hero.description', 'Start with a model or just a description. We’ll review the details with you, confirm the plan and only move to printing after you approve it.', true),
  ('order.step.describe.title', 'Tell us what you need', true),
  ('order.step.describe.description', 'Describe the part, prototype or personal project, what it needs to do, and how you plan to use it.', true),
  ('order.step.model.title', 'Share your model', true),
  ('order.step.model.description', 'Send an STL or OBJ if available. If you don’t have a 3D file yet, share a sketch, reference photo or measurements.', true),
  ('order.step.confirm.title', 'Confirm the details', true),
  ('order.step.confirm.description', 'We’ll discuss size, material, colour, quantity, finish, timing and the quote. Ask questions before approving.', true),
  ('order.step.approve.title', 'Approve and print', true),
  ('order.step.approve.description', 'Printing starts after you approve the agreed plan. We’ll confirm the handover or delivery arrangement with you.', true),
  ('contact.hero.heading-accent', 'what you’re making.', true),
  ('contact.hero.description', 'Have a model ready, or still figuring out the details? Tell us a little about the project and we’ll take it from there.', true),
  ('contact.phone.text', '+94 71 688 9450', true),
  ('contact.phone.href', 'tel:+94716889450', true),
  ('contact.email.text', 'agam3dsol@gmail.com', true),
  ('contact.email.href', 'mailto:agam3dsol@gmail.com', true),
  ('contact.whatsapp.text', '+94 71 688 9450', true),
  ('contact.whatsapp.href', 'https://wa.me/94716889450', true),
  ('contact.footer.phone', 'Phone: +94 71 688 9450', true),
  ('contact.footer.whatsapp', 'WhatsApp: +94 71 688 9450', true),
  ('contact.footer.email', 'Email: agam3dsol@gmail.com', true),
  ('contact.service-area', 'Island-wide delivery', true),
  ('contact.location', 'Moratuwa, Colombo', true),
  ('contact.footer.location', 'Printing location: Moratuwa, Colombo', true),
  ('contact.note', 'For a quote, email your file or message us on WhatsApp with your required size, quantity, material and deadline.', true),
  ('pcb.hero.heading-accent', 'fabrication support.', true),
  ('pcb.hero.description', 'Bring us your circuit concept, schematic or existing design. We’ll review what you need and discuss a practical next step for your prototype or custom board.', true),
  ('pcb.service.design.title', 'PCB design', true),
  ('pcb.service.design.description', 'Turn a circuit requirement, schematic or early concept into a board design brief for review.', true),
  ('pcb.service.fabrication.title', 'Board fabrication', true),
  ('pcb.service.fabrication.description', 'Discuss fabrication requirements for a new design or an existing board layout.', true),
  ('pcb.service.prototype.title', 'Prototype support', true),
  ('pcb.service.prototype.description', 'Plan a small prototype run and share the key constraints before a quote is prepared.', true),
  ('pcb.team.eyebrow', 'PCB design & fabrication', true),
  ('pcb.team.heading', 'A dedicated path for your electronics project.', true),
  ('pcb.team.description', 'This is the PCB-focused part of our team and service. Add the responsible team member’s verified name, experience and project examples here when ready.', true)
on conflict (content_key) do nothing;
