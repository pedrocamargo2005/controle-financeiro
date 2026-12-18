import { useEffect, useState } from 'react';
import { linkComprovante } from '../lib/dados';
import type { Comprovante } from '../lib/tipos';
import { IconePdf } from './Icones';
import { Modal } from './Modal';

const ehPdf = (c: Comprovante) => c.mime_type === 'application/pdf' || c.storage_path.toLowerCase().endsWith('.pdf');

/** Carrega links temporários para os comprovantes (bucket privado) */
export function useLinks(comprovantes: Comprovante[]) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const chave = comprovantes.map((c) => c.id).join(',');
  useEffect(() => {
    let ativo = true;
    Promise.all(comprovantes.map(async (c) => [c.id, await linkComprovante(c.storage_path).catch(() => '')] as const))
      .then((pares) => ativo && setLinks(Object.fromEntries(pares)));
    return () => { ativo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  return links;
}

export function Visualizador({ comprovante, link, aoFechar }: { comprovante: Comprovante; link: string; aoFechar: () => void }) {
  return (
    <Modal titulo={comprovante.nome_arquivo ?? 'Comprovante'} aoFechar={aoFechar} largo
      rodape={<a className="botao" href={link} target="_blank" rel="noreferrer">Abrir em nova aba</a>}>
      {ehPdf(comprovante)
        ? <iframe className="visualizador-pdf" src={link} title="Comprovante em PDF" />
        : <img className="visualizador" src={link} alt="Comprovante" />}
    </Modal>
  );
}

export function Miniaturas({ comprovantes, aoRemover }: { comprovantes: Comprovante[]; aoRemover?: (c: Comprovante) => void }) {
  const links = useLinks(comprovantes);
  const [aberto, setAberto] = useState<Comprovante | null>(null);
  if (!comprovantes.length) return null;
  return (
    <>
      <div className="miniaturas">
        {comprovantes.map((c) => (
          <div key={c.id} className="miniatura" role="button" tabIndex={0} title={c.nome_arquivo ?? ''}
            onClick={() => links[c.id] && setAberto(c)} onKeyDown={(e) => e.key === 'Enter' && links[c.id] && setAberto(c)}>
            {ehPdf(c) ? <IconePdf /> : links[c.id] ? <img src={links[c.id]} alt="Comprovante" loading="lazy" /> : <span className="pequeno suave">…</span>}
            {aoRemover && <button type="button" className="remover" aria-label="Remover comprovante" onClick={(e) => { e.stopPropagation(); aoRemover(c); }}>×</button>}
          </div>
        ))}
      </div>
      {aberto && <Visualizador comprovante={aberto} link={links[aberto.id]} aoFechar={() => setAberto(null)} />}
    </>
  );
}

/** Botão para tabelas: abre o comprovante (ou a lista, se houver vários) */
export function BotaoComprovante({ comprovantes }: { comprovantes: Comprovante[] }) {
  const [aberto, setAberto] = useState<{ c: Comprovante; link: string } | null>(null);
  const [lista, setLista] = useState(false);
  if (!comprovantes.length) return <span className="suave pequeno">—</span>;
  const abrir = async () => {
    if (comprovantes.length > 1) return setLista(true);
    const c = comprovantes[0];
    setAberto({ c, link: await linkComprovante(c.storage_path) });
  };
  return (
    <>
      <button className="botao pequeno" onClick={abrir} title="Ver comprovante">📎 {comprovantes.length > 1 ? comprovantes.length : 'Ver'}</button>
      {aberto && <Visualizador comprovante={aberto.c} link={aberto.link} aoFechar={() => setAberto(null)} />}
      {lista && <Modal titulo="Comprovantes" aoFechar={() => setLista(false)}><Miniaturas comprovantes={comprovantes} /></Modal>}
    </>
  );
}
