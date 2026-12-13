import { lerJsonAte8KiB } from '../ler-json-ate-8-kib.ts';
import { criarErroPublicoSemCampos } from '../../../../packages/contracts/src/erros.ts';
import {
  ativarTentativaFamiliarSchema,
  destinoConviteFamiliarSchema,
  recusaAtivacaoFamiliarSchema,
  resultadoAtivacaoFamiliarSchema,
} from '../../../../packages/contracts/src/identidade.ts';
import {
  dadosAtestadoSchema,
  resultadoAtestacaoSchema,
} from '../../../../packages/contracts/src/rpc.ts';
import type { FonteDeConfiguracao } from '../../../../supabase/functions/_shared/configuracao.ts';
import { carregarCofreNativo } from '../cofre-nativo.ts';
import { metadadosAtestadoNativo } from '../compor-pacientes-nativo.ts';
import type { DependenciasNativas } from '../configurar-dependencias-nativas.ts';
import { caixaConviteFamiliarLocal } from './caixa-convite-familiar-local.ts';
import {
  abrirProvaConviteFamiliar,
  provaConviteFamiliarVigente,
} from './prova-convite-familiar.ts';
import { verificarConviteFamiliarNativo } from './verificar-convite-familiar.ts';

const ativacaoTentativaSchema = resultadoAtivacaoFamiliarSchema.extend(
  destinoConviteFamiliarSchema.shape,
);

/** A sessão de e-mail fica no servidor. A senha continua sendo a entrada no portal. */
export async function ativarConviteFamiliarNativo(
  request: Request,
  fonte: FonteDeConfiguracao,
  obterDependencias: () => DependenciasNativas,
) {
  const requestId = crypto.randomUUID();
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  const erro = (
    codigo: 'entrada_invalida' | 'sem_permissao' | 'servico_indisponivel',
    status: number,
  ) => Response.json(criarErroPublicoSemCampos(codigo, requestId), { status, headers });
  if (!caixaConviteFamiliarLocal(fonte)) return erro('servico_indisponivel', 503);
  const url = new URL(request.url);
  if (
    request.method !== 'POST' ||
    url.pathname !== '/api/auth/familiar/ativar' ||
    url.search ||
    url.hash ||
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return erro('entrada_invalida', 422);
  if (request.headers.get('origin') !== url.origin) return erro('sem_permissao', 403);
  let entrada: unknown;
  try {
    entrada = await lerJsonAte8KiB(request);
  } catch {
    return erro('entrada_invalida', 422);
  }
  const dados = ativarTentativaFamiliarSchema.safeParse(entrada);
  if (!dados.success) return erro('entrada_invalida', 422);
  let verificacao: Awaited<ReturnType<typeof verificarConviteFamiliarNativo>> | null = null;
  try {
    const { prova: selada, senha: senhaNova } = dados.data;
    const dependencias = obterDependencias();
    const cofre = await carregarCofreNativo(
      dependencias.pool,
      dependencias.referencias,
      dependencias.keyIdAtestado,
      request.signal,
    );
    const tentativa = await abrirProvaConviteFamiliar(cofre.cifra, selada);
    if (!tentativa || !(await provaConviteFamiliarVigente(dependencias.pool, tentativa)))
      return erro('sem_permissao', 403);
    const tipo = tentativa.modo === 'nova' ? 'invite' : 'email';
    verificacao = await verificarConviteFamiliarNativo(
      request,
      fonte,
      tentativa.token_hash,
      tipo,
    ).catch(() => null);
    if (!verificacao || tentativa.usuario_id !== verificacao.usuarioId)
      return erro('sem_permissao', 403);
    const { contexto, usuarioId, sessaoId, email } = verificacao;
    const entradaAtestada = {
      request_id: requestId,
      convite_id: tentativa.convite_id.toLowerCase(),
      tentativa_id: tentativa.tentativa_id.toLowerCase(),
      tipo,
      email_hmac: await cofre.cifra.calcularHmac(`email-concessao:${email}`),
    };
    const metadados = {
      ...metadadosAtestadoNativo(dependencias.keyIdAtestado, requestId, Date.now()),
      usuario_id: usuarioId.toLowerCase(),
      session_id: sessaoId.toLowerCase(),
      operacao: 'api.ativar_convite_familiar',
    };
    const prova = resultadoAtestacaoSchema.parse(
      await cofre.atestador.atestarEntrada(metadados, entradaAtestada),
    );
    const dadosAtestado = dadosAtestadoSchema.parse(JSON.parse(prova.dadosCanonicos));
    const entradaCanonica = JSON.parse(prova.entradaCanonica) as Record<string, unknown>;
    if (
      Object.entries(entradaAtestada).some(([campo, valor]) => entradaCanonica[campo] !== valor) ||
      Object.keys(entradaCanonica).length !== Object.keys(entradaAtestada).length ||
      Object.entries(metadados).some(
        ([campo, valor]) => dadosAtestado[campo as keyof typeof metadados] !== valor,
      )
    )
      throw new Error();
    const transporte = {
      p_transporte: {
        entrada: { ...entradaCanonica, atestado: { ...dadosAtestado, mac: prova.atestado.mac } },
        entrada_canonica: prova.entradaCanonica,
        dados_canonicos: prova.dadosCanonicos,
      },
    };
    let resultado = await contexto.cliente
      .schema('api')
      .rpc('ativar_convite_familiar_privado', transporte);
    // O commit pode ter ocorrido antes de uma falha de transporte. A mesma prova
    // só confirma o mesmo usuário e revalida o vínculo; não recria concessão.
    if (resultado.error && !request.signal.aborted && Date.now() < Date.parse(metadados.expira_em))
      resultado = await contexto.cliente
        .schema('api')
        .rpc('ativar_convite_familiar_privado', transporte);
    // Recusa é resposta normal, não indisponibilidade: link inválido, expirado, já
    // usado ou sem pré-autorização vigente da equipe. A tela orienta pedir novo link
    // (FR-054) sem revelar qual dos casos ocorreu.
    if (!resultado.error && recusaAtivacaoFamiliarSchema.safeParse(resultado.data).success)
      return erro('sem_permissao', 403);
    const ativacao = ativacaoTentativaSchema.safeParse(resultado.data);
    if (resultado.error || !ativacao.success || ativacao.data.usuario_id !== usuarioId)
      return erro('servico_indisponivel', 503);
    if (senhaNova !== undefined) {
      const senha = await contexto.cliente.auth.updateUser({ password: senhaNova });
      if (senha.error || senha.data.user?.id !== usuarioId)
        return erro('servico_indisponivel', 503);
    }
    // A sessão OTP não é admitida nem enviada ao navegador. A entrada normal
    // por senha cria sessão separada e revalida perfil e acesso vigentes.
    return Response.json(
      {
        dados: {
          paciente_id: ativacao.data.paciente_id,
          entrada: ativacao.data.entrada,
          senha_definida: senhaNova !== undefined,
        },
        request_id: requestId,
      },
      { headers },
    );
  } catch {
    return erro('servico_indisponivel', 503);
  } finally {
    if (verificacao)
      await verificacao.contexto.cliente.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}
