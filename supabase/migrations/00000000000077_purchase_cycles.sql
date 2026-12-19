-- Compras › Relatório de compras: ciclo de compras (ex.: toda segunda-feira).
--
-- purchase_cycles: cada "Iniciar compras" abre um ciclo novo. O ciclo "legacy" é o que já estava em andamento
--   quando o recurso entrou: ele não gera incidências (elas só valem a partir do primeiro ciclo iniciado pelo botão).
-- purchase_cycle_stock: o estoque congelado no início do ciclo (a última contagem de cada item), só muda em "Atualizar estoque".
-- purchase_incidents: o que deu errado no ciclo anterior (não entregue, faltou, chegou a menos) com a devolutiva
--   escolhida por quem comprou, para ficar registrado. Cada item de compra tem no máximo uma devolutiva.
-- O dia da compra fica em app_settings (chave purchase_day, ex.: "monday").

create table if not exists purchase_cycles (
  id uuid primary key default gen_random_uuid(),
  cycle_date date not null,
  started_at timestamptz not null default now(),
  started_by uuid references profiles(id) on delete set null,
  stock_refreshed_at timestamptz not null default now(),
  legacy boolean not null default false
);
-- dois cliques ao mesmo tempo não abrem dois ciclos no mesmo dia
create unique index if not exists purchase_cycles_date_key on purchase_cycles (cycle_date);

create table if not exists purchase_cycle_stock (
  cycle_id uuid not null references purchase_cycles(id) on delete cascade,
  material_id uuid not null references stock_materials(id) on delete cascade,
  quantity numeric not null,
  count_date date not null,
  primary key (cycle_id, material_id)
);

create table if not exists purchase_incidents (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid references purchase_cycles(id) on delete set null,
  item_id uuid references purchase_items(id) on delete set null,
  material_id uuid references stock_materials(id) on delete set null,
  name text not null,
  supplier_id uuid references suppliers(id) on delete set null,
  supplier_name text not null,
  kind text not null check (kind in ('nao_entregue', 'faltou', 'chegou_menos')),
  ordered_quantity numeric,
  received_quantity numeric,
  unit text,
  expected_date date,
  days_late integer,
  resolution text not null check (resolution in ('recomprar', 'trocar_fornecedor', 'ainda_chega', 'ja_chegou', 'cancelar')),
  new_expected_date date,
  note text check (note is null or length(note) <= 300),
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz not null default now()
);
create unique index if not exists purchase_incidents_item_key on purchase_incidents (item_id) where item_id is not null;
create index if not exists purchase_incidents_cycle_idx on purchase_incidents (cycle_id);

alter table purchase_cycles enable row level security;
drop policy if exists purchase_cycles_all on purchase_cycles;
create policy purchase_cycles_all on purchase_cycles for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

alter table purchase_cycle_stock enable row level security;
drop policy if exists purchase_cycle_stock_all on purchase_cycle_stock;
create policy purchase_cycle_stock_all on purchase_cycle_stock for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

alter table purchase_incidents enable row level security;
drop policy if exists purchase_incidents_all on purchase_incidents;
create policy purchase_incidents_all on purchase_incidents for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

-- o ciclo que já está em andamento hoje vira o primeiro (sem incidências), com o estoque atual
do $$
declare
  c uuid;
begin
  if not exists (select 1 from purchase_cycles) then
    insert into purchase_cycles (cycle_date, legacy)
    values ((now() at time zone 'America/Fortaleza')::date, true)
    returning id into c;
    insert into purchase_cycle_stock (cycle_id, material_id, quantity, count_date)
    select distinct on (cnt.material_id) c, cnt.material_id, cnt.quantity, cnt.count_date
    from stock_material_counts cnt
    join stock_materials m on m.id = cnt.material_id and m.active
    order by cnt.material_id, cnt.count_date desc;
  end if;
end $$;
