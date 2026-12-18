-- =====================================================================
-- INSTALAÇÃO COMPLETA — cole TUDO no SQL Editor do Supabase e clique Run.
-- (junção de migrations/001 a 004; rode uma única vez)
-- =====================================================================

-- >>>>> migrations/001_esquema.sql
-- =====================================================================
-- CONTROLE FINANCEIRO DE OBRAS — Esquema do banco de dados (Supabase)
-- Execute este arquivo no SQL Editor do Supabase (ou via supabase CLI).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- MEMBROS: quem pode acessar o sistema.
-- Ter login no Supabase Auth NÃO basta: a pessoa precisa estar aqui,
-- ativa. Isso impede que alguém que crie uma conta veja os dados.
-- ---------------------------------------------------------------------
create table public.membros (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  nome        text not null,
  email       text not null,
  papel       text not null default 'membro' check (papel in ('admin', 'membro', 'robo')),
  ativo       boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- OBRAS
-- ---------------------------------------------------------------------
create table public.obras (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null unique,
  -- Palavras usadas para reconhecer a obra nas mensagens do WhatsApp
  -- (ex.: {'nova alvorada', 'alvorada'}). Sempre em minúsculas.
  apelidos     text[] not null default '{}',
  status       text not null default 'em_andamento'
               check (status in ('em_andamento', 'pausada', 'concluida')),
  endereco     text,
  cliente      text,
  responsavel  text,
  data_inicio  date,
  orcamento    numeric(14,2) check (orcamento is null or orcamento >= 0),
  observacoes  text,
  created_at   timestamptz not null default now(),
  created_by   uuid references auth.users(id) default auth.uid()
);

-- ---------------------------------------------------------------------
-- CATEGORIAS de despesa (editáveis pelo sistema)
-- ---------------------------------------------------------------------
create table public.categorias (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null unique,
  -- Palavras que ajudam o agente a sugerir a categoria (minúsculas)
  palavras_chave text[] not null default '{}',
  cor            text,
  ativa          boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- DESPESAS
-- Regras importantes:
--  * Só despesas CONFIRMADAS entram nos totais do painel.
--  * Uma despesa confirmada precisa ter obra, valor e data.
--  * Despesas vindas do WhatsApp entram como 'pendente_revisao'.
--  * obra_sugerida_id guarda a sugestão do agente; obra_id só é
--    preenchida quando a obra foi identificada com segurança ou
--    quando uma pessoa confirma.
-- ---------------------------------------------------------------------
create table public.despesas (
  id                   uuid primary key default gen_random_uuid(),
  obra_id              uuid references public.obras(id) on delete restrict,
  obra_sugerida_id     uuid references public.obras(id) on delete set null,
  categoria_id         uuid references public.categorias(id) on delete set null,
  descricao            text,
  valor                numeric(14,2) check (valor is null or valor > 0),
  data_despesa         date,
  fornecedor           text,
  forma_pagamento      text,
  observacoes          text,
  status               text not null default 'pendente_revisao'
                       check (status in ('pendente_revisao', 'confirmada', 'descartada')),
  origem               text not null default 'manual'
                       check (origem in ('manual', 'whatsapp_web', 'whatsapp_exportacao')),
  -- Dados da mensagem de origem (WhatsApp)
  remetente            text,
  mensagem_data        timestamptz,
  mensagem_texto       text,
  mensagem_chave       text unique,          -- identificador único da mensagem → evita duplicar
  -- Dados da leitura automática
  texto_extraido       text,                 -- texto lido do comprovante (OCR)
  dados_extraidos      jsonb,                -- o que o agente encontrou e com qual confiança
  confianca            numeric(3,2) check (confianca is null or confianca between 0 and 1),
  possivel_duplicata_de uuid references public.despesas(id) on delete set null,
  sincronizacao_id     uuid,
  -- Auditoria
  created_at           timestamptz not null default now(),
  created_by           uuid references auth.users(id) default auth.uid(),
  updated_at           timestamptz not null default now(),
  updated_by           uuid references auth.users(id),
  confirmada_em        timestamptz,
  confirmada_por       uuid references auth.users(id),

  constraint despesa_confirmada_completa check (
    status <> 'confirmada'
    or (obra_id is not null and valor is not null and data_despesa is not null)
  )
);

create index despesas_obra_data_idx on public.despesas (obra_id, data_despesa);
create index despesas_status_idx    on public.despesas (status);
create index despesas_valor_data_idx on public.despesas (valor, data_despesa);

-- ---------------------------------------------------------------------
-- COMPROVANTES (arquivos no Supabase Storage, bucket privado)
-- O hash SHA-256 do arquivo é único: o mesmo comprovante nunca é
-- cadastrado duas vezes.
-- ---------------------------------------------------------------------
create table public.comprovantes (
  id            uuid primary key default gen_random_uuid(),
  despesa_id    uuid not null references public.despesas(id) on delete cascade,
  storage_path  text not null unique,
  nome_arquivo  text,
  mime_type     text,
  tamanho_bytes bigint,
  hash_sha256   text unique,
  created_at    timestamptz not null default now(),
  created_by    uuid references auth.users(id) default auth.uid()
);
create index comprovantes_despesa_idx on public.comprovantes (despesa_id);

-- ---------------------------------------------------------------------
-- SINCRONIZAÇÕES (cada leitura do WhatsApp feita pelo agente local)
-- ---------------------------------------------------------------------
create table public.sincronizacoes (
  id                    uuid primary key default gen_random_uuid(),
  tipo                  text not null check (tipo in ('whatsapp_web', 'whatsapp_exportacao')),
  status                text not null default 'em_andamento'
                        check (status in ('em_andamento', 'concluida', 'erro')),
  iniciada_em           timestamptz not null default now(),
  finalizada_em         timestamptz,
  mensagens_lidas       integer not null default 0,
  despesas_criadas      integer not null default 0,
  duplicadas_ignoradas  integer not null default 0,
  ultima_mensagem_em    timestamptz,
  detalhes              text,
  erro                  text,
  created_by            uuid references auth.users(id) default auth.uid()
);

alter table public.despesas
  add constraint despesas_sincronizacao_fk
  foreign key (sincronizacao_id) references public.sincronizacoes(id) on delete set null;

-- ---------------------------------------------------------------------
-- MENSAGENS PROCESSADAS: memória do agente. Toda mensagem lida fica
-- registrada (inclusive conversas que NÃO são despesa), para que a
-- próxima leitura processe somente o que é novo.
-- ---------------------------------------------------------------------
create table public.mensagens_processadas (
  mensagem_chave  text primary key,
  mensagem_data   timestamptz,
  remetente       text,
  resultado       text not null check (resultado in ('despesa', 'ignorada', 'duplicada', 'erro')),
  motivo          text,
  despesa_id      uuid references public.despesas(id) on delete set null,
  processada_em   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- AUDITORIA: histórico de alterações nas despesas e obras
-- ---------------------------------------------------------------------
create table public.auditoria (
  id          bigint generated always as identity primary key,
  tabela      text not null,
  registro_id uuid not null,
  acao        text not null,
  usuario     uuid default auth.uid(),
  antes       jsonb,
  depois      jsonb,
  feito_em    timestamptz not null default now()
);
create index auditoria_registro_idx on public.auditoria (registro_id);

-- =====================================================================
-- FUNÇÕES E GATILHOS
-- =====================================================================

-- Atualiza updated_at / updated_by e marca quem confirmou
create or replace function public.despesas_antes_salvar()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  if new.status = 'confirmada' and (tg_op = 'INSERT' or old.status is distinct from 'confirmada') then
    new.confirmada_em  := now();
    new.confirmada_por := auth.uid();
  elsif new.status <> 'confirmada' then
    new.confirmada_em  := null;
    new.confirmada_por := null;
  end if;
  return new;
end $$;

create trigger despesas_antes_salvar
  before insert or update on public.despesas
  for each row execute function public.despesas_antes_salvar();

-- Registra alterações na auditoria
create or replace function public.registrar_auditoria()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (tabela, registro_id, acao, antes, depois)
  values (
    tg_table_name,
    coalesce(new.id, old.id),
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create trigger despesas_auditoria
  after insert or update or delete on public.despesas
  for each row execute function public.registrar_auditoria();

create trigger obras_auditoria
  after insert or update or delete on public.obras
  for each row execute function public.registrar_auditoria();

-- Procura possíveis duplicatas: mesmo valor com data próxima (±2 dias)
create or replace function public.possiveis_duplicatas(
  p_valor numeric, p_data date, p_ignorar uuid default null
)
returns setof public.despesas
language sql stable as $$
  select *
  from public.despesas d
  where d.valor = p_valor
    and d.status <> 'descartada'
    and (p_ignorar is null or d.id <> p_ignorar)
    and p_data is not null
    and d.data_despesa between p_data - 2 and p_data + 2
  order by d.created_at
  limit 10;
$$;

-- >>>>> migrations/002_seguranca_rls.sql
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

-- >>>>> migrations/003_storage.sql
-- =====================================================================
-- STORAGE: bucket PRIVADO para comprovantes
-- Arquivos só são acessados por membros, via links temporários
-- (signed URLs) gerados no momento da visualização.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'comprovantes', 'comprovantes', false,
  10485760, -- 10 MB por arquivo
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
)
on conflict (id) do update set public = false;

create policy "comprovantes: membros veem"
  on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and public.eh_membro());

create policy "comprovantes: membros enviam"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and public.eh_membro());

create policy "comprovantes: pessoas excluem"
  on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and public.eh_pessoa());

