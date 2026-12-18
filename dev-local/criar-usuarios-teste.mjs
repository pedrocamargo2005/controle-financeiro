// Cria contas FICTÍCIAS de teste no mini-Supabase local. Nunca use no Supabase real.
import pg from 'pg';
const URL = 'http://localhost:54321';
const SERVICE = process.env.SERVICE_ROLE_KEY;
const pool = new pg.Pool({ connectionString: 'postgres://postgres:postgres@localhost:5432/obras' });
const contas = [
  { email: 'admin@teste.local', nome: 'Admin Teste', papel: 'admin' },
  { email: 'membro@teste.local', nome: 'Membro Teste', papel: 'membro' },
  { email: 'robo@teste.local', nome: 'Robô WhatsApp', papel: 'robo' },
  { email: 'intruso@teste.local', nome: null, papel: null }, // tem login, mas NÃO é membro
];
for (const c of contas) {
  const r = await fetch(`${URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email: c.email, password: 'senha-teste-123', email_confirm: true }),
  });
  const u = await r.json();
  const id = u.id ?? (await pool.query('select id from auth.users where email=$1', [c.email])).rows[0]?.id;
  if (c.papel) await pool.query('insert into public.membros (user_id, nome, email, papel) values ($1,$2,$3,$4) on conflict do nothing', [id, c.nome, c.email, c.papel]);
  console.log(c.email, id ? 'ok' : JSON.stringify(u));
}
await pool.end();
