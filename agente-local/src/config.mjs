// Configuração do agente. Credenciais ficam SOMENTE no arquivo .env desta
// pasta, no computador do agente (o .env está no .gitignore).
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(RAIZ, '.env'), quiet: true });

const obrigatorio = (nome) => {
  const v = process.env[nome];
  if (!v) throw new Error(`Configuração ausente: ${nome}. Copie .env.example para .env e preencha.`);
  return v;
};

export const config = {
  get supabaseUrl() { return obrigatorio('SUPABASE_URL'); },
  get supabaseAnonKey() { return obrigatorio('SUPABASE_ANON_KEY'); },
  get email() { return obrigatorio('AGENTE_EMAIL'); },
  get senha() {
    const s = obrigatorio('AGENTE_SENHA');
    if (s === 'COLOQUE_A_SENHA_AQUI') throw new Error('A senha do robô ainda não foi colocada. Abra o arquivo 2-COLOCAR-SENHA-DO-ROBO.');
    return s;
  },
  // Nome EXATO do grupo (maiúsculas e espaços respeitados)
  grupo: process.env.GRUPO_WHATSAPP || 'TUDO ADM OBRA MS',
  intervaloDias: Number(process.env.INTERVALO_DIAS || 3),
  // Na primeira leitura pelo WhatsApp Web, até quantos dias para trás buscar
  diasPrimeiraLeitura: Number(process.env.DIAS_PRIMEIRA_LEITURA || 30),
  pastaPerfil: path.resolve(RAIZ, process.env.PASTA_PERFIL || 'perfil-whatsapp'),
  pastaDados: path.resolve(RAIZ, 'dados'),
  // "chrome" usa o Google Chrome instalado; "chromium" usa o do Playwright
  navegador: process.env.NAVEGADOR || 'chrome',
};
