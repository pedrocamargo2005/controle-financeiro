import { useState } from 'react';
import { IconeObra } from '../componentes/Icones';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { configurado } from '../lib/supabase';

export function Login() {
  const { sessao, membro, carregando, entrar, sair } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (sessao && membro) return <Navigate to="/" replace />;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setErro(await entrar(email, senha));
    setEnviando(false);
  };

  return (
    <div className="login-fundo">
      <div className="cartao login-cartao">
        <div className="marca"><div className="marca-icone"><IconeObra /></div><div>Controle de Obras<small>Financeiro</small></div></div>
        {!configurado && <div className="aviso perigo">Sistema sem configuração do banco de dados (variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY).</div>}
        {sessao && !membro && !carregando ? (
          <>
            <div className="aviso alerta">Sua conta ({sessao.user.email}) não tem acesso liberado a este sistema. Fale com o administrador.</div>
            <button className="botao" onClick={sair}>Sair</button>
          </>
        ) : (
          <form onSubmit={enviar} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2>Entrar</h2>
            {erro && <div className="aviso perigo" role="alert">{erro}</div>}
            <div className="campo">
              <label htmlFor="email">E-mail</label>
              <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="senha">Senha</label>
              <input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
            </div>
            <button className="botao primario" disabled={enviando || carregando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
            <p className="suave pequeno" style={{ margin: 0 }}>Acesso restrito. Contas são criadas pelo administrador.</p>
          </form>
        )}
      </div>
    </div>
  );
}
