-- Marca-texto da Contagem do dia compartilhado: o que uma pessoa marca aparece para as outras na hora.
-- Antes as marcas ficavam só no navegador de quem marcou. Uma linha por produto e por dia de contagem.
create table if not exists stock_highlights (
  count_date date not null,
  product_id uuid not null references products(id) on delete cascade,
  color text not null,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (count_date, product_id)
);

alter table stock_highlights enable row level security;

-- quem tem o menu Estoque vê e marca (administradores sempre)
drop policy if exists stock_highlights_estoque on stock_highlights;
create policy stock_highlights_estoque on stock_highlights for all
  using (has_menu_access('estoque'))
  with check (has_menu_access('estoque'));

-- a exclusão (tirar a marca) leva a linha inteira no evento, não só a chave
alter table stock_highlights replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stock_highlights'
     ) then
    alter publication supabase_realtime add table public.stock_highlights;
  end if;
end $$;
