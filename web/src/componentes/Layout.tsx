import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useDados } from '../lib/dados';
import { IconeConfig, IconeLista, IconeObra, IconePainel, IconeRevisao, IconeWhats } from './Icones';

const LINKS = [
  { para: '/', rotulo: 'Painel', icone: <IconePainel />, fim: true },
  { para: '/despesas', rotulo: 'Despesas', icone: <IconeLista /> },
  { para: '/revisao', rotulo: 'Revisão', icone: <IconeRevisao />, contador: true },
  { para: '/obras', rotulo: 'Obras', icone: <IconeObra /> },
  { para: '/whatsapp', rotulo: 'WhatsApp', icone: <IconeWhats /> },
  { para: '/configuracoes', rotulo: 'Ajustes', icone: <IconeConfig /> },
];

export function Layout() {
  const { membro, sair } = useAuth();
  const { despesas } = useDados();
  const pendentes = despesas.filter((d) => d.status === 'pendente_revisao').length;

  const links = LINKS.map((l) => (
    <NavLink key={l.para} to={l.para} end={l.fim} className={({ isActive }) => `nav-link${isActive ? ' ativo' : ''}`}>
      {l.icone}<span>{l.rotulo}</span>
      {l.contador && pendentes > 0 && <span className="nav-contador" aria-label={`${pendentes} pendentes`}>{pendentes}</span>}
    </NavLink>
  ));

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca"><div className="marca-icone"><IconeObra /></div><div>Controle de Obras<small>Financeiro</small></div></div>
        {links}
        <div className="lateral-rodape">
          <div style={{ fontWeight: 600 }}>{membro?.nome}</div>
          <div className="suave pequeno" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{membro?.email}</div>
          <button className="botao pequeno" style={{ marginTop: 10, width: '100%' }} onClick={sair}>Sair</button>
        </div>
      </aside>
      <main className="conteudo"><Outlet /></main>
      <nav className="barra-inferior">{links}</nav>
    </div>
  );
}

export function Cabecalho({ titulo, subtitulo, children }: { titulo: string; subtitulo?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="cabecalho">
      <div><h1>{titulo}</h1>{subtitulo && <p>{subtitulo}</p>}</div>
      {children && <div className="acoes">{children}</div>}
    </div>
  );
}
