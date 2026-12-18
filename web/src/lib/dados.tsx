import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BUCKET, supabase } from './supabase';
import type { Categoria, Despesa, Membro, Obra } from './tipos';

interface EstadoDados {
  obras: Obra[];
  categorias: Categoria[];
  despesas: Despesa[];
  membros: Membro[];
  carregando: boolean;
  erro: string | null;
  recarregar: () => Promise<void>;
  obraPorId: Map<string, Obra>;
  categoriaPorId: Map<string, Categoria>;
  /** posição fixa de cada obra na paleta (ordem de cadastro) */
  indiceObra: Map<string, number>;
}

const Ctx = createContext<EstadoDados | null>(null);
const COLUNAS_DESPESA = '*, comprovantes(id, despesa_id, storage_path, nome_arquivo, mime_type, tamanho_bytes, hash_sha256)';

/** O Supabase devolve no máximo 1000 linhas por consulta: busca em páginas. */
async function buscarTodasDespesas(): Promise<Despesa[]> {
  const todas: Despesa[] = [];
  const PAGINA = 1000;
  for (let ini = 0; ; ini += PAGINA) {
    const { data, error } = await supabase.from('despesas').select(COLUNAS_DESPESA)
      .neq('status', 'descartada')
      .order('data_despesa', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false })
      .range(ini, ini + PAGINA - 1);
    if (error) throw error;
    todas.push(...(data as Despesa[]));
    if (!data || data.length < PAGINA) return todas;
  }
}

