# Arquitetura e decisões técnicas

## Visão geral

```
 Celulares da equipe ──► Grupo "TUDO ADM OBRA MS" (WhatsApp)
                                   │
                                   ▼
 ┌──────────────── Computador do agente (sua casa/escritório) ────────────────┐
 │  WhatsApp Web (perfil próprio)  ◄── Agente local (Node.js + Playwright)    │
 │                                       • lê só o grupo, só leitura           │
 │                                       • OCR offline (Tesseract, português)  │
 │                                       • a cada 3 dias (Agendador Windows)   │
 └───────────────────────────────────────────┬─────────────────────────────────┘
                                             │ HTTPS (conta "robô")
                                             ▼
 ┌──────────────────────────── Supabase (nuvem) ──────────────────────────────┐
 │  Auth (login)   PostgreSQL + RLS (dados)   Storage privado (comprovantes)  │
 └───────────────────────────────────────────▲─────────────────────────────────┘
                                             │ HTTPS (login de cada pessoa)
 ┌──────────────── Netlify (site estático) ──┴─────────────────────────────────┐
 │  Painel, despesas, revisão, obras  —  React                                 │
 └─────────────────────────────────────────────────────────────────────────────┘
```

**Princípio central:** o site é só a "vitrine". Todos os dados (despesas, obras,
comprovantes) ficam no banco do Supabase. Lançar, editar ou importar despesas
**não altera o código, não gera commit e não gera deploy** na Netlify.
Deploy só acontece quando o código do site muda.

## Escolhas e motivos

| Peça | Escolha | Por quê |
|---|---|---|
| Site | React + TypeScript + Vite | Padrão de mercado, rápido, gera arquivos estáticos (ideal para Netlify grátis). |
| Gráficos | SVG próprio | Leve, sem biblioteca extra; cor fixa por obra; dica ao passar o mouse e opção "ver tabela". |
| Login | Supabase Auth (e-mail e senha) | Pedido do projeto; senhas guardadas com segurança pelo Supabase, nunca no código. |
| Banco | Supabase PostgreSQL | Dados financeiros com regras de integridade (ex.: despesa confirmada exige obra, valor e data). |
| Segurança | RLS (Row Level Security) | O próprio banco recusa acesso a quem não é membro ativo, mesmo que alguém tenha a chave pública. |
| Comprovantes | Supabase Storage, bucket **privado** | Imagens só abrem por link temporário (10 min) para membros logados. |
| WhatsApp | Agente local + Playwright | Precisa de um navegador com o WhatsApp conectado; isso só existe no seu computador. |
| Leitura das imagens | Tesseract (OCR) offline | Grátis, sem enviar comprovantes para serviços de terceiros. |
| Agendamento | Agendador de Tarefas do Windows | Roda ao ligar o PC e a cada 6 h; só lê o WhatsApp se passaram 3 dias. |

## Fluxo de uma despesa do WhatsApp

1. O agente encontra a mensagem e verifica se **já foi lida** antes (pula).
2. Se tem imagem/PDF, calcula a "impressão digital" (hash) do arquivo; se o mesmo arquivo
   já existe no sistema, marca como **repetido** e não cria nada.
3. Lê o texto do comprovante (OCR) e decide se há **evidência de despesa**
   (termos como "comprovante", "Pix", "valor pago", "nota fiscal" + um valor).
   Conversas, dúvidas e fotos da obra são ignoradas.
4. Extrai valor, data, favorecido e forma de pagamento. **O que não encontra fica em branco.**
5. Sugere a obra **somente** se exatamente uma obra é citada na mensagem (ou nas mensagens
   vizinhas do mesmo remetente). Senão, fica "sem obra / pendente de classificação".
6. Se já existe despesa com o mesmo valor em data próxima, marca **possível duplicata**.
7. Grava como **pendente de revisão**, com o comprovante original.
8. Na tela **Revisão**, alguém confere, corrige e confirma. Só então entra nos totais.

