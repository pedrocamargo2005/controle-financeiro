# Criação de usuários

Por segurança, contas **não** são criadas pelo site. São dois passos no painel do Supabase:
criar o login e liberar o acesso (tabela `membros`). Sem o segundo passo, a pessoa
consegue digitar a senha mas não vê nenhum dado.

Senhas **nunca** vão para o código ou para o GitHub: são digitadas só no painel do Supabase.

## Contas previstas

| Conta | Perfil | Uso |
|---|---|---|
| Pessoa 1 | `admin` | acesso total + pode liberar/bloquear membros |
| Pessoa 2 | `membro` | consultar, lançar, editar, revisar e excluir despesas |
| Pessoa 3 | `membro` | idem |
| Agente | `robo` | só cria despesas pendentes (usada pelo agente local) |

## Passo 1 — criar o login

Supabase → **Authentication → Users → Add user → Create new user**:
e-mail, senha e marque **Auto Confirm User**. Repita para cada conta.

## Passo 2 — liberar o acesso

Supabase → **SQL Editor**, ajuste os nomes/e-mails e execute:

```sql
insert into public.membros (user_id, nome, email, papel)
select id, 'Nome da Pessoa 1', email, 'admin'  from auth.users where email = 'pessoa1@exemplo.com';
insert into public.membros (user_id, nome, email, papel)
select id, 'Nome da Pessoa 2', email, 'membro' from auth.users where email = 'pessoa2@exemplo.com';
insert into public.membros (user_id, nome, email, papel)
select id, 'Nome da Pessoa 3', email, 'membro' from auth.users where email = 'pessoa3@exemplo.com';
insert into public.membros (user_id, nome, email, papel)
select id, 'Agente WhatsApp', email, 'robo'   from auth.users where email = 'agente@exemplo.com';
```

## Bloquear, trocar senha, novo usuário

- **Bloquear acesso:** `update public.membros set ativo = false where email = '...';`
- **Trocar senha:** Authentication → Users → (usuário) → *Send password recovery* ou definir nova senha.
- **Novo usuário no futuro:** repita os passos 1 e 2.
