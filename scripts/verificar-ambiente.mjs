// Checagem estática do ambiente contra o manifesto versionado `config/ambientes.json`.
// Não acessa rede nem lê valores de variáveis: compara só nomes, refs e configuração versionada.
// Cobre os escapes de 01/12/2026: CSP com ref antigo (#116), `.env.example` sem as variáveis
// lidas pelo código, configuração de ensaio marcada "não mesclar" e região das Functions.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@iarna/toml';

// Região AWS do Supabase → código Netlify da mesma cidade. Só as que já usamos ou ensaiamos.
const REGIAO_NETLIFY_POR_AWS = { 'sa-east-1': 'gru', 'us-west-2': 'pdx' };

const REF_SUPABASE = /\b([a-z]{20})\.supabase\.co\b/g;
const VARIAVEL_FFCM = /\bFFCM_[A-Z0-9_]+/g;
const MARCADOR_ENSAIO = /ENSAIO|n[ãa]o mesclar/i;

// Texto de contexto (histórico, especificações, relatórios) pode citar refs antigos, o teste
// desta checagem cita o ref aposentado de propósito, como contraprova, e o retrato do esquema
// de produção (supabase/referencia) registra o que produção tem, inclusive ref antigo.
const FORA_DA_VARREDURA_DE_REFS =
  /^(docs|openspec|supabase\/referencia)\/|\.md$|^config\/ambientes\.json$|^scripts\/test-verificar-ambiente\.mjs$/;
const CODIGO_DE_PRODUCAO =
  /^(netlify\/functions|supabase\/functions|packages)\/.*\.(ts|tsx|mjs|js)$/;
const ARQUIVO_DE_TESTE = /\.test\.|\.pw\./;

function listarArquivosVersionados(raiz) {
  return execFileSync('git', ['ls-files', '-z'], { cwd: raiz, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
}

function lerSeExistir(caminho) {
  return existsSync(caminho) ? readFileSync(caminho, 'utf8') : undefined;
}

function formActionDaCsp(html) {
  const meta = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i);
  if (!meta) return undefined;
  const diretiva = meta[1]
    .split(';')
    .map((parte) => parte.trim())
    .find((parte) => parte.startsWith('form-action '));
  return diretiva ? diretiva.split(/\s+/).slice(1) : [];
}

/**
 * @param {{ raiz: string, arquivos?: string[] }} opcoes
 * @returns {string[]} erros encontrados; vazio quando o ambiente está coerente.
 */
export function verificarAmbiente({ raiz, arquivos = listarArquivosVersionados(raiz) }) {
  const erros = [];
  const ler = (relativo) => lerSeExistir(resolve(raiz, relativo));
  const manifesto = JSON.parse(ler('config/ambientes.json') ?? '{}');
  const ref = manifesto.supabase?.ref;
  if (!ref) return ['config/ambientes.json: falta supabase.ref.'];
  const hostSupabase = `https://${ref}.supabase.co`;
  const refsPermitidos = new Set([ref, ...(manifesto.refsFicticios ?? [])]);
  const aposentados = manifesto.refsAposentados ?? [];

  // 1. Refs do Supabase em código e configuração versionados.
  for (const arquivo of arquivos) {
    if (FORA_DA_VARREDURA_DE_REFS.test(arquivo)) continue;
    const conteudo = ler(arquivo);
    if (conteudo === undefined || conteudo.includes('\0')) continue;
    for (const [, encontrado] of conteudo.matchAll(REF_SUPABASE)) {
      if (!refsPermitidos.has(encontrado)) {
        erros.push(`${arquivo}: ${encontrado}.supabase.co não é o projeto do manifesto (${ref}).`);
      }
    }
    for (const antigo of aposentados) {
      if (conteudo.includes(antigo)) {
        erros.push(`${arquivo}: cita o projeto aposentado ${antigo}; o vigente é ${ref}.`);
      }
    }
  }

  // 2. CSP: o retorno do login Google passa por form-action para o Supabase vigente.
  for (const html of ['web/index.html', 'web/dist/index.html']) {
    const conteudo = ler(html);
    if (conteudo === undefined) continue;
    const formAction = formActionDaCsp(conteudo);
    if (formAction === undefined) erros.push(`${html}: sem <meta> de Content-Security-Policy.`);
    else if (!formAction.includes(hostSupabase)) {
      erros.push(`${html}: form-action da CSP não inclui ${hostSupabase}.`);
    }
  }

  // 3. Variáveis lidas pelo código × manifesto × .env.example (só nomes).
  const lidas = new Set();
  for (const arquivo of arquivos) {
    if (!CODIGO_DE_PRODUCAO.test(arquivo) || ARQUIVO_DE_TESTE.test(arquivo)) continue;
    for (const [nome] of (ler(arquivo) ?? '').matchAll(VARIAVEL_FFCM)) lidas.add(nome);
  }
  const declaradas = new Set(Object.values(manifesto.variaveis ?? {}).flat());
  const exemplo = new Set(
    [...(ler('.env.example') ?? '').matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map(([, nome]) => nome),
  );
  for (const nome of lidas) {
    if (!declaradas.has(nome))
      erros.push(`config/ambientes.json: ${nome} é lida pelo código e não está declarada.`);
    if (!exemplo.has(nome)) erros.push(`.env.example: falta ${nome}, lida pelo código.`);
  }
  for (const nome of declaradas) {
    if (!lidas.has(nome))
      erros.push(`config/ambientes.json: ${nome} está declarada e ninguém a lê.`);
  }
  for (const nome of exemplo) {
    if (!lidas.has(nome)) erros.push(`.env.example: ${nome} não é lida pelo código.`);
  }

  // 4. Configuração de ensaio não entra no main; região das Functions acompanha o Supabase.
  for (const toml of ['netlify.toml', 'supabase/config.toml']) {
    if (MARCADOR_ENSAIO.test(ler(toml) ?? '')) {
      erros.push(`${toml}: contém marcador de ensaio ("ENSAIO" ou "não mesclar").`);
    }
  }
  const regiaoEsperada = REGIAO_NETLIFY_POR_AWS[manifesto.supabase?.regiao];
  if (!regiaoEsperada) {
    erros.push(
      `config/ambientes.json: região ${manifesto.supabase?.regiao} sem correspondência Netlify conhecida.`,
    );
  } else if (manifesto.netlify?.regiaoFunctions !== regiaoEsperada) {
    erros.push(
      `config/ambientes.json: netlify.regiaoFunctions deve ser ${regiaoEsperada} para ${manifesto.supabase.regiao}.`,
    );
  }
  const netlify = ler('netlify.toml');
  if (netlify !== undefined) {
    const regiao = parse(netlify).functions?.['*']?.region;
    if (regiao !== manifesto.netlify?.regiaoFunctions) {
      erros.push(
        `netlify.toml: [functions."*"] region é ${regiao ?? 'ausente'}; o manifesto pede ${manifesto.netlify?.regiaoFunctions}.`,
      );
    }
  }

  return erros;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const erros = verificarAmbiente({ raiz: process.cwd() });
  if (erros.length > 0) {
    console.error(`verificar:ambiente encontrou ${erros.length} problema(s):`);
    for (const erro of erros) console.error(`- ${erro}`);
    process.exit(1);
  }
  console.log('Ambiente coerente com config/ambientes.json (refs, CSP, variáveis e região).');
}