-- >>>>> migrations/004_dados_iniciais.sql
-- =====================================================================
-- DADOS INICIAIS: obras definidas pelo usuário e categorias padrão.
-- Nenhuma despesa é criada aqui. A Obra Colina começa com R$ 0,00.
-- =====================================================================

insert into public.obras (nome, apelidos, status, created_by) values
  ('NOVA ALVORADA', array['nova alvorada', 'alvorada'], 'em_andamento', null),
  ('COLINA',        array['colina'],                    'em_andamento', null)
on conflict (nome) do nothing;

-- Categorias padrão (podem ser editadas na tela Configurações)
insert into public.categorias (nome, palavras_chave, cor) values
  ('Material de construção', array['cimento','areia','brita','tijolo','bloco','cal','argamassa','ferro','vergalhão','madeira','telha','piso','revestimento','porcelanato','tinta','depósito','material','materiais','construção','home center'], '#2a78b5'),
  ('Mão de obra',            array['mão de obra','pedreiro','servente','diária','diarista','empreiteiro','pintor','gesseiro','azulejista','carpinteiro'], '#d9822b'),
  ('Elétrica',               array['elétrica','eletrica','fio','cabo','disjuntor','tomada','interruptor','lâmpada','eletricista','quadro'], '#c9a227'),
  ('Hidráulica',             array['hidráulica','hidraulica','cano','tubo','pvc','registro','conexão','caixa d''água','encanador','esgoto'], '#2a9d8f'),
  ('Ferramentas e equipamentos', array['ferramenta','equipamento','aluguel','betoneira','andaime','furadeira','serra','máquina'], '#6c5ce7'),
  ('Transporte e frete',     array['frete','transporte','entrega','carreto','caçamba','cacamba','combustível','gasolina','diesel','uber'], '#8a8f98'),
  ('Alimentação',            array['almoço','almoco','marmita','lanche','refeição','restaurante','padaria','mercado'], '#e76f51'),
  ('Taxas e documentação',   array['taxa','alvará','alvara','prefeitura','cartório','cartorio','art','rrt','crea','cau','licença','imposto','guia','boleto prefeitura'], '#b5838d'),
  ('Serviços terceirizados', array['serviço','servico','terraplanagem','topografia','projeto','instalação','empresa'], '#457b9d'),
  ('Outros',                 array[]::text[], '#9aa0a6')
on conflict (nome) do nothing;

select 'INSTALADO COM SUCESSO' as resultado, (select count(*) from public.obras) as obras, (select count(*) from public.categorias) as categorias;
