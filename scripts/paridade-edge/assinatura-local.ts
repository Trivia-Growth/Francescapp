import { tabelaEncaminhamentoApi } from '../../netlify/functions/_shared/encaminhamento-api.ts';
import { derivarSegredoDoPadrao } from '../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { casarCaminho } from '../../supabase/functions/_shared/edge/caminho-edge.ts';
import { jws } from './sessao-ficticia.ts';

/** Função publicada que recebe o pedido da prova: a de domínio ou, com
 * `FFCM_PROVA_EDGE_FUNCAO=api`, a agregadora (design E11). A chave da regra é a da função
 * publicada, como a regra da Netlify a derivaria; o padrão continua vindo da linha do domínio. */
export function funcaoPublicada(funcao: string): string {
  const alvo = process.env.FFCM_PROVA_EDGE_FUNCAO;
  if (!alvo) return funcao;
  if (alvo !== 'api') throw new Error('FFCM_PROVA_EDGE_FUNCAO aceita só api.');
  return alvo;
}

export async function assinarCaminhoLocal(
  funcao: string,
  url: URL,
  assinaturaMestra: string,
): Promise<string | null> {
  const padroes = tabelaEncaminhamentoApi
    .filter((rota) => rota.funcao === funcao)
    .map((rota) => rota.padrao);
  const regra = casarCaminho(padroes, url.pathname);
  if (!regra) return null;
  const chave = await derivarSegredoDoPadrao(
    assinaturaMestra,
    funcaoPublicada(funcao),
    regra.padrao,
  );
  return jws(
    {
      iss: 'netlify',
      exp: Math.floor(Date.now() / 1000) + 60,
      deploy_context: 'production',
      site_url: url.origin,
    },
    chave,
  );
}
