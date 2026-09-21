-- Additive upgrade. Existing camp IDs are the app's shared-link access model.
alter table public.camp_gear add column if not exists is_packed boolean not null default false;

create table if not exists public.camp_entries (
  id uuid primary key default gen_random_uuid(),
  camp_id uuid not null references public.camps(id) on delete cascade,
  kind text not null check (kind in ('memo', 'email', 'feedback')),
  author text not null default '' check (char_length(author) <= 80),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  created_at timestamptz not null default now()
);
create index if not exists camp_entries_camp_created_idx on public.camp_entries(camp_id, created_at);
alter table public.camp_entries enable row level security;
grant select, insert, delete on public.camp_entries to anon, authenticated;
create policy shared_camp_read on public.camp_entries for select to anon, authenticated
  using (camp_id::text = (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-camp-id'));
create policy shared_camp_add on public.camp_entries for insert to anon, authenticated
  with check (camp_id::text = (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-camp-id'));
create policy shared_camp_delete on public.camp_entries for delete to anon, authenticated
  using (camp_id::text = (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-camp-id'));
