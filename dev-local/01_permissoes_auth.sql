-- Executar DEPOIS que o Supabase Auth local criou o esquema "auth".
-- No Supabase real estas permissões já existem.
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
