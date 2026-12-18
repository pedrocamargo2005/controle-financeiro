import { useState } from 'react';
import { useLinks, Visualizador } from '../componentes/Comprovantes';
import { FormularioDespesa } from '../componentes/FormDespesa';
import { IconePdf } from '../componentes/Icones';
import { Cabecalho } from '../componentes/Layout';
import { useDados } from '../lib/dados';
import { dataHoraBR, moeda } from '../lib/formatar';
import { ROTULO_ORIGEM, type Comprovante, type Despesa } from '../lib/tipos';

const POR_PAGINA = 10;

function ItemRevisao({ despesa, numero }: { despesa: Despesa; numero: number }) {
  const { despesas } = useDados();
  const comps = despesa.comprovantes ?? [];
  const links = useLinks(comps);
  const [aberto, setAberto] = useState<Comprovante | null>(null);
  const [verTexto, setVerTexto] = useState(false);
  const principal = comps[0];
  const duplicataDe = despesa.possivel_duplicata_de ? despesas.find((d) => d.id === despesa.possivel_duplicata_de) : null;
  const motivos = (despesa.dados_extraidos?.motivos as string[] | undefined) ?? [];

  return (
    <div className="cartao">
      <div className="cartao-titulo">
        <h3>#{numero} · {despesa.remetente ?? 'Remetente desconhecido'} <span className="suave" style={{ fontWeight: 400 }}>· {dataHoraBR(despesa.mensagem_data ?? despesa.created_at)}</span></h3>
        <div className="acoes">
          <span className="etiqueta">{ROTULO_ORIGEM[despesa.origem]}</span>
          {despesa.confianca != null && (
            <span className={`etiqueta ${despesa.confianca >= 0.75 ? 'sucesso' : 'alerta'}`} title="Confiança da leitura automática">
              Leitura {despesa.confianca >= 0.75 ? 'confiável' : 'incerta'} ({Math.round(despesa.confianca * 100)}%)
            </span>
          )}
        </div>
      </div>
      {duplicataDe && (
        <div className="aviso alerta">Possível duplicidade com “{duplicataDe.descricao || duplicataDe.fornecedor || 'despesa'}” de {moeda(duplicataDe.valor)}. Confira antes de confirmar.</div>
      )}
      <div className="revisao-item">
        <div>
          {!principal ? <div className="aviso info" style={{ marginBottom: 12 }}>Mensagem de texto, sem comprovante anexado.</div> : (
          <div className="revisao-imagem">
            {principal.mime_type === 'application/pdf'
                ? <button className="botao" onClick={() => links[principal.id] && setAberto(principal)}><IconePdf /> Abrir PDF</button>
                : links[principal.id] ? <img src={links[principal.id]} alt="Comprovante enviado no WhatsApp" onClick={() => setAberto(principal)} /> : <span className="suave">Carregando…</span>}
          </div>)}
          {comps.length > 1 && <p className="pequeno suave">+{comps.length - 1} arquivo(s) — veja no formulário ao lado.</p>}
          {despesa.mensagem_texto && <><p className="pequeno suave" style={{ margin: principal ? '12px 0 4px' : '0 0 4px' }}>Mensagem original</p><div className="mensagem-original">{despesa.mensagem_texto}</div></>}
          {motivos.length > 0 && <p className="pequeno suave">Por que foi identificada como despesa: {motivos.join('; ')}.</p>}
          {despesa.texto_extraido && (
            <>
              <button className="botao pequeno" onClick={() => setVerTexto(!verTexto)}>{verTexto ? 'Ocultar' : 'Ver'} texto lido do comprovante</button>
              {verTexto && <div className="mensagem-original" style={{ marginTop: 8, maxHeight: 240, overflow: 'auto' }}>{despesa.texto_extraido}</div>}
            </>
          )}
        </div>
        <FormularioDespesa despesa={despesa} modo="revisao" aoConcluir={() => {}} />
      </div>
      {aberto && links[aberto.id] && <Visualizador comprovante={aberto} link={links[aberto.id]} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

export function Revisao() {
  const { despesas, obras, carregando } = useDados();
  const [filtro, setFiltro] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);

  // Ordem cronológica da mensagem (mais antigas primeiro)
  const pendentes = despesas
    .filter((d) => d.status === 'pendente_revisao')
    .filter((d) => !filtro || (filtro === 'sem' ? !d.obra_id && !d.obra_sugerida_id : (d.obra_id ?? d.obra_sugerida_id) === filtro))
    .sort((a, b) => (a.mensagem_data ?? a.created_at).localeCompare(b.mensagem_data ?? b.created_at));

  if (carregando) return <div className="carregando">Carregando…</div>;

  return (
    <>
      <Cabecalho titulo="Revisão de despesas"
        subtitulo="Despesas identificadas no WhatsApp (ou lançadas incompletas). Nada aqui entra nos totais até ser confirmado." />
      <div className="filtros">
        <div className="campo">
          <label htmlFor="r-obra">Mostrar</label>
          <select id="r-obra" value={filtro} onChange={(e) => { setFiltro(e.target.value); setLimite(POR_PAGINA); }}>
            <option value="">Todas as pendentes</option>
            {obras.map((o) => <option key={o.id} value={o.id}>Sugeridas para {o.nome}</option>)}
            <option value="sem">Sem obra identificada</option>
          </select>
        </div>
      </div>
      {pendentes.length === 0 ? (
        <div className="cartao vazio"><strong>Nenhuma despesa aguardando revisão</strong>Quando o agente do WhatsApp encontrar comprovantes, eles aparecem aqui.</div>
      ) : (
        <div className="lista-revisao">
          <p className="suave" style={{ margin: 0 }}>{pendentes.length} item(ns) para conferir.</p>
          {pendentes.slice(0, limite).map((d, i) => <ItemRevisao key={d.id} despesa={d} numero={i + 1} />)}
          {pendentes.length > limite && <button className="botao" onClick={() => setLimite(limite + POR_PAGINA)}>Mostrar mais ({pendentes.length - limite} restantes)</button>}
        </div>
      )}
    </>
  );
}