A conta do agente (perfil "robô") é limitada pelo banco: ela **não consegue** confirmar,
editar ou excluir despesas — só criar pendências.

## WhatsApp Web: avaliação da sessão já aberta

Foi avaliado reaproveitar a aba do WhatsApp Web que já está aberta no seu navegador:

- O Chrome, desde a versão 136, **bloqueia** o controle remoto do seu perfil principal
  (medida contra roubo de sessão). Copiar o perfil também não funciona de forma confiável,
  porque as chaves do WhatsApp ficam criptografadas e presas ao perfil.
- Por isso o agente usa um **perfil próprio**, conectado **uma única vez** pelo QR Code oficial
  (WhatsApp → Aparelhos conectados). É o mesmo processo de conectar um computador novo:
  sua sessão atual continua funcionando, nada muda no celular, e você pode desconectar
  o agente a qualquer momento pelo celular.

**Termos de uso:** o WhatsApp não autoriza oficialmente automação no WhatsApp Web. Para
reduzir o risco ao mínimo, o agente: só lê (nunca envia), abre só um grupo, age com pausas
humanas e roda poucas vezes (a cada 3 dias). Mesmo assim, o risco não é zero.
A alternativa **100% oficial** está pronta: **"Exportar conversa"** no celular e importar
o arquivo (`npm run importar`). Ela é a recomendada para o histórico e pode ser usada
também no dia a dia, se preferir.

## Histórico antigo (Obra Nova Alvorada)

O WhatsApp Web normalmente só tem as mensagens recentes sincronizadas; as antigas aparecem
como "use o celular para ver mensagens mais antigas". Por isso a importação inicial é feita
pela **exportação da conversa com mídia** (Android e iPhone), que traz até ~10 mil mensagens
com as imagens. Todas as despesas encontradas vão para a Revisão com a obra
**Nova Alvorada sugerida** (a não ser que a mensagem cite outra obra), em ordem cronológica.

## Limites dos planos gratuitos (confira os valores atuais nos painéis)

- **Supabase Free:** 500 MB de banco, 1 GB de arquivos, 5 GB de tráfego/mês, 50 mil usuários.
  Um projeto sem uso por 7 dias é **pausado** — a sincronização a cada 3 dias e o uso normal
  evitam isso. 1 GB comporta milhares de comprovantes (um print tem ~100–400 KB).
- **Netlify Free:** cobra "créditos" por deploy de produção e por tráfego. Como os dados não
  passam pela Netlify, o consumo fica só nos deploys de código. O `netlify.toml` faz a
  Netlify **ignorar** commits fora do ramo `main`, então o desenvolvimento no ramo
  `desenvolvimento` não gasta deploys.
- **GitHub:** sem limite relevante para este projeto.

## Estrutura do repositório

```
web/                 site (React) — publicado na Netlify
supabase/migrations/ banco: tabelas, regras de segurança, storage, dados iniciais
agente-local/        agente do WhatsApp (roda no seu computador)
dev-local/           ambiente de testes local (mini-Supabase) — não vai para produção
docs/                documentação
netlify.toml         configuração de publicação
```

## Banco de dados (resumo)

- `obras` — nome, apelidos usados no WhatsApp, situação, endereço, cliente, orçamento…
- `despesas` — valor, data, obra, categoria, fornecedor, forma de pagamento, situação
  (pendente/confirmada/descartada), origem (manual/WhatsApp), dados da mensagem e da leitura.
- `comprovantes` — arquivos no Storage, com hash único (sem repetição).
- `categorias` — editáveis, com palavras-chave para sugestão automática.
- `membros` — quem pode acessar (admin, membro, robô).
- `sincronizacoes` e `mensagens_processadas` — memória do agente (evita reler/duplicar).
- `auditoria` — histórico de toda criação, alteração e exclusão de despesas e obras.
