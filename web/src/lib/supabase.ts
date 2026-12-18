import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configurado = Boolean(url && chave);

// A chave "anon" é pública por natureza: quem protege os dados são as
// políticas RLS do banco. Senhas e a chave "service_role" NUNCA vêm aqui.
export const supabase = createClient(url ?? 'http://invalido.local', chave ?? 'invalida', {
  auth: { persistSession: true, autoRefreshToken: true },
});

export const BUCKET = 'comprovantes';
