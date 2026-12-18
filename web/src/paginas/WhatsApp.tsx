import { useEffect, useState } from 'react';
import { Cabecalho } from '../componentes/Layout';
import { supabase } from '../lib/supabase';
import { dataHoraBR } from '../lib/formatar';
import type { Sincronizacao } from '../lib/tipos';

export const GRUPO_WHATSAPP = 'TUDO ADM OBRA MS';
const INTERVALO_DIAS = 3;
const TIPO = { whatsapp_web: 'Leitura do WhatsApp Web', whatsapp_exportacao: 'Importação de conversa exportada' };

export function WhatsApp() {
  const [lista, setLista] = useState<Sincronizacao[] | null>(null);
  useEffect(() => {
    supabase.from('sincronizacoes').select('*').order('iniciada_em', { ascending: false }).limit(30)
      .then(({ data }) => setLista((data as Sincronizacao[]) ?? []));
  }, []);

  const ultimaOk = lista?.find((s) => s.status === 'concluida');
  const proxima = ultimaOk ? new Date(new Date(ultimaOk.finalizada_em ?? ultimaOk.iniciada_em).getTime() + INTERVALO_DIAS * 864e5) : null;
  const atrasada = proxima ? proxima < new Date() : true;

  return (
    <>
      <Cabecalho titulo="Integração com WhatsApp" subtitulo={<>Grupo monitorado: <b>{GRUPO_WHATSAPP}</b></>} />
      <div className="grade-kpi">
        <div className="cartao"><div className="kpi-rotulo">Última sincronização</div><div className="kpi-valor" style={{ fontSize: '1.15rem' }}>{ultimaOk ? dataHoraBR(ultimaOk.finalizada_em ?? ultimaOk.iniciada_em) : 'Nunca'}</div></div>
        <div className="cartao"><div className="kpi-rotulo">Próxima leitura</div><div className="kpi-valor" style={{ fontSize: '1.15rem' }}>{proxima ? dataHoraBR(proxima.toISOString()) : '—'}</div>
          <div className="kpi-sub">{atrasada ? 'Pendente: roda quando o computador do agente estiver ligado' : `A cada ${INTERVALO_DIAS} dias`}</div></div>
        <div className="cartao"><div className="kpi-rotulo">Despesas encontradas (última)</div><div className="kpi-valor">{ultimaOk?.despesas_criadas ?? 0}</div><div className="kpi-sub">{ultimaOk ? `${ultimaOk.mensagens_lidas} mensagens lidas` : ''}</div></div>
        <div className="cartao"><div className="kpi-rotulo">Repetidas ignoradas (última)</div><div className="kpi-valor">{ultimaOk?.duplicadas_ignoradas ?? 0}</div></div>
      </div>
      <div className="cartao" style={{ marginBottom: 16 }}>
        <h2 style={{ marginBottom: 8 }}>Como funciona</h2>
        <ol style={{ margin: 0, paddingLeft: 20, color: 'var(--texto-2)' }}>
          <li>Um programa (“agente local”) roda no computador onde o WhatsApp Web está conectado.</li>
          <li>A cada {INTERVALO_DIAS} dias (ou ao ligar o computador, se a leitura estiver atrasada) ele lê somente as mensagens novas do grupo.</li>
          <li>Comprovantes e notas são lidos automaticamente e enviados para <b>Revisão</b>, com a imagem original.</li>
          <li>Nada entra nos totais sem que alguém confirme. Mensagens já lidas nunca são processadas de novo.</li>
        </ol>
      </div>
      <div className="cartao">
        <div className="cartao-titulo"><h2>Histórico de sincronizações</h2></div>
        {!lista ? <div className="vazio">Carregando…</div> : lista.length === 0 ? <div className="vazio"><strong>Nenhuma sincronização ainda</strong>O agente local ainda não foi executado.</div> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Início</th><th>Tipo</th><th>Situação</th><th className="direita">Mensagens</th><th className="direita">Despesas</th><th className="direita">Repetidas</th><th>Detalhes</th></tr></thead>
              <tbody>{lista.map((s) => (
                <tr key={s.id}>
                  <td className="nowrap">{dataHoraBR(s.iniciada_em)}</td>
                  <td>{TIPO[s.tipo]}</td>
                  <td><span className={`etiqueta ${s.status === 'concluida' ? 'sucesso' : s.status === 'erro' ? 'perigo' : 'alerta'}`}>{s.status === 'concluida' ? 'Concluída' : s.status === 'erro' ? 'Erro' : 'Em andamento'}</span></td>
                  <td className="direita num">{s.mensagens_lidas}</td><td className="direita num">{s.despesas_criadas}</td><td className="direita num">{s.duplicadas_ignoradas}</td>
                  <td className="pequeno suave">{s.erro ?? s.detalhes ?? ''}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
