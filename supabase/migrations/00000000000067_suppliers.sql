-- Compras › Matérias-primas › Fornecedores: cadastro dos fornecedores (contato e telefone) e dos itens da lista de
-- matérias-primas que cada um fornece. Um item pode ter mais de um fornecedor, e um fornecedor, vários itens.

create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  contact text,
  phone text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists suppliers_name_key on suppliers (lower(trim(name)));

create table if not exists stock_material_suppliers (
  material_id uuid not null references stock_materials(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete cascade,
  primary key (material_id, supplier_id)
);
create index if not exists stock_material_suppliers_supplier_idx on stock_material_suppliers (supplier_id);

alter table suppliers enable row level security;
drop policy if exists suppliers_select on suppliers;
create policy suppliers_select on suppliers for select using (auth.uid() is not null);
drop policy if exists suppliers_write on suppliers;
create policy suppliers_write on suppliers for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

alter table stock_material_suppliers enable row level security;
drop policy if exists stock_material_suppliers_select on stock_material_suppliers;
create policy stock_material_suppliers_select on stock_material_suppliers for select using (auth.uid() is not null);
drop policy if exists stock_material_suppliers_write on stock_material_suppliers;
create policy stock_material_suppliers_write on stock_material_suppliers for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));
