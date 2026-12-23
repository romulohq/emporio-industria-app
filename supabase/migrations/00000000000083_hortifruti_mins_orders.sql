-- Compras › Hortifrut: estoque mínimo de cada item e o recebimento (o que foi pedido e o que chegou, por data).

create table if not exists hortifruti_mins (
  raw_material_id uuid primary key references raw_materials(id) on delete cascade,
  min_quantity numeric(12,3) not null check (min_quantity >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists hortifruti_order_items (
  order_date date not null,
  raw_material_id uuid not null references raw_materials(id) on delete cascade,
  ordered_quantity numeric(12,3) check (ordered_quantity is null or ordered_quantity >= 0),
  received_quantity numeric(12,3) check (received_quantity is null or received_quantity >= 0),
  received_at timestamptz,
  received_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (order_date, raw_material_id)
);

-- quem tem a parte Hortifrut do menu Compras (e os administradores) vê e altera
alter table hortifruti_mins enable row level security;
drop policy if exists hortifruti_mins_all on hortifruti_mins;
create policy hortifruti_mins_all on hortifruti_mins for all
  using (has_menu_access('compras-hortifrut')) with check (has_menu_access('compras-hortifrut'));

alter table hortifruti_order_items enable row level security;
drop policy if exists hortifruti_order_items_all on hortifruti_order_items;
create policy hortifruti_order_items_all on hortifruti_order_items for all
  using (has_menu_access('compras-hortifrut')) with check (has_menu_access('compras-hortifrut'));

-- o recebimento aparece em tempo real para quem está com a tela aberta
alter table hortifruti_order_items replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hortifruti_order_items'
    ) then
      alter publication supabase_realtime add table public.hortifruti_order_items;
    end if;
  end if;
end $$;
