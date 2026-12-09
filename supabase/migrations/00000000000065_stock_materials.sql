-- Compras › Matérias-primas: lista de itens contados na fábrica (matérias-primas, câmaras, descartáveis e limpeza)
-- com mínimo e medida, e a contagem de cada dia. Cada item pode ser vinculado a uma matéria-prima já cadastrada
-- (usada nas fichas técnicas); os que não existem no cadastro (limpeza, embalagens...) ficam sem vínculo.

create table if not exists stock_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  group_name text not null check (length(trim(group_name)) between 1 and 60),
  unit text not null default 'kg' check (length(trim(unit)) between 1 and 12),
  min_quantity numeric(12,3) not null default 0 check (min_quantity >= 0),
  position integer not null default 0,
  active boolean not null default true,
  raw_material_id uuid references raw_materials(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists stock_materials_name_key on stock_materials (lower(trim(name)));
create index if not exists stock_materials_raw_material_idx on stock_materials (raw_material_id);

create table if not exists stock_material_counts (
  count_date date not null,
  material_id uuid not null references stock_materials(id) on delete cascade,
  quantity numeric(12,3) not null check (quantity >= 0),
  counted_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (count_date, material_id)
);
create index if not exists stock_material_counts_material_idx on stock_material_counts (material_id, count_date desc);

alter table stock_materials enable row level security;
drop policy if exists stock_materials_select on stock_materials;
create policy stock_materials_select on stock_materials for select using (auth.uid() is not null);
drop policy if exists stock_materials_write on stock_materials;
create policy stock_materials_write on stock_materials for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

alter table stock_material_counts enable row level security;
drop policy if exists stock_material_counts_select on stock_material_counts;
create policy stock_material_counts_select on stock_material_counts for select using (auth.uid() is not null);
drop policy if exists stock_material_counts_write on stock_material_counts;
create policy stock_material_counts_write on stock_material_counts for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));
