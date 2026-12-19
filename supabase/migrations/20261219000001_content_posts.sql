-- ตารางแผนคอนเทนต์ IG (Content Planner) — เฉพาะพนักงานอ่าน/เขียนได้
create table if not exists public.content_posts (
  id            uuid primary key default gen_random_uuid(),
  post_date     date not null,
  pillar        text not null check (pillar in ('Sell','Style','Trust','Engage','Brand')),
  format        text not null check (format in ('Reel','Carousel','Story','Photo','Try-on','GRWM')),
  product_code  text not null default '',
  idea          text not null check (length(idea) between 1 and 500),
  hook          text not null default '',
  goal          text not null check (goal in ('Reach','Engagement','Save','DM','Booking','Trust','Brand Awareness')),
  post_status   text not null default 'idea' check (post_status in ('idea','shoot','editing','ready','posted')),
  performance_note text not null default '',
  created_by    uuid references auth.users (id),
  created_at    timestamptz not null default now()
);
create index if not exists content_posts_date_idx on public.content_posts (post_date);
alter table public.content_posts enable row level security;
drop policy if exists "staff manage content posts" on public.content_posts;
create policy "staff manage content posts" on public.content_posts
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.content_posts to authenticated;
