-- Osório de Paiva atende duas marcas com rotas próprias: Empório do Pão (lojas "EDP ...") e Empório Café (lojas "EC ...").
-- A marca fica na rota; as telas de Pedidos Osório, Rotas e Lojas separam por ela. Rotas do Rui continuam sem marca.

alter table delivery_routes add column if not exists brand text;
alter table delivery_routes drop constraint if exists delivery_routes_brand_check;
alter table delivery_routes add constraint delivery_routes_brand_check check (brand is null or brand in ('cafe', 'pao'));

do $$
declare
  v_unit uuid;
  v_old uuid;
  v_cafe uuid;
begin
  select id into v_unit from production_units where slug = 'osorio-de-paiva';
  if v_unit is null then return; end if;

  -- a rota que já existe passa a ser a do Empório do Pão
  select id into v_old from delivery_routes where unit_id = v_unit and slug = 'rota-osorio' limit 1;
  if v_old is null then
    select id into v_old from delivery_routes where unit_id = v_unit order by created_at limit 1;
  end if;
  if v_old is not null then
    update delivery_routes set name = 'Rota Empório do Pão', slug = 'rota-emporio-do-pao', brand = 'pao' where id = v_old;
  end if;

  select id into v_cafe from delivery_routes where unit_id = v_unit and brand = 'cafe' limit 1;
  if v_cafe is null then
    insert into delivery_routes (unit_id, name, slug, brand)
    values (v_unit, 'Rota Empório Café', 'rota-emporio-cafe', 'cafe')
    returning id into v_cafe;
  end if;

  -- lojas EC vão para a rota do Café
  update stores set route_id = v_cafe
  where route_id in (select id from delivery_routes where unit_id = v_unit)
    and name ~* '^EC( |$)';
end $$;