export function DadosProvider({ children }: { children: ReactNode }) {
  const [obras, setObras] = useState<Obra[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [despesas, setDespesas] = useState<Despesa[]>([]);
  const [membros, setMembros] = useState<Membro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    try {
      const [o, c, m, d] = await Promise.all([
        supabase.from('obras').select('*').order('created_at').order('nome'),
        supabase.from('categorias').select('*').order('nome'),
        supabase.from('membros').select('*').order('nome'),
        buscarTodasDespesas(),
      ]);
      for (const r of [o, c, m]) if (r.error) throw r.error;
      setObras(o.data as Obra[]);
      setCategorias(c.data as Categoria[]);
      setMembros(m.data as Membro[]);
      setDespesas(d.map((x) => ({ ...x, valor: x.valor == null ? null : Number(x.valor) })));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar os dados');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { recarregar(); }, [recarregar]);

  const valor = useMemo<EstadoDados>(() => ({
    obras, categorias, despesas, membros, carregando, erro, recarregar,
    obraPorId: new Map(obras.map((o) => [o.id, o])),
    categoriaPorId: new Map(categorias.map((c) => [c.id, c])),
    indiceObra: new Map(obras.map((o, i) => [o.id, i])),
  }), [obras, categorias, despesas, membros, carregando, erro, recarregar]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useDados() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useDados fora do DadosProvider');
  return c;
}

// ------------------------------------------------------------------
// Operações
// ------------------------------------------------------------------
export type DadosDespesa = Partial<Omit<Despesa, 'id' | 'created_at' | 'updated_at' | 'comprovantes'>>;

export async function salvarDespesa(dados: DadosDespesa, id?: string) {
  const q = id
    ? supabase.from('despesas').update(dados).eq('id', id).select().single()
    : supabase.from('despesas').insert(dados).select().single();
  const { data, error } = await q;
  if (error) throw new Error(traduzirErro(error.message));
  return data as Despesa;
}

export async function excluirDespesa(d: Despesa) {
  const caminhos = (d.comprovantes ?? []).map((c) => c.storage_path);
  if (caminhos.length) await supabase.storage.from(BUCKET).remove(caminhos);
  const { error } = await supabase.from('despesas').delete().eq('id', d.id);
  if (error) throw new Error(traduzirErro(error.message));
}

export async function possiveisDuplicatas(valor: number, data: string, ignorar?: string) {
  const { data: r, error } = await supabase.rpc('possiveis_duplicatas', { p_valor: valor, p_data: data, p_ignorar: ignorar ?? null });
  if (error) return [];
  return r as Despesa[];
}

async function sha256(arquivo: File) {
  const buf = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const TIPOS_ACEITOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
export const LIMITE_ARQUIVO = 10 * 1024 * 1024;

export async function enviarComprovante(despesaId: string, arquivo: File) {
  if (!TIPOS_ACEITOS.includes(arquivo.type)) throw new Error(`"${arquivo.name}": envie imagem (JPG, PNG, WEBP, HEIC) ou PDF.`);
  if (arquivo.size > LIMITE_ARQUIVO) throw new Error(`"${arquivo.name}" passa de 10 MB.`);
  const hash = await sha256(arquivo);
  const { data: existente } = await supabase.from('comprovantes').select('despesa_id').eq('hash_sha256', hash).maybeSingle();
  if (existente) throw new Error(`"${arquivo.name}" já está anexado a outra despesa (comprovante repetido).`);
  const nomeSeguro = arquivo.name.normalize('NFD').replace(/[^\w.-]+/g, '_').slice(-80);
  const caminho = `${despesaId}/${hash.slice(0, 16)}-${nomeSeguro}`;
  const up = await supabase.storage.from(BUCKET).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
  if (up.error) throw new Error(`Falha ao enviar "${arquivo.name}": ${up.error.message}`);
  const { error } = await supabase.from('comprovantes').insert({
    despesa_id: despesaId, storage_path: caminho, nome_arquivo: arquivo.name,
    mime_type: arquivo.type, tamanho_bytes: arquivo.size, hash_sha256: hash,
  });
  if (error) {
    await supabase.storage.from(BUCKET).remove([caminho]);
    throw new Error(traduzirErro(error.message));
  }
}

export async function removerComprovante(id: string, caminho: string) {
  await supabase.storage.from(BUCKET).remove([caminho]);
  const { error } = await supabase.from('comprovantes').delete().eq('id', id);
  if (error) throw new Error(traduzirErro(error.message));
}

/** Link temporário (10 min) para ver um comprovante do bucket privado */
export async function linkComprovante(caminho: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 600);
  if (error) throw new Error('Não foi possível abrir o comprovante.');
  return data.signedUrl;
}

export async function salvarObra(dados: Partial<Obra>, id?: string) {
  const limpos = { ...dados, apelidos: (dados.apelidos ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean) };
  const { error } = id
    ? await supabase.from('obras').update(limpos).eq('id', id)
    : await supabase.from('obras').insert(limpos);
  if (error) throw new Error(traduzirErro(error.message));
}

export async function excluirObra(id: string) {
  const { error } = await supabase.from('obras').delete().eq('id', id);
  if (error) throw new Error(traduzirErro(error.message));
}

export async function salvarCategoria(dados: Partial<Categoria>, id?: string) {
  const limpos = { ...dados, palavras_chave: (dados.palavras_chave ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean) };
  const { error } = id
    ? await supabase.from('categorias').update(limpos).eq('id', id)
    : await supabase.from('categorias').insert(limpos);
  if (error) throw new Error(traduzirErro(error.message));
}

export function traduzirErro(msg: string) {
  if (msg.includes('despesa_confirmada_completa')) return 'Para confirmar, informe obra, valor e data.';
  if (msg.includes('despesas_obra_id_fkey') || msg.includes('violates foreign key')) return 'Esta obra tem despesas vinculadas e não pode ser excluída. Altere o status para "Concluída".';
  if (msg.includes('duplicate key') && msg.includes('obras_nome')) return 'Já existe uma obra com esse nome.';
  if (msg.includes('duplicate key') && msg.includes('categorias_nome')) return 'Já existe uma categoria com esse nome.';
  if (msg.includes('duplicate key')) return 'Este registro já existe (duplicado).';
  if (msg.includes('row-level security')) return 'Você não tem permissão para esta ação.';
  if (msg.includes('valor_check')) return 'O valor precisa ser maior que zero.';
  return msg;
}
