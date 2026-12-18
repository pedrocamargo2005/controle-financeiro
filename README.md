# Controle Financeiro de Obras

Sistema web para centralizar as despesas das obras, com leitura automática dos
comprovantes enviados no grupo de WhatsApp **TUDO ADM OBRA MS**.

- **Site** (`web/`): painel com totais, gráficos mensais, comparação entre obras,
  histórico com filtros, lançamentos manuais, revisão das despesas do WhatsApp.
  Funciona no computador e no celular. Hospedado na Netlify.
- **Banco** (`supabase/`): Supabase (login, PostgreSQL com regras de segurança RLS,
  armazenamento privado dos comprovantes).
- **Agente local** (`agente-local/`): roda no computador com o WhatsApp Web; a cada 3 dias
  lê o grupo, identifica comprovantes e os envia para revisão. Também importa conversas
  exportadas (histórico).

Lançar ou importar despesas **não gera commits nem deploys**: os dados ficam no banco.

## Documentação

- [Arquitetura e decisões](docs/ARQUITETURA.md)
- [Instalação passo a passo](docs/INSTALACAO.md)
- [Criação de usuários](docs/USUARIOS.md)

## Desenvolvimento

```
cd web && npm install && npm run dev          # site em http://localhost:5173
cd agente-local && npm install && npm test    # testes da leitura de comprovantes
```
O ambiente de testes local (mini-Supabase) está descrito em `dev-local/LEIA-ME.md`.
