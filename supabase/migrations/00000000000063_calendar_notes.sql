-- Calendário do painel: marcações e observações nas datas (férias de colaborador, avisos, eventos).
-- São compartilhadas: quem tem o menu Painel vê, cria e apaga as marcações de todos.
create table if not exists calendar_notes (
  id uuid primary key default gen_random_uuid(),
  start_date date not null,
  end_date date not null,
  text text not null check (length(trim(text)) between 1 and 200),
  color text not null default 'amber' check (color in ('amber', 'rose', 'sky', 'violet', 'slate')),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists calendar_notes_dates_idx on calendar_notes (start_date, end_date);

alter table calendar_notes enable row level security;
drop policy if exists calendar_notes_access on calendar_notes;
create policy calendar_notes_access on calendar_notes for all
  using (has_menu_access('dashboard')) with check (has_menu_access('dashboard'));
