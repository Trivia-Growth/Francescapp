import { lerJsonAte8KiB } from './ler-json-ate-8-kib.ts';
import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  criarConviteFamiliarSchema,
  listaConvitesAdministrativosFamiliarSchema,
  reenviarConviteFamiliarSchema,
} from '../../../packages/contracts/src/identidade.ts';
import { comporPreautorizacaoFamiliarNativo } from './compor-preautorizacao-familiar-nativo.ts';
import { reenviarFamiliarNativo } from './reenvio-familiar-nativo.ts';
import {
  caixaConviteFamiliarLocal,
  emailDaCaixaDeConvites,
} from './auth-nativo/caixa-convite-familiar-local.ts';
import { autorizarOperacaoNativa } from './auth-nativo/operacao-protegida.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import { registrarConviteFamiliarNativo } from './registrar-convite-familiar-nativo.ts';

import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';

type Autorizacao = Awaited<ReturnType<typeof autorizarOperacaoNativa>>;

function mesmaAdministradora(
  atual: Autorizacao,
  anterior: Extract<Autorizacao, { estado: 'autorizado' }>,
) {
  return (
    atual.estado === 'autorizado' &&
    atual.sessao.usuario.perfil === 'administrador' &&
    atual.sessao.usuario.id === anterior.sessao.usuario.id &&
    atual.sessao.session_id === anterior.sessao.session_id
  );
}

const caminho = '/api/admin/convites-familiares';

/** Rota do convite familiar, a mesma nos dois runtimes (migrar-rotas-para-edge-functions, 6.1, D3): a
 * função Netlify a monta com `process.env`, a Edge Function com a fotografia do isolate. */
export function criarRotaConvitesFamiliares(
  ambiente: FonteDeConfiguracao,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
): (request: Request) => Promise<Response> {
  let dependencias: DependenciasNativas | undefined;
  return async function convitesFamiliares(request: Request): Promise<Response> {
    const requestId = crypto.randomUUID();
    const headers = {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    };
    const erro = (
      codigo: 'entrada_invalida' | 'sem_permissao' | 'nao_autenticado' | 'servico_indisponivel',
      status: number,
    ) => Response.json(criarErroPublicoSemCampos(codigo, requestId), { status, headers });
    const integracaoComprovada = false;
    if (
      (!integracaoComprovada && !caixaConviteFamiliarLocal(ambiente)) ||
      ambiente.FFCM_CONVITE_FAMILIAR_ATIVO !== 'true'
    )
      return erro('servico_indisponivel', 503);
    const url = new URL(request.url);
    if (
      (request.method !== 'GET' && request.method !== 'POST') ||
      url.pathname !== caminho ||
      url.hash ||
      (request.method === 'POST' && Boolean(url.search))
    )
      return erro('entrada_invalida', 422);
    const autorizacao = await autorizarOperacaoNativa(request, ambiente);
    if (autorizacao.estado !== 'autorizado')
      return erro(
        autorizacao.estado,
        autorizacao.estado === 'nao_autenticado'
          ? 401
          : autorizacao.estado === 'entrada_invalida'
            ? 422
            : 503,
      );
    if (autorizacao.sessao.usuario.perfil !== 'administrador') return erro('sem_permissao', 403);
    if (request.method === 'GET') {
      if (!url.search)
        return Response.json({ dados: { disponivel: true }, request_id: requestId }, { headers });
      const paciente = uuidSchema.safeParse(url.searchParams.get('paciente_id'));
      if (
        !paciente.success ||
        url.searchParams.getAll('paciente_id').length !== 1 ||
        Array.from(url.searchParams.keys()).some((chave) => chave !== 'paciente_id')
      )
        return erro('entrada_invalida', 422);
      try {
        dependencias ??= configurar(ambiente);
        const resultado = await comporPreautorizacaoFamiliarNativo(
          request,
          { operacao: 'listar', paciente_id: paciente.data },
          { ...dependencias, fonte: ambiente },
        );
        if (!resultado.ok || !('itens' in resultado.dados)) return erro('sem_permissao', 403);
        const cofre = await carregarCofreNativo(
          dependencias.pool,
          dependencias.referencias,
          dependencias.keyIdAtestado,
          request.signal,
        );
        const itens = await Promise.all(
          resultado.dados.itens.map(async (item) => ({
            convite_id: item.convite_id,
            estado: item.estado,
            envio_em_andamento: item.envio_em_andamento ?? false,
            reenvio_disponivel: item.reenvio_disponivel ?? false,
            email: await cofre.cifra.decifrar(item.email, {
              tabela: 'identidade.convite_familiar',
              registro_id: item.convite_id,
              campo: 'email',
              formato: 1,
            }),
            acesso_preautorizado_id: item.acesso_preautorizado_id,
            acesso_revogado_em: item.acesso_revogado_em,
          })),
        );
        const atual = await autorizarOperacaoNativa(request, ambiente);
        if (!mesmaAdministradora(atual, autorizacao)) return erro('sem_permissao', 403);
        return Response.json(
          {
            dados: listaConvitesAdministrativosFamiliarSchema.parse({ itens }),
            request_id: requestId,
          },
          { headers },
        );
      } catch {
        return erro('servico_indisponivel', 503);
      }
    }
    if (
      request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/json'
    )
      return erro('entrada_invalida', 422);
    let entrada: unknown;
    try {
      entrada = await lerJsonAte8KiB(request);
    } catch {
      return erro('entrada_invalida', 422);
    }
    const dados = criarConviteFamiliarSchema.safeParse(entrada);
    const reenvio = reenviarConviteFamiliarSchema.safeParse(entrada);
    if (
      (!dados.success && !reenvio.success) ||
      (dados.success && !emailDaCaixaDeConvites(dados.data.email.toLowerCase()))
    )
      return erro('entrada_invalida', 422);
    try {
      dependencias ??= configurar(ambiente);
      const cofre = await carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        request.signal,
      );
      const contexto = {
        usuarioId: autorizacao.sessao.usuario.id,
        sessaoId: autorizacao.sessao.session_id,
        keyId: dependencias.keyIdAtestado,
      };
      const resultado = dados.success
        ? await registrarConviteFamiliarNativo(
            autorizacao.contexto.cliente,
            cofre,
            ambiente,
            contexto,
            dados.data,
            request.signal,
          )
        : reenvio.success
          ? {
              convite_id: reenvio.data.convite_id,
              envio: await reenviarFamiliarNativo(
                autorizacao.contexto.cliente,
                cofre,
                ambiente,
                {
                  ...contexto,
                  conviteId: reenvio.data.convite_id,
                  tentativaId: reenvio.data.tentativa_id,
                },
                request.signal,
              ),
            }
          : undefined;
      if (!resultado) return erro('entrada_invalida', 422);
      const atual = await autorizarOperacaoNativa(request, ambiente);
      if (!mesmaAdministradora(atual, autorizacao)) return erro('sem_permissao', 403);
      return Response.json({ dados: resultado, request_id: requestId }, { headers });
    } catch {
      return erro('servico_indisponivel', 503);
    }
  };
}
