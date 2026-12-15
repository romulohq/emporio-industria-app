-- Histórico de pedidos (Osório): quem enviou o relato de cada entrega e qual foi o último pedido de quem não enviou.
-- As linhas de um envio (uma por produto) viram uma só, para a tela não ler dezenas de milhares de linhas.

-- um envio por loja e entrega: quando chegou, se chegou atrasado (esperando ou já decidido) e se o atraso foi recusado
create or replace function day_send_history(p_store_ids uuid[], p_dates date[])
returns table (store_id uuid, delivery_date date, sent_at timestamptz, late boolean, acknowledged boolean, refused boolean)
language sql
stable
as $$
  select
    r.store_id,
    r.delivery_date,
    min(r.created_at),
    bool_or(r.late_for_order_id is not null or coalesce(r.late_without_order, false)),
    bool_and(r.late_acknowledged),
    bool_or(exists (select 1 from late_report_decisions d where d.report_id = r.id and d.decision = 'kept'))
  from store_stock_reports r
  where r.store_id = any (p_store_ids)
    and r.delivery_date = any (p_dates)
  group by r.submission_id, r.store_id, r.delivery_date
$$;

-- o último envio da loja antes de cada entrega (o pedido em que a produção se baseou quando a loja não enviou)
create or replace function last_report_before(p_store_ids uuid[], p_dates date[])
returns table (store_id uuid, delivery_date date, sent_at timestamptz)
language sql
stable
as $$
  select t.store_id, t.d, (
    select max(r.created_at)
    from store_stock_reports r
    where r.store_id = t.store_id
      and r.created_at < (t.d::timestamp at time zone 'America/Fortaleza')
  )
  from unnest(p_store_ids, p_dates) as t(store_id, d)
$$;
