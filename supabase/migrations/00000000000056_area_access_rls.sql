-- Lojas e Rotas liberáveis a quem não é administrador (campo menu_access do perfil, chaves 'lojas' e 'rotas').
-- Administradores continuam podendo tudo.
create or replace function has_menu_access(check_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_admin() or coalesce((select check_key = any(menu_access) from profiles where id = auth.uid()), false);
$$;

-- lojas e o que é cadastrado por loja: quem tem Lojas ou Rotas (a tela de Rotas lê e grava os dias de entrega das lojas)
drop policy if exists stores_admin_only on stores;
create policy stores_admin_only on stores for all
  using (has_menu_access('lojas') or has_menu_access('rotas'))
  with check (has_menu_access('lojas') or has_menu_access('rotas'));

drop policy if exists store_delivery_days_admin_only on store_delivery_days;
create policy store_delivery_days_admin_only on store_delivery_days for all
  using (has_menu_access('lojas') or has_menu_access('rotas'))
  with check (has_menu_access('lojas') or has_menu_access('rotas'));

drop policy if exists store_product_mins_admin_only on store_product_mins;
create policy store_product_mins_admin_only on store_product_mins for all
  using (has_menu_access('lojas')) with check (has_menu_access('lojas'));

-- rotas de entrega: a leitura segue aberta; a escrita é de quem tem Rotas
drop policy if exists delivery_routes_admin_write on delivery_routes;
create policy delivery_routes_admin_write on delivery_routes for all
  using (has_menu_access('rotas')) with check (has_menu_access('rotas'));

-- ninguém (que não seja administrador) muda o próprio perfil de administrador nem os próprios menus liberados.
-- A conta de serviço (sem auth.uid()) segue livre, que é como a tela de Usuários grava.
create or replace function protect_profile_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.is_admin := old.is_admin;
    new.menu_access := old.menu_access;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileges on profiles;
create trigger trg_protect_profile_privileges
  before update on profiles
  for each row execute function protect_profile_privileges();
