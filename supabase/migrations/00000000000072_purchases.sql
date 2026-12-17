-- Compras › Matérias-primas › Relatório de compras e Recebimento em tempo real.
--
-- purchase_draft_items: a lista de trabalho do Relatório de compras (uma linha por item da lista de matérias-primas):
--   se está oculto/marcado, com qual fornecedor foi relacionado, quanto se pediu e se o pedido já foi feito.
-- purchase_batches: cada clique em "Finalizar compras" cria uma compra (um lote) com a data.
-- purchase_items: os itens pedidos de cada lote, agrupados por fornecedor, que o recebimento vai marcando
--   como aguardando / recebido / faltou.

create table if not exists purchase_draft_items (
  material_id uuid primary key references stock_materials(id) on delete cascade,
  hidden boolean not null default false,
  flagged boolean not null default false,
  supplier_id uuid references suppliers(id) on delete set null,
  quantity numeric check (quantity is null or (quantity >= 0 and quantity <= 100000000)),
  unit text check (unit is null or length(unit) <= 12),
  expected_date date,
  ordered boolean not null default false,
  ordered_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists purchase_batches (
  id uuid primary key default gen_random_uuid(),
  purchase_date date not null,
  finalized_at timestamptz not null default now(),
  finalized_by uuid references profiles(id) on delete set null
);
create index if not exists purchase_batches_date_idx on purchase_batches (purchase_date desc);

create table if not exists purchase_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references purchase_batches(id) on delete cascade,
  material_id uuid references stock_materials(id) on delete set null,
  name text not null,
  supplier_id uuid references suppliers(id) on delete set null,
  supplier_name text not null,
  quantity numeric check (quantity is null or quantity >= 0),
  unit text,
  position integer not null default 0,
  expected_date date,
  status text not null default 'aguardando' check (status in ('aguardando', 'recebido', 'faltou')),
  received_quantity numeric check (received_quantity is null or received_quantity >= 0),
  received_at timestamptz,
  received_by uuid references profiles(id) on delete set null,
  note text check (note is null or length(note) <= 300),
  updated_at timestamptz not null default now()
);
create index if not exists purchase_items_batch_idx on purchase_items (batch_id);
create index if not exists purchase_items_status_idx on purchase_items (status);

-- quem tem o menu Compras (e os administradores) vê e altera tudo isto
alter table purchase_draft_items enable row level security;
drop policy if exists purchase_draft_items_all on purchase_draft_items;
create policy purchase_draft_items_all on purchase_draft_items for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

alter table purchase_batches enable row level security;
drop policy if exists purchase_batches_all on purchase_batches;
create policy purchase_batches_all on purchase_batches for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

alter table purchase_items enable row level security;
drop policy if exists purchase_items_all on purchase_items;
create policy purchase_items_all on purchase_items for all
  using (has_menu_access('compras')) with check (has_menu_access('compras'));

-- o recebimento aparece em tempo real para quem está com a tela aberta
alter table purchase_items replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'purchase_items'
    ) then
      alter publication supabase_realtime add table public.purchase_items;
    end if;
  end if;
end $$;
