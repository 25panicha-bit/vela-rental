create table if not exists public.store_expenses (
 id uuid primary key,
 expense_date date not null,
 category text not null check (category in ('laundry','repair','shipping','advertising','other','purchase')),
 amount numeric(12,2) not null check (amount > 0),
 note text not null check (length(note) between 1 and 500),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
alter table public.store_expenses enable row level security;
revoke all on public.store_expenses from anon, authenticated;
grant select, insert on public.store_expenses to authenticated;
drop policy if exists "admin reads expenses" on public.store_expenses;
drop policy if exists "admin records expenses" on public.store_expenses;
create policy "admin reads expenses" on public.store_expenses for select to authenticated using (public.is_admin());
create policy "admin records expenses" on public.store_expenses for insert to authenticated with check (public.is_admin() and created_by = auth.uid());
create index if not exists store_expenses_date_idx on public.store_expenses(expense_date);
