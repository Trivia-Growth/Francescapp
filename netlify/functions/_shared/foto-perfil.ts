import {
  caminhosFotoPerfil,
  fotoPerfilCifradaSchema,
  fotoPerfilSchema,
  gravarFotoPerfilSchema,
  type EscopoFotoPerfil,
  type aadFotoPerfilSchema,
} from '../../../packages/contracts/src/foto-perfil.ts';
import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { decodificarMiniaturaPerfil } from '../../../supabase/functions/_shared/decodificar-miniatura-perfil.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import {
  criarErroPublicoSemCampos,
  statusErroHttp,
  type CodigoErro,
} from '../../../packages/contracts/src/erros.ts';
import { criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { verificarTokenAcesso } from './auth-nativo/autenticacao-pedido.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';
import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';

const cabecalhos = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const caminhos = Object.values(caminhosFotoPerfil);
const recusaFotoSchema = z
  .object({
    erro: z
      .object({
        codigo: z.enum([
          'nao_autenticado',
          'sem_permissao',
          'nao_encontrado',
          'entrada_invalida',
          'conflito_versao',
        ]),
      })
      .strict(),
  })
  .strict();

export function rotaFotoPerfil(caminho: string) {
  return casarCaminho(caminhos, caminho);
}

function aad(
  escopo: EscopoFotoPerfil,
  alvo: string,
  revisao: string,
): z.output<typeof aadFotoPerfilSchema> {
  return {
    tabela: 'identidade.foto_perfil',
    registro_id: revisao,
    alvo_id: alvo,
    campo: escopo === 'paciente' ? 'paciente' : 'equipe',
    formato: 1,
  };
}

export async function atenderFotoPerfil(request: Request, dependencias: DependenciasNativas) {
  const requestId = crypto.randomUUID();
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers: cabecalhos,
    });
  const url = new URL(request.url);
  const rota = rotaFotoPerfil(url.pathname);
  const gravar = request.method === 'PUT';
  if (!rota || (!gravar && request.method !== 'GET')) return erro('nao_encontrado');
  if (url.search || url.hash) return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');

  let enviada = false;
  try {
    const contexto = criarContextoAuthNativo(request, dependencias.fonte);
    if (gravar && request.headers.get('origin') !== contexto.origem) return erro('sem_permissao');
    if (gravar && request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
      return erro('entrada_invalida');

    const verificarCancelamento = () => request.signal.throwIfAborted();
    const token = await verificarTokenAcesso(contexto, { verificarCancelamento });
    const sessionId = sessao.data.toLowerCase();
    if (token.estado !== 'autenticado') return erro(token.estado);
    if (token.sessionId && token.sessionId.toLowerCase() !== sessionId)
      return erro('nao_autenticado');

    const escopo =
      rota.padrao === caminhosFotoPerfil.propria
        ? 'propria'
        : rota.padrao === caminhosFotoPerfil.equipe
          ? 'equipe'
          : 'paciente';
    const alvoEntrada =
      escopo === 'propria'
        ? token.usuarioId
        : (rota.parametros.usuario_id ?? rota.parametros.paciente_id);
    const alvo = uuidSchema.safeParse(alvoEntrada);
    if (!alvo.success) return erro('entrada_invalida');
    const alvoId = alvo.data.toLowerCase();

    const comando = gravar
      ? gravarFotoPerfilSchema.safeParse(await lerJsonLimitado(request, 19_000).catch(() => null))
      : null;
    if (comando && !comando.success) return erro('entrada_invalida');
    if (comando?.data.foto && !(await decodificarMiniaturaPerfil(comando.data.foto)))
      return erro('entrada_invalida');
    verificarCancelamento();
    const cofre = await carregarCofreNativo(
      dependencias.pool,
      dependencias.referencias,
      dependencias.keyIdAtestado,
      request.signal,
    );
    const operacaoId = comando?.data.operacao_id.toLowerCase() ?? null;
    const entrada = {
      request_id: requestId,
      escopo,
      alvo: alvoId,
      operacao_id: operacaoId,
      revisao_esperada: comando?.data.revisao_esperada?.toLowerCase() ?? null,
      conteudo:
        comando?.data.foto && operacaoId
          ? await cofre.cifra.cifrar(comando.data.foto, aad(escopo, alvoId, operacaoId))
          : null,
    };
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: dependencias.keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: token.usuarioId,
        session_id: sessionId,
        operacao: gravar ? 'api.foto_perfil.gravar' : 'api.foto_perfil.ler',
      },
      entrada,
    );
    verificarCancelamento();
    enviada = gravar;
    const resultado = await contexto.cliente.schema('api').rpc('foto_perfil_privada', {
      p_transporte: {
        entrada: { ...entrada, atestado: prova.atestado },
        entrada_canonica: prova.entradaCanonica,
        dados_canonicos: prova.dadosCanonicos,
      },
    });
    verificarCancelamento();
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    if (resultado.error) return erro(gravar ? 'resultado_incerto' : 'servico_indisponivel');
    const recusa = recusaFotoSchema.safeParse(resultado.data);
    if (recusa.success) return erro(recusa.data.erro.codigo);
    const { revisao, conteudo } = fotoPerfilCifradaSchema.parse(resultado.data);
    const foto =
      revisao && conteudo
        ? await cofre.cifra.decifrar(conteudo, aad(escopo, alvoId, revisao))
        : null;
    verificarCancelamento();
    return Response.json(
      { dados: fotoPerfilSchema.parse({ revisao, foto }), request_id: requestId },
      { headers: cabecalhos },
    );
  } catch {
    return erro(enviada ? 'resultado_incerto' : 'servico_indisponivel');
  }
}
