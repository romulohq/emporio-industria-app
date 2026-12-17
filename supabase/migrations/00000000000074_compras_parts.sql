-- Compras passa a ter duas partes liberáveis por pessoa: Matérias-primas ('compras-materias') e Hortifrut ('compras-hortifrut').
-- Quem já tinha o menu Compras continua com as duas, e as tabelas de matérias-primas / compras passam a
-- depender da parte 'compras-materias' (administradores seguem com tudo).

update profiles
set menu_access = menu_access
  || case when 'compras-materias' = any(menu_access) then '{}'::text[] else array['compras-materias'] end
  || case when 'compras-hortifrut' = any(menu_access) then '{}'::text[] else array['compras-hortifrut'] end
where 'compras' = any(menu_access);

drop policy if exists stock_materials_write on stock_materials;
create policy stock_materials_write on stock_materials for all
  using (has_menu_access('compras-materias')) with check (has_menu_access('compras-materias'));

drop policy if exists stock_material_counts_write on stock_material_counts;
create policy stock_material_counts_write on stock_material_counts for all
  using (has_menu_access('compras-materias')) with check (has_menu_access('compras-materias'));

drop policy if exists suppliers_write on suppliers;
create policy suppliers_write on suppliers for all
  using (has_menu_access('compras-materias')) with check (has_menu_access('compras-materias'));

drop policy if exists stock_material_suppliers_write on stock_material_suppliers;
create policy stock_material_suppliers_write on stock_material_suppliers for all
  using (has_menu_access('compras-materias')) with check (has_menu_access('compras-materias'));

drop policy if exists purchase_draft_items_all on purchase_draft_items;
create policy purchase_draft_items_all on purchase_draft_items for all
  using (has_menu_access('compras-materias')) with check (has_menu_access('compras-materias'));

drop policy if exists purchase_batches_all on purchase_batches;
create policy purchase_batches_all on purchase_batches for all
  using (has_menu_access('compras-materias')) with check (has_menu_access('compras-materias'));

drop policy if exists purchase_items_all on purchase_items;
create policy purchase_items_all on purchase_items for all
  using (has_menu_access('compras-materias')) with check (has_menu_access('compras-materias'));
