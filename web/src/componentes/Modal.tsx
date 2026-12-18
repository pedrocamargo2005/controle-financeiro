import { useEffect, type ReactNode } from 'react';
import { IconeFechar } from './Icones';

export function Modal({ titulo, aoFechar, children, rodape, largo }: {
  titulo: ReactNode; aoFechar: () => void; children: ReactNode; rodape?: ReactNode; largo?: boolean;
}) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    window.addEventListener('keydown', tecla);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', tecla); document.body.style.overflow = ''; };
  }, [aoFechar]);
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className={`modal${largo ? ' largo' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-cab">
          <h2>{titulo}</h2>
          <button className="botao icone" onClick={aoFechar} aria-label="Fechar"><IconeFechar /></button>
        </div>
        <div className="modal-corpo">{children}</div>
        {rodape && <div className="modal-rodape">{rodape}</div>}
      </div>
    </div>
  );
}

export function Confirmar({ titulo, mensagem, textoBotao = 'Confirmar', perigo, aoConfirmar, aoFechar }: {
  titulo: string; mensagem: ReactNode; textoBotao?: string; perigo?: boolean; aoConfirmar: () => void; aoFechar: () => void;
}) {
  return (
    <Modal titulo={titulo} aoFechar={aoFechar} rodape={<>
      <button className="botao" onClick={aoFechar}>Cancelar</button>
      <button className={`botao ${perigo ? 'perigo-cheio' : 'primario'}`} onClick={aoConfirmar}>{textoBotao}</button>
    </>}>
      <div>{mensagem}</div>
    </Modal>
  );
}
