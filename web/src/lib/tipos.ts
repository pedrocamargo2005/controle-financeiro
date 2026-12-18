export type StatusObra = 'em_andamento' | 'pausada' | 'concluida';
export type StatusDespesa = 'pendente_revisao' | 'confirmada' | 'descartada';
export type Origem = 'manual' | 'whatsapp_web' | 'whatsapp_exportacao';

export interface Obra {
  id: string;
  nome: string;
  apelidos: string[];
  status: StatusObra;
  endereco: string | null;
  cliente: string | null;
  responsavel: string | null;
  data_inicio: string | null;
  orcamento: number | null;
  observacoes: string | null;
  created_at: string;
}

export interface Categoria {
  id: string;
  nome: string;
  palavras_chave: string[];
  ativa: boolean;
}

export interface Comprovante {
  id: string;
  despesa_id: string;
  storage_path: string;
  nome_arquivo: string | null;
  mime_type: string | null;
  tamanho_bytes: number | null;
  hash_sha256: string | null;
}

export interface Despesa {
  id: string;
  obra_id: string | null;
  obra_sugerida_id: string | null;
  categoria_id: string | null;
  descricao: string | null;
  valor: number | null;
  data_despesa: string | null;
  fornecedor: string | null;
  forma_pagamento: string | null;
  observacoes: string | null;
  status: StatusDespesa;
  origem: Origem;
  remetente: string | null;
  mensagem_data: string | null;
  mensagem_texto: string | null;
  texto_extraido: string | null;
  dados_extraidos: Record<string, unknown> | null;
  confianca: number | null;
  possivel_duplicata_de: string | null;
  created_at: string;
  updated_at: string;
  confirmada_em: string | null;
  comprovantes?: Comprovante[];
}

export interface Membro {
  user_id: string;
  nome: string;
  email: string;
  papel: 'admin' | 'membro' | 'robo';
  ativo: boolean;
}

export interface Sincronizacao {
  id: string;
  tipo: 'whatsapp_web' | 'whatsapp_exportacao';
  status: 'em_andamento' | 'concluida' | 'erro';
  iniciada_em: string;
  finalizada_em: string | null;
  mensagens_lidas: number;
  despesas_criadas: number;
  duplicadas_ignoradas: number;
  ultima_mensagem_em: string | null;
  detalhes: string | null;
  erro: string | null;
}

export const ROTULO_ORIGEM: Record<Origem, string> = {
  manual: 'Manual',
  whatsapp_web: 'WhatsApp',
  whatsapp_exportacao: 'WhatsApp (exportação)',
};
export const ROTULO_STATUS_OBRA: Record<StatusObra, string> = {
  em_andamento: 'Em andamento',
  pausada: 'Pausada',
  concluida: 'Concluída',
};
export const ROTULO_STATUS_DESPESA: Record<StatusDespesa, string> = {
  pendente_revisao: 'Pendente de revisão',
  confirmada: 'Confirmada',
  descartada: 'Descartada',
};
export const FORMAS_PAGAMENTO = ['PIX', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência', 'Outro'];
