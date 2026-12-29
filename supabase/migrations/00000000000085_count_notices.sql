-- Avisos de contagem lançada: aparecem na tela de todos os usuários até cada um fechar o seu.
create table if not exists count_notices (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('hortifrut', 'materias', 'congelados')),
  count_date date not null,
  author_id uuid references profiles(id) on delete set null,
  author_name text not null,
  items integer not null check (items > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists count_notices_recent_idx on count_notices (updated_at desc);

create table if not exists count_notice_dismissals (
  notice_id uuid not null references count_notices(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);

alter table count_notices enable row level security;
alter table count_notice_dismissals enable row level security;

-- todo usuário logado vê os avisos; quem grava é só o servidor (sem política de escrita)
drop policy if exists count_notices_select on count_notices;
create policy count_notices_select on count_notices for select using (auth.uid() is not null);

-- cada um fecha (e enxerga) apenas os próprios
drop policy if exists count_notice_dismissals_own on count_notice_dismissals;
create policy count_notice_dismissals_own on count_notice_dismissals for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'count_notices'
     ) then
    alter publication supabase_realtime add table public.count_notices;
  end if;
end $$;
