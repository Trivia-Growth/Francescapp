import { criarErroPublicoSemCampos } from '../../../../packages/contracts/src/erros.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import type { DependenciasNativas } from '../configurar-dependencias-nativas.ts';
import { lerJsonAte8KiB } from '../ler-json-ate-8-kib.ts';
import { carregarConfiguracaoAuthNativo } from './cliente.ts';
import {
  conviteLinkAtivo,
  resgatarLinkConviteFamiliar,
  tokenLinkSchema,
} from './link-convite-familiar.ts';

/**
 * A página do convite troca o token do fragmento pelo ticket selado da tentativa, que segue o
 * fluxo já existente (senha da conta nova ou entrada habitual da conta existente). Inválido,
 * vencido, usado, revogado ou interruptor do banco desligado: a mesma resposta 403. O token só
 * chega no corpo de um POST da mesma origem, nunca na URL, e não é registrado.
 */
export async function resgatarLinkConviteFamiliarNativo(
  request: Request,
  fonte: FonteDeConfiguracao,
  obterDependencias: () => DependenciasNativas,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  const erro = (
    codigo: 'entrada_invalida' | 'sem_permissao' | 'servico_indisponivel' | 'limite_excedido',
    status: number,
  ) => Response.json(criarErroPublicoSemCampos(codigo, requestId), { status, headers });
  if (!conviteLinkAtivo(fonte)) return erro('servico_indisponivel', 503);
  const url = new URL(request.url);
  if (
    request.method !== 'POST' ||
    url.pathname !== '/api/auth/familiar/convite-link' ||
    url.search ||
    url.hash ||
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return erro('entrada_invalida', 422);
  let origem: string;
  try {
    origem = carregarConfiguracaoAuthNativo(fonte).origem;
  } catch {
    return erro('servico_indisponivel', 503);
  }
  if (request.headers.get('origin') !== origem) return erro('sem_permissao', 403);
  let entrada: unknown;
  try {
    entrada = await lerJsonAte8KiB(request);
  } catch {
    return erro('entrada_invalida', 422);
  }
  const token =
    entrada &&
    typeof entrada === 'object' &&
    !Array.isArray(entrada) &&
    Object.keys(entrada).length === 1 &&
    'token' in entrada &&
    typeof entrada.token === 'string'
      ? entrada.token
      : undefined;
  // Formato errado responde como token desconhecido: sem pista do que existe.
  if (!token || !tokenLinkSchema.test(token)) return erro('sem_permissao', 403);
  try {
    const resultado = await resgatarLinkConviteFamiliar(obterDependencias().pool, token, requestId);
    if (resultado.estado === 'limite') return erro('limite_excedido', 429);
    if (resultado.estado !== 'ok') return erro('sem_permissao', 403);
    return Response.json({ dados: { prova: resultado.prova }, request_id: requestId }, { headers });
  } catch {
    return erro('servico_indisponivel', 503);
  }
}
