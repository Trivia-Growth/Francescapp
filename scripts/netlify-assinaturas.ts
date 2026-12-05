/** Variáveis de assinatura das regras `/api/*` no site de produção da Netlify (design E9).
 *
 * Cada regra assinada do `netlify.toml` lê uma variável `NETLIFY_ASSINATURA_ROTA_*` (Runtime,
 * só production, secreta), derivada do segredo mestre. O volume dessas variáveis é limitado:
 * em 05/12/2026 a criação do deploy de produção falhou com 500 com 356 delas e voltou a
 * funcionar com 211. Por isso a release também lista as órfãs para apagar.
 *
 * Órfã = variável de assinatura sem regra no `netlify.toml` deste checkout E sem regra no
 * `netlify.toml` do deploy publicado (o site no ar ainda usa as dele até a troca).
 *
 * Uso (só nomes são impressos, nunca valores):
 *   NETLIFY_AUTH_TOKEN=… NETLIFY_SITE_ID=… pnpm run netlify:assinaturas
 *       lista faltantes, órfãs e o total previsto; sai com 1 se passar do teto
 *   … -- --criar          cria as faltantes (exige FFCM_PROXY_ASSINATURA_MESTRA)
 *   … -- --apagar-orfas   apaga as órfãs (operação remota: só com autorização)
 */

import { readFileSync } from 'node:fs';
import {
  funcaoPublicada,
  rotasComRegraNetlify,
  variavelAssinaturaDaRegra,
} from '../netlify/functions/_shared/encaminhamento-api.ts';
import { derivarSegredoDaRegra } from '../supabase/functions/_shared/edge/assinatura-proxy.ts';

/** Folga abaixo do volume que já falhou (356); conferido também em `encaminhamento-api.test.ts`. */
export const tetoVariaveisAssinatura = 300;
const prefixo = 'NETLIFY_ASSINATURA_ROTA_';
const api = 'https://api.netlify.com/api/v1';

export function assinadasDoToml(conteudo: string): Set<string> {
  return new Set(
    [...conteudo.matchAll(/^\s*signed\s*=\s*"([A-Z0-9_]+)"/gm)].map((m) => m[1] ?? ''),
  );
}

/** Faltantes e órfãs a partir dos nomes: puro, para a release e para o teste. */
export function planejar(
  existentes: readonly string[],
  necessarias: ReadonlySet<string>,
  publicadas: ReadonlySet<string>,
) {
  const daRota = existentes.filter((chave) => chave.startsWith(prefixo));
  const presentes = new Set(daRota);
  const faltantes = [...necessarias].filter((chave) => !presentes.has(chave)).sort();
  const orfas = daRota.filter((chave) => !necessarias.has(chave) && !publicadas.has(chave)).sort();
  return { atuais: daRota.length, faltantes, orfas };
}

async function principal() {
  const token = process.env.NETLIFY_AUTH_TOKEN ?? '';
  const site = process.env.NETLIFY_SITE_ID ?? '';
  if (!token || !site) throw new Error('Defina NETLIFY_AUTH_TOKEN e NETLIFY_SITE_ID.');
  const cabecalhos = { Authorization: `Bearer ${token}` };
  const pedir = async (caminho: string, init: RequestInit = {}) => {
    const resposta = await fetch(`${api}${caminho}`, {
      ...init,
      headers: { ...cabecalhos, ...init.headers },
    });
    if (!resposta.ok)
      throw new Error(`${init.method ?? 'GET'} ${caminho.split('?')[0]}: ${resposta.status}`);
    return resposta;
  };

  const dadosSite = (await (await pedir(`/sites/${site}`)).json()) as {
    account_id: string;
    published_deploy?: { id: string } | null;
  };
  const conta = dadosSite.account_id;
  const publicado = dadosSite.published_deploy?.id;
  // O config que o CLI envia com o deploy fica servido como `/netlify.toml` do deploy.
  const tomlPublicado = publicado
    ? await (
        await pedir(`/deploys/${publicado}/files/netlify.toml`, {
          headers: { 'Content-Type': 'application/vnd.bitballoon.v1.raw' },
        })
      ).text()
    : '';
  const publicadas = assinadasDoToml(tomlPublicado);
  if (publicado && publicadas.size === 0)
    throw new Error(
      'netlify.toml do deploy publicado sem regras assinadas: conferir antes de apagar.',
    );

  const rotas = new Map(
    rotasComRegraNetlify().map((rota) => [variavelAssinaturaDaRegra(rota), rota]),
  );
  const doCheckout = assinadasDoToml(
    readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8'),
  );
  for (const chave of rotas.keys())
    if (!doCheckout.has(chave))
      throw new Error('netlify.toml divergente: rode encaminhamento:gerar.');

  const consulta = `/accounts/${conta}/env?site_id=${site}`;
  const existentes = ((await (await pedir(consulta)).json()) as { key: string }[]).map(
    (v) => v.key,
  );
  const { atuais, faltantes, orfas } = planejar(existentes, new Set(rotas.keys()), publicadas);
  const apagar = process.argv.includes('--apagar-orfas');
  const previsto = atuais + faltantes.length - (apagar ? orfas.length : 0);

  console.log(`deploy publicado: ${publicado ?? '(nenhum)'} (${publicadas.size} regras assinadas)`);
  console.log(
    `variáveis de assinatura: ${atuais}; faltantes: ${faltantes.length}; órfãs: ${orfas.length}`,
  );
  for (const chave of faltantes) console.log(`  faltante ${chave} ${rotas.get(chave)?.padrao}`);
  for (const chave of orfas) console.log(`  órfã     ${chave}`);
  console.log(`total previsto: ${previsto} (teto ${tetoVariaveisAssinatura})`);

  if (process.argv.includes('--criar') && faltantes.length) {
    const mestra = process.env.FFCM_PROXY_ASSINATURA_MESTRA ?? '';
    if (mestra.length < 32) throw new Error('FFCM_PROXY_ASSINATURA_MESTRA ausente.');
    const corpo = await Promise.all(
      faltantes.map(async (chave) => {
        const rota = rotas.get(chave);
        if (!rota) throw new Error(`Sem rota para ${chave}.`);
        return {
          key: chave,
          scopes: ['runtime'],
          is_secret: true,
          values: [
            {
              context: 'production',
              value: await derivarSegredoDaRegra(mestra, funcaoPublicada(rota), rota.padrao),
            },
          ],
        };
      }),
    );
    await pedir(consulta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    console.log(`criadas: ${faltantes.length}`);
  }
  if (apagar) {
    for (const chave of orfas)
      await pedir(`/accounts/${conta}/env/${chave}?site_id=${site}`, { method: 'DELETE' });
    console.log(`apagadas: ${orfas.length}`);
  }
  if (previsto > tetoVariaveisAssinatura) {
    console.error('Acima do teto de variáveis de assinatura: apague as órfãs ou reduza as regras.');
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await principal();
