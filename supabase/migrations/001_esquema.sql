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
