import { createClient } from '@supabase/supabase-js';
import { config } from './config.mjs';

let cliente = null;

/** Entra com a conta do agente (perfil "robo"): sujeita às regras RLS. */
export async function conectarSupabase() {
  if (cliente) return cliente;
  cliente = createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { persistSession: false } });
  const { data: sessao, error } = await cliente.auth.signInWithPassword({ email: config.email, password: config.senha });
  if (error) throw new Error(`Não foi possível entrar no Supabase com a conta do agente: ${error.message}`);
  const { data: membro } = await cliente.from('membros').select('papel, ativo').eq('user_id', sessao.user.id).maybeSingle();
  if (!membro?.ativo) throw new Error('A conta do agente não está cadastrada como membro ativo (tabela membros).');
  return cliente;
}

export async function desconectarSupabase() {
  if (cliente) { await cliente.auth.signOut(); cliente = null; }
}
