-- Recebimento em tempo real: a quantidade de um item já pedido pode ser alterada, sem perder o pedido original.
--
-- original_quantity: o que tinha sido pedido antes da primeira alteração.
-- quantity_changed_at: preenchido = a quantidade foi alterada (é o que acende o ícone na tela).
-- O gatilho vale para qualquer tela que mude a quantidade (Recebimento e "Editar pedido" do Relatório de compras).

alter table purchase_items add column if not exists original_quantity numeric check (original_quantity is null or original_quantity >= 0);
alter table purchase_items add column if not exists quantity_changed_at timestamptz;

create or replace function purchase_items_track_quantity() returns trigger language plpgsql as $$
begin
  if new.quantity is distinct from old.quantity then
    if old.quantity_changed_at is null then
      new.original_quantity := old.quantity;
      new.quantity_changed_at := now();
    elsif new.quantity is not distinct from old.original_quantity then
      -- voltou ao que foi pedido: deixa de constar como alterada
      new.original_quantity := null;
      new.quantity_changed_at := null;
    else
      new.quantity_changed_at := now();
    end if;
  end if;
  return new;
end $$;

drop trigger if exists purchase_items_track_quantity on purchase_items;
create trigger purchase_items_track_quantity before update of quantity on purchase_items
  for each row execute function purchase_items_track_quantity();
