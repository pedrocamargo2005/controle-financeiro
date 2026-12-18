-- =====================================================================
-- SEGURANÇA: Row Level Security (RLS)
-- Regra geral: somente MEMBROS ATIVOS enxergam ou alteram qualquer dado.
-- Visitantes anônimos não veem nada. Uma conta criada no Auth que não
-- esteja na tabela "membros" também não vê nada.
-- =====================================================================

-- Funções auxiliares (security definer para poderem ler "membros"
-- sem cair em recursão de RLS)
create or replace function public.papel_atual()
returns text language sql stable security definer set search_path = public as $$
  select papel from public.membros where user_id = auth.uid() and ativo
$$;

create or replace function public.eh_membro()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros where user_id = auth.uid() and ativo)
$$;

-- Pessoas (admin ou membro), excluindo a conta do robô do WhatsApp
create or replace function public.eh_pessoa()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.papel_atual() in ('admin', 'membro'), false)
$$;

create or replace function public.eh_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.papel_atual() = 'admin', false)
$$;

revoke all on function public.papel_atual(), public.eh_membro(), public.eh_pessoa(), public.eh_admin() from public, anon;
grant execute on function public.papel_atual(), public.eh_membro(), public.eh_pessoa(), public.eh_admin() to authenticated;

-- Ativar RLS em todas as tabelas
alter table public.membros               enable row level security;
alter table public.obras                 enable row level security;
alter table public.categorias            enable row level security;
alter table public.despesas              enable row level security;
alter table public.comprovantes          enable row level security;
alter table public.sincronizacoes        enable row level security;
alter table public.mensagens_processadas enable row level security;
alter table public.auditoria             enable row level security;

-- Nenhum acesso para o papel anônimo
revoke all on all tables in schema public from anon;
revoke execute on function public.possiveis_duplicatas(numeric, date, uuid) from public, anon;
grant execute on function public.possiveis_duplicatas(numeric, date, uuid) to authenticated;

-- ---------------- MEMBROS ----------------
create policy membros_ver on public.membros
  for select to authenticated using (public.eh_membro());
create policy membros_admin_inserir on public.membros
  for insert to authenticated with check (public.eh_admin());
create policy membros_admin_alterar on public.membros
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy membros_admin_excluir on public.membros
  for delete to authenticated using (public.eh_admin() and user_id <> auth.uid());

-- ---------------- OBRAS ----------------
create policy obras_ver on public.obras
  for select to authenticated using (public.eh_membro());
create policy obras_inserir on public.obras
  for insert to authenticated with check (public.eh_pessoa());
create policy obras_alterar on public.obras
  for update to authenticated using (public.eh_pessoa()) with check (public.eh_pessoa());
create policy obras_excluir on public.obras
  for delete to authenticated using (public.eh_pessoa());

-- ---------------- CATEGORIAS ----------------
create policy categorias_ver on public.categorias
  for select to authenticated using (public.eh_membro());
create policy categorias_inserir on public.categorias
  for insert to authenticated with check (public.eh_pessoa());
create policy categorias_alterar on public.categorias
  for update to authenticated using (public.eh_pessoa()) with check (public.eh_pessoa());
create policy categorias_excluir on public.categorias
  for delete to authenticated using (public.eh_pessoa());

-- ---------------- DESPESAS ----------------
create policy despesas_ver on public.despesas
  for select to authenticated using (public.eh_membro());
-- Pessoas cadastram livremente; o robô só cadastra despesas PENDENTES
-- e nunca define a obra por conta própria além de sugestões.
create policy despesas_inserir on public.despesas
  for insert to authenticated with check (
    public.eh_pessoa()
    or (public.papel_atual() = 'robo' and status = 'pendente_revisao')
  );
create policy despesas_alterar on public.despesas
  for update to authenticated using (public.eh_pessoa()) with check (public.eh_pessoa());
create policy despesas_excluir on public.despesas
  for delete to authenticated using (public.eh_pessoa());

-- ---------------- COMPROVANTES ----------------
create policy comprovantes_ver on public.comprovantes
  for select to authenticated using (public.eh_membro());
create policy comprovantes_inserir on public.comprovantes
  for insert to authenticated with check (public.eh_membro());
create policy comprovantes_excluir on public.comprovantes
  for delete to authenticated using (public.eh_pessoa());

-- ---------------- SINCRONIZAÇÕES ----------------
create policy sinc_ver on public.sincronizacoes
  for select to authenticated using (public.eh_membro());
create policy sinc_inserir on public.sincronizacoes
  for insert to authenticated with check (public.eh_membro());
create policy sinc_alterar on public.sincronizacoes
  for update to authenticated using (public.eh_membro()) with check (public.eh_membro());

-- ---------------- MENSAGENS PROCESSADAS ----------------
create policy msg_ver on public.mensagens_processadas
  for select to authenticated using (public.eh_membro());
create policy msg_inserir on public.mensagens_processadas
  for insert to authenticated with check (public.eh_membro());
create policy msg_alterar on public.mensagens_processadas
  for update to authenticated using (public.eh_membro()) with check (public.eh_membro());

-- ---------------- AUDITORIA (somente leitura; escrita via gatilho) ----------------
create policy auditoria_ver on public.auditoria
  for select to authenticated using (public.eh_pessoa());

-- Permissões de tabela para usuários autenticados (o RLS acima filtra)
grant select, insert, update, delete on
  public.membros, public.obras, public.categorias, public.despesas,
  public.comprovantes, public.sincronizacoes, public.mensagens_processadas
  to authenticated;
grant select on public.auditoria to authenticated;
