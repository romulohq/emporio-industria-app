-- Formulações: proporções de uso de marinadas e temperos para cada tipo de carne / item base.
-- Uma formulação é "para 1 kg (ou 1 peça) do item base, usar tanto de cada marinada/ingrediente".
-- A carne não é ingrediente da marinada: ela só se combina com a marinada para gerar o produto.

create table if not exists formulations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 80),
  base_unit text not null default 'kg' check (base_unit in ('kg', 'peça')),
  base_raw_material_id uuid references raw_materials(id) on delete set null,
  notes text check (notes is null or length(notes) <= 500),
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists formulations_name_key on formulations (lower(trim(name)));

create table if not exists formulation_items (
  id uuid primary key default gen_random_uuid(),
  formulation_id uuid not null references formulations(id) on delete cascade,
  position integer not null default 0,
  subproduct_id uuid references subproducts(id) on delete restrict,
  raw_material_id uuid references raw_materials(id) on delete restrict,
  quantity numeric(14,4) not null check (quantity > 0),
  unit text not null check (length(trim(unit)) between 1 and 12),
  check ((subproduct_id is not null)::int + (raw_material_id is not null)::int = 1)
);
create index if not exists formulation_items_formulation_idx on formulation_items (formulation_id, position);

alter table formulations enable row level security;
drop policy if exists formulations_select on formulations;
create policy formulations_select on formulations for select using (auth.uid() is not null);
drop policy if exists formulations_write on formulations;
create policy formulations_write on formulations for all using (can_edit_recipes()) with check (can_edit_recipes());

alter table formulation_items enable row level security;
drop policy if exists formulation_items_select on formulation_items;
create policy formulation_items_select on formulation_items for select using (auth.uid() is not null);
drop policy if exists formulation_items_write on formulation_items;
create policy formulation_items_write on formulation_items for all using (can_edit_recipes()) with check (can_edit_recipes());
