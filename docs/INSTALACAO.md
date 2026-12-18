# Instalação passo a passo

## 1. Supabase (banco, login e comprovantes)

1. Crie uma conta em https://supabase.com e um **novo projeto** (plano Free).
   Região sugerida: *South America (São Paulo)*. Guarde a senha do banco.
2. Em **SQL Editor**, cole e execute o arquivo único `supabase/INSTALAR_TUDO.sql`
   (ou os arquivos de `supabase/migrations/` **na ordem**:
   `001_esquema.sql`, `002_seguranca_rls.sql`, `003_storage.sql`, `004_dados_iniciais.sql`).
3. Em **Authentication → Sign In / Providers**:
   - mantenha **Email** ativado;
   - **desative "Allow new users to sign up"** (ninguém cria conta pelo site);
   - desative "Confirm email" (as contas serão criadas por você, já confirmadas).
4. Em **Authentication → URL Configuration**, coloque o endereço do site da Netlify
   em *Site URL* (depois que o site existir).
5. Em **Project Settings → API**, copie:
   - *Project URL* → `VITE_SUPABASE_URL` / `SUPABASE_URL`
   - chave *anon public* → `VITE_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY`

   ⚠️ A chave **service_role** nunca deve ser usada no site, no agente ou no GitHub.

## 2. Usuários

Veja [USUARIOS.md](USUARIOS.md).

## 3. Site na Netlify

1. Em https://app.netlify.com → *Add new site → Import an existing project → GitHub*,
   escolha o repositório `controle-financeiro`.
2. A configuração já vem do `netlify.toml` (pasta `web`, comando de build, publicação de `dist`).
   **Production branch: `main`.**
3. Em *Site configuration → Environment variables*, cadastre `VITE_SUPABASE_URL` e
   `VITE_SUPABASE_ANON_KEY`.
4. Em *Build & deploy → Branches and deploy contexts*: Branch deploys = **None** e
   Deploy previews = **None** (economiza créditos).
5. Publique. Depois disso, **só haverá novo deploy quando o código mudar no `main`**.
   Lançamentos financeiros não geram deploy.

## 4. Agente local do WhatsApp (computador onde o WhatsApp Web fica)

Pré-requisitos: [Node.js 20 ou mais novo](https://nodejs.org) e Google Chrome.

```
cd agente-local
npm install
copy .env.example .env        (no Windows; no Mac/Linux: cp .env.example .env)
```

Edite o `.env` com a URL e a chave *anon* do Supabase e o e-mail/senha da **conta do agente**.

```
npm run conectar
```
Abre uma janela do Chrome com o WhatsApp Web: no celular, **Configurações → Aparelhos
conectados → Conectar um aparelho** e escaneie o QR Code. É feito **uma única vez**.

```
npm run diagnostico
```
Mostra as últimas mensagens que o agente consegue ler do grupo (não grava nada).

### Importação do histórico (Obra Nova Alvorada)

1. No celular, abra o grupo **TUDO ADM OBRA MS** → ⋮ (ou nome do grupo) →
   **Mais → Exportar conversa → Anexar mídia**. Envie o `.zip` para o computador.
2. Teste sem gravar nada:
   ```
   npm run importar -- "C:\caminho\WhatsApp Chat - TUDO ADM OBRA MS.zip" --obra "NOVA ALVORADA" --simular
   ```
3. Se estiver correto, rode sem `--simular`. Opcional: `--desde 2026-01-01 --ate 2026-12-31`.
4. Confira tudo na tela **Revisão** do site.

Rodar a importação de novo é seguro: mensagens já lidas e comprovantes repetidos são pulados.

### Sincronização automática a cada 3 dias (Windows)

```
powershell -ExecutionPolicy Bypass -File windows\instalar-agendamento.ps1
```
Cria a tarefa "Agente Obras - WhatsApp": roda ao entrar no Windows e a cada 6 horas,
mas só lê o WhatsApp quando a última sincronização tem 3 dias ou mais. Se o computador
estiver desligado, a leitura fica pendente e acontece quando ele for ligado.
Registro em `agente-local/dados/agente.log` e na tela **WhatsApp** do site.

Leitura manual a qualquer momento: `npm run sincronizar`.
