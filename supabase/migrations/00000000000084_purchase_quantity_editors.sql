-- Compras › Recebimento em tempo real: quem pode alterar a quantidade do pedido (Jessyca, Romulo e Isa).
-- Lista de ids de usuários em app_settings; ser administrador não basta.
insert into app_settings (key, value)
values ('purchase_quantity_editors', '["12b18576-7156-4e43-8f6a-f59f10c5519c","3dfbcc22-da0b-4962-9021-b914648ee58a","de88717f-5682-481d-83f0-9eef16a0d609"]')
on conflict (key) do update set value = excluded.value, updated_at = now();
