-- Marca-texto do Relatório de compras, compartilhado: o que uma pessoa marca aparece para as outras na hora.
-- Uma linha por matéria-prima e por dia (as marcas valem só para o dia).
create table if not exists material_highlights (
  count_date date not null,
  material_id uuid not null references stock_materials(id) on delete cascade,
  color text not null,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (count_date, material_id)
);

alter table material_highlights enable row level security;

-- quem tem o menu Compras vê e marca (administradores sempre)
drop policy if exists material_highlights_compras on material_highlights;
create policy material_highlights_compras on material_highlights for all
  using (has_menu_access('compras'))
  with check (has_menu_access('compras'));

alter table material_highlights replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'material_highlights'
     ) then
    alter publication supabase_realtime add table public.material_highlights;
  end if;
end $$;
