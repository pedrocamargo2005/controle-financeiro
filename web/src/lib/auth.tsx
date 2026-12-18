import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { Membro } from './tipos';

interface EstadoAuth {
  sessao: Session | null;
  membro: Membro | null;
  carregando: boolean;
  entrar: (email: string, senha: string) => Promise<string | null>;
  sair: () => Promise<void>;
}

const Ctx = createContext<EstadoAuth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [membro, setMembro] = useState<Membro | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session);
      if (!data.session) setCarregando(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Carrega o cadastro de membro (quem não é membro ativo não acessa nada)
  useEffect(() => {
    if (!sessao) { setMembro(null); return; }
    let ativo = true;
    setCarregando(true);
    supabase.from('membros').select('*').eq('user_id', sessao.user.id).maybeSingle()
      .then(({ data }) => { if (ativo) { setMembro((data as Membro) ?? null); setCarregando(false); } });
    return () => { ativo = false; };
  }, [sessao?.user.id]);

  const entrar = async (email: string, senha: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (!error) return null;
    if (error.message.toLowerCase().includes('invalid')) return 'E-mail ou senha incorretos.';
    return 'Não foi possível entrar. Tente novamente em instantes.';
  };
  const sair = async () => { await supabase.auth.signOut(); };

  return <Ctx.Provider value={{ sessao, membro, carregando, entrar, sair }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
}
