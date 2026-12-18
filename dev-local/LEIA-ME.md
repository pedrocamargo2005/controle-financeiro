# Ambiente de testes local (mini-Supabase)

Esta pasta **não vai para produção**. Ela reproduz o Supabase localmente para
testar o banco, as regras de segurança (RLS) e o site sem usar a conta real:

- PostgreSQL 16 + os papéis do Supabase (`00_papeis_supabase.sql`, `01_permissoes_auth.sql`)
- Supabase Auth (GoTrue) e PostgREST — os mesmos servidores que o Supabase usa
- `servidor-dev.mjs`: junta tudo em `http://localhost:54321` e simula o Storage

Todas as contas e senhas daqui (`*@teste.local` / `senha-teste-123`) são
fictícias e só existem no banco local.

Testes:
- `testar-seguranca.mjs` — 19 verificações das regras de acesso
- `teste-e2e.mjs` — site no navegador real (login, lançamento, revisão, filtros, celular)
