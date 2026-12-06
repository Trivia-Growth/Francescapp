/** Variáveis de assinatura das regras `/api/*` no site de produção da Netlify (design E9).
 *
 * Cada regra assinada do `netlify.toml` lê uma variável `NETLIFY_ASSINATURA_PREFIXO_*` (Runtime,
 * só production, secreta), derivada do segredo mestre por função + prefixo (`/api/<grupo>`); as
 * regras do mesmo par compartilham a variável. O volume dessas variáveis é limitado: em
 * 05/12/2026 a criação do deploy de produção falhou com 500 com 356 delas e voltou a funcionar
 * com 211. Por isso a release também lista as órfãs para apagar.
 *
 * Órfã = variável `NETLIFY_ASSINATURA_ROTA_*` (chave antiga, por rota) ou `…PREFIXO_*` sem regra
 * no `netlify.toml` deste checkout E sem regra no `netlify.toml` do deploy publicado (o site no
 * ar ainda usa as dele até a troca).
 *
 * Uso (só nomes são impressos, nunca valores):
 *   NETLIFY_AUTH_TOKEN=… NETLIFY_SITE_ID=… pnpm run netlify:assinaturas
 *       lista faltantes, órfãs e o total previsto; sai com 1 se passar do teto
 *   … -- --criar          cria as faltantes (exige FFCM_PROXY_ASSINATURA_MESTRA)
 *   … -- --apagar-orfas   apaga as órfãs (operação remota: só com autorização)
 *
 * Virada de regra por rota para regra por prefixo (06/12/2026). Cada passo remoto exige a
 * autorização do solicitante; a ordem é o que garante que nenhum pedido fique sem chave válida.
 *   1. Publicar as cinco Edge Functions que recebem rewrite (`api`, `auth`, `transcricao`,
 *      `exportacoes`, `agenda-google`) com a `conferirAssinaturaProxy` que aceita as duas chaves. O site no ar segue com as regras
 *      por rota e continua passando.
 *   2. `-- --criar` com o checkout desta mudança: cria as ~42 `…PREFIXO_*`. Nenhuma órfã ainda,
 *      porque as `…ROTA_*` estão no `netlify.toml` publicado. Total ≈ 242, abaixo do teto.
 *   3. Publicar o site com o `netlify.toml` por prefixo. Sondas: `/` 200; 401 nas rotas que
 *      exigem sessão; 404 em `/api/<prefixo-curinga>/inexistente` (resposta da Edge).
 *   4. `-- --apagar-orfas`: as ~200 `…ROTA_*` viram órfãs e saem. Total ≈ 42.
 *   5. PR seguinte: a Edge deixa de aceitar a chave por rota (`derivarSegredoDaRegra`) e é
 *      publicada de novo.
 * Reversão:
 *   - Antes do passo 4: restaurar a publicação anterior da Netlify (as `…ROTA_*` ainda existem e
 *     a Edge ainda as aceita). As `…PREFIXO_*` ficam e somem como órfãs depois.
 *   - Depois do passo 4: no checkout anterior a esta mudança, `-- --criar` recria as `…ROTA_*`
 *     com o mesmo segredo mestre; depois restaurar a publicação anterior da Netlify.
 *   - Depois do passo 5: primeiro reverter o PR do passo 5, publicar as cinco Edge Functions e
 *     conferir que aceitam a chave por rota; só então recriar as `…ROTA_*` e restaurar o site.
 *     Na ordem inversa, o site por rota chega a uma Edge que só aceita prefixo e responde 404.
 *   - Reverter a Edge (passo 1) só é seguro enquanto o site no ar usar regras por rota.
 *   - Não publicar o site enquanto `--apagar-orfas` roda; o script aborta se o deploy publicado
 *     mudar entre a conferência e a remoção. */

import { readFileSync } from 'node:fs';
import {
  regrasNetlify,
  variavelAssinaturaDoPrefixo,
} from '../netlify/functions/_shared/encaminhamento-api.ts';
import { derivarSegredoDoPrefixo } from '../supabase/functions/_shared/edge/assinatura-proxy.ts';

/** Folga abaixo do volume que já falhou (356); conferido também em `encaminhamento-api.test.ts`. */
export const tetoVariaveisAssinatura = 300;
/** Chaves antigas por rota (`ROTA_`) e as atuais por prefixo (`PREFIXO_`). */
const daAssinatura = /^NETLIFY_ASSINATURA_(?:ROTA|PREFIXO)_/;
const api = 'https://api.netlify.com/api/v1';

export function assinadasDoToml(conteudo: string): Set<string> {
  return new Set(
    // Aspas duplas ou simples: o toml publicado pode ter sido escrito à mão numa reversão.
    [...conteudo.matchAll(/^\s*signed\s*=\s*(["'])([A-Z0-9_]+)\1/gm)].map((m) => m[2] ?? ''),
  );
}

/** Faltantes e órfãs a partir dos nomes: puro, para a release e para o teste. */
export function planejar(
  existentes: readonly string[],
  necessarias: ReadonlySet<string>,
  publicadas: ReadonlySet<string>,
) {
  const daRota = existentes.filter((chave) => daAssinatura.test(chave));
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

  const regras = new Map(
    regrasNetlify().map((regra) => [
      variavelAssinaturaDoPrefixo(regra.funcao, regra.prefixo),
      regra,
    ]),
  );
  const doCheckout = assinadasDoToml(
    readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8'),
  );
  for (const chave of regras.keys())
    if (!doCheckout.has(chave))
      throw new Error('netlify.toml divergente: rode encaminhamento:gerar.');

  const consulta = `/accounts/${conta}/env?site_id=${site}`;
  const existentes = ((await (await pedir(consulta)).json()) as { key: string }[]).map(
    (v) => v.key,
  );
  const { atuais, faltantes, orfas } = planejar(existentes, new Set(regras.keys()), publicadas);
  const apagar = process.argv.includes('--apagar-orfas');
  const previsto = atuais + faltantes.length - (apagar ? orfas.length : 0);

  console.log(`deploy publicado: ${publicado ?? '(nenhum)'} (${publicadas.size} regras assinadas)`);
  console.log(
    `variáveis de assinatura: ${atuais}; faltantes: ${faltantes.length}; órfãs: ${orfas.length}`,
  );
  for (const chave of faltantes)
    console.log(`  faltante ${chave} ${regras.get(chave)?.funcao} ${regras.get(chave)?.prefixo}`);
  for (const chave of orfas) console.log(`  órfã     ${chave}`);
  console.log(`total previsto: ${previsto} (teto ${tetoVariaveisAssinatura})`);

  if (process.argv.includes('--criar') && faltantes.length) {
    const mestra = process.env.FFCM_PROXY_ASSINATURA_MESTRA ?? '';
    if (mestra.length < 32) throw new Error('FFCM_PROXY_ASSINATURA_MESTRA ausente.');
    const corpo = await Promise.all(
      faltantes.map(async (chave) => {
        const regra = regras.get(chave);
        if (!regra) throw new Error(`Sem regra para ${chave}.`);
        return {
          key: chave,
          scopes: ['runtime'],
          is_secret: true,
          values: [
            {
              context: 'production',
              value: await derivarSegredoDoPrefixo(mestra, regra.funcao, regra.prefixo),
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
    // Uma publicação entre a leitura acima e a remoção pode ter passado a usar uma "órfã".
    const agora = (await (await pedir(`/sites/${site}`)).json()) as typeof dadosSite;
    if (agora.published_deploy?.id !== publicado)
      throw new Error('O deploy publicado mudou durante a conferência: rode de novo.');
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
