import { useState } from 'react';
import { Cabecalho } from '../componentes/Layout';
import { Modal } from '../componentes/Modal';
import { useToast } from '../componentes/Toast';
import { useAuth } from '../lib/auth';
import { salvarCategoria, useDados } from '../lib/dados';
import type { Categoria } from '../lib/tipos';

const PAPEL = { admin: 'Administrador', membro: 'Membro', robo: 'Agente WhatsApp' };

export function Configuracoes() {
  const { categorias, membros, despesas } = useDados();
  const { sair, membro } = useAuth();
  const [aba, setAba] = useState<'categorias' | 'usuarios'>('categorias');
  const [editando, setEditando] = useState<Categoria | null | undefined>(undefined);
  const usos = (id: string) => despesas.filter((d) => d.categoria_id === id).length;

  return (
    <>
      <Cabecalho titulo="Ajustes" subtitulo={`Conectado como ${membro?.nome ?? ''}`}>
        <button className="botao" onClick={sair}>Sair do sistema</button>
      </Cabecalho>
      <div className="abas">
        <button className={`aba${aba === 'categorias' ? ' ativa' : ''}`} onClick={() => setAba('categorias')}>Categorias</button>
        <button className={`aba${aba === 'usuarios' ? ' ativa' : ''}`} onClick={() => setAba('usuarios')}>Usuários</button>
      </div>
      {aba === 'categorias' ? (
        <div className="cartao">
          <div className="cartao-titulo"><h2>Categorias de despesa</h2><button className="botao primario pequeno" onClick={() => setEditando(null)}>Nova categoria</button></div>
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nome</th><th>Palavras para reconhecimento automático</th><th className="direita">Despesas</th><th></th></tr></thead>
              <tbody>{categorias.map((c) => (
                <tr key={c.id}>
                  <td>{c.nome} {!c.ativa && <span className="etiqueta">Inativa</span>}</td>
                  <td className="pequeno suave">{c.palavras_chave.join(', ') || '—'}</td>
                  <td className="direita num">{usos(c.id)}</td>
                  <td><button className="botao pequeno" onClick={() => setEditando(c)}>Editar</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="cartao">
          <div className="cartao-titulo"><h2>Usuários com acesso</h2></div>
          <table className="tabela">
            <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th></tr></thead>
            <tbody>{membros.map((m) => (
              <tr key={m.user_id}><td>{m.nome}</td><td>{m.email}</td><td>{PAPEL[m.papel]}</td>
                <td><span className={`etiqueta ${m.ativo ? 'sucesso' : ''}`}>{m.ativo ? 'Ativo' : 'Bloqueado'}</span></td></tr>
            ))}</tbody>
          </table>
          <p className="suave pequeno">Novos usuários são criados pelo administrador no painel do Supabase (veja docs/USUARIOS.md). Por segurança, não é possível criar contas pelo site.</p>
        </div>
      )}
      {editando !== undefined && <ModalCategoria categoria={editando} aoFechar={() => setEditando(undefined)} />}
    </>
  );
}

function ModalCategoria({ categoria, aoFechar }: { categoria: Categoria | null; aoFechar: () => void }) {
  const { recarregar } = useDados();
  const toast = useToast();
  const [nome, setNome] = useState(categoria?.nome ?? '');
  const [palavras, setPalavras] = useState((categoria?.palavras_chave ?? []).join(', '));
  const [ativa, setAtiva] = useState(categoria?.ativa ?? true);
  const [erro, setErro] = useState<string | null>(null);
  const salvar = async () => {
    if (!nome.trim()) return setErro('Informe o nome.');
    try { await salvarCategoria({ nome: nome.trim(), palavras_chave: palavras.split(','), ativa }, categoria?.id); await recarregar(); toast('Categoria salva.'); aoFechar(); }
    catch (e) { setErro((e as Error).message); }
  };
  return (
    <Modal titulo={categoria ? 'Editar categoria' : 'Nova categoria'} aoFechar={aoFechar}
      rodape={<><button className="botao" onClick={aoFechar}>Cancelar</button><button className="botao primario" onClick={salvar}>Salvar</button></>}>
      {erro && <div className="aviso perigo">{erro}</div>}
      <div className="form-grade">
        <div className="campo inteiro"><label htmlFor="c-nome">Nome</label><input id="c-nome" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
        <div className="campo inteiro"><label htmlFor="c-pal">Palavras-chave (separadas por vírgula)</label><textarea id="c-pal" value={palavras} onChange={(e) => setPalavras(e.target.value)} />
          <span className="ajuda">Ajudam o agente a sugerir a categoria ao ler um comprovante.</span></div>
        <label className="inteiro" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} /> Categoria ativa</label>
      </div>
    </Modal>
  );
}
