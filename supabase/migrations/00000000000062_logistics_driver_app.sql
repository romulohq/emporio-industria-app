-- App do motorista (celular): acesso por usuário e senha próprios e a cor do app, escolhida na Logística.
-- O acesso fica numa tabela à parte, SEM política de leitura: só o servidor (chave de serviço) consegue ler,
-- então nem quem tem o menu Logística enxerga os códigos das senhas.
create table if not exists logistics_driver_logins (
  driver_id uuid primary key references logistics_drivers(id) on delete cascade,
  username text not null,
  password_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
create unique index if not exists logistics_driver_logins_username_idx on logistics_driver_logins (lower(username));
alter table logistics_driver_logins enable row level security;

-- configurações da Logística (hoje: a cor do app do motorista)
create table if not exists logistics_settings (
  key text primary key,
  value text not null
);
alter table logistics_settings enable row level security;
drop policy if exists logistics_settings_access on logistics_settings;
create policy logistics_settings_access on logistics_settings for all
  using (has_menu_access('logistica')) with check (has_menu_access('logistica'));
