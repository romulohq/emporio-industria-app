-- Menus que cada pessoa pode ver no Fabri. Quem já estava cadastrado continua com acesso a todos (o padrão).
-- Os itens do bloco ADM não entram aqui: seguem só para administradores.
alter table profiles
  add column if not exists menu_access text[] not null
  default array['dashboard','produtos','estoque','pedidos','pedidos-osorio','compras','produtividade','historico'];
