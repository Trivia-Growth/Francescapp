import { decodeJwt } from 'jose';
import { uuidSchema } from '../../../../packages/contracts/src/comum.ts';
import type { User } from '@supabase/supabase-js';
import { lerJsonAte8KiB } from '../ler-json-ate-8-kib.ts';
import { criarErroPublicoSemCampos } from '../../../../packages/contracts/src/erros.ts';
import {
  ativarTentativaFamiliarSchema,
  type DadosProvaConviteFamiliar,
  type ProvaConviteFamiliar,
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
import type { criarContextoAuthNativo } from './cliente.ts';
import { conviteFamiliarAberto, linkConviteFamiliarFechado } from './link-convite-familiar.ts';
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
  if (!conviteFamiliarAberto(fonte)) return erro('servico_indisponivel', 503);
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
    if (
      !tentativa ||
      !(await provaConviteFamiliarVigente(dependencias.pool, tentativa)) ||
      (await linkConviteFamiliarFechado(
        dependencias.pool,
        tentativa.convite_id,
        tentativa.tentativa_id,
      ))
    )
      return erro('sem_permissao', 403);
    if (tentativa.modo !== 'nova') return erro('sem_permissao', 403);
    verificacao = await verificarConviteFamiliarNativo(
      request,
      fonte,
      tentativa.token_hash,
      tentativa.token_tipo,
    ).catch(() => null);
    if (!verificacao || tentativa.usuario_id !== verificacao.usuarioId)
      return erro('sem_permissao', 403);
    const conferida = await ativarNoBanco(
      verificacao,
      cofre,
      dependencias.keyIdAtestado,
      tentativa,
      tentativa.token_tipo,
      'conferir',
    );
    if (!conferida) return erro('sem_permissao', 403);
    // Uma falha neste passo deixa o convite pendente para reenvio explícito à mesma conta.
    const senha = await verificacao.contexto.cliente.auth.updateUser({ password: senhaNova });
    if (senha.error || senha.data.user?.id !== verificacao.usuarioId)
      return erro('servico_indisponivel', 503);
    const ativacao = await ativarNoBanco(
      verificacao,
      cofre,
      dependencias.keyIdAtestado,
      tentativa,
      tentativa.token_tipo,
    );
    if (!ativacao) return erro('sem_permissao', 403);
    // A sessão OTP não é admitida nem enviada ao navegador. A entrada normal
    // por senha cria sessão separada e revalida perfil e acesso vigentes.
    return Response.json(
      {
        dados: {
          paciente_id: ativacao.paciente_id,
          entrada: ativacao.entrada,
          senha_definida: true,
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

type IdentidadeConvite = {
  contexto: ReturnType<typeof criarContextoAuthNativo>;
  usuarioId: string;
  sessaoId: string;
  email: string;
};

async function ativarNoBanco(
  identidade: IdentidadeConvite,
  cofre: Awaited<ReturnType<typeof carregarCofreNativo>>,
  keyId: string,
  tentativa: DadosProvaConviteFamiliar,
  tipo: 'invite' | 'recovery' | 'password',
  etapa?: 'conferir',
) {
  const requestId = crypto.randomUUID();
  const entrada = {
    request_id: requestId,
    convite_id: tentativa.convite_id,
    tentativa_id: tentativa.tentativa_id,
    tipo,
    ...(etapa ? { etapa } : {}),
    email_hmac: await cofre.cifra.calcularHmac(`email-concessao:${identidade.email}`),
  };
  const metadados = {
    ...metadadosAtestadoNativo(keyId, requestId, Date.now()),
    usuario_id: identidade.usuarioId,
    session_id: identidade.sessaoId,
    operacao: 'api.ativar_convite_familiar',
  };
  const prova = resultadoAtestacaoSchema.parse(
    await cofre.atestador.atestarEntrada(metadados, entrada),
  );
  const dados = dadosAtestadoSchema.parse(JSON.parse(prova.dadosCanonicos));
  const assinada = JSON.parse(prova.entradaCanonica) as Record<string, unknown>;
  if (
    Object.keys(assinada).length !== Object.keys(entrada).length ||
    Object.entries(entrada).some(([campo, valor]) => assinada[campo] !== valor) ||
    Object.entries(metadados).some(([campo, valor]) => dados[campo as keyof typeof dados] !== valor)
  )
    throw new Error('Atestado do convite indisponível.');
  const transporte = {
    p_transporte: {
      entrada: { ...assinada, atestado: { ...dados, mac: prova.atestado.mac } },
      entrada_canonica: prova.entradaCanonica,
      dados_canonicos: prova.dadosCanonicos,
    },
  };
  const rpc = () =>
    identidade.contexto.cliente.schema('api').rpc('ativar_convite_familiar_privado', transporte);
  let resultado = await rpc();
  // Repetição da mesma autorização usa a sessão Auth que fez a tentativa.
  if (resultado.error && Date.now() < Date.parse(metadados.expira_em)) resultado = await rpc();
  if (resultado.error) throw new Error('Ativação indisponível.');
  if (recusaAtivacaoFamiliarSchema.safeParse(resultado.data).success) return null;
  const ativacao = ativacaoTentativaSchema.parse(resultado.data);
  if (ativacao.usuario_id !== identidade.usuarioId) throw new Error('Identidade divergente.');
  return ativacao;
}

/** A conta existente prova sua identidade dentro do login normal por senha. */
export async function aceitarConviteNaEntrada(
  ticket: ProvaConviteFamiliar,
  entrada: 'interno' | 'familiar',
  contexto: IdentidadeConvite['contexto'],
  usuario: User,
  token: string,
  dependencias: DependenciasNativas,
  sinal: AbortSignal,
): Promise<string | null> {
  const email = usuario.email?.trim().toLowerCase();
  if (!email || !usuario.email_confirmed_at) return null;
  const sessao = uuidSchema.safeParse(decodeJwt(token).session_id);
  if (!sessao.success) return null;
  const cofre = await carregarCofreNativo(
    dependencias.pool,
    dependencias.referencias,
    dependencias.keyIdAtestado,
    sinal,
  );
  const tentativa = await abrirProvaConviteFamiliar(cofre.cifra, ticket);
  if (
    tentativa?.modo !== 'existente' ||
    tentativa.usuario_id !== usuario.id ||
    tentativa.entrada !== entrada ||
    (await linkConviteFamiliarFechado(
      dependencias.pool,
      tentativa.convite_id,
      tentativa.tentativa_id,
    ))
  )
    return null;
  const ativacao = await ativarNoBanco(
    { contexto, usuarioId: usuario.id, sessaoId: sessao.data, email },
    cofre,
    dependencias.keyIdAtestado,
    tentativa,
    'password',
  );
  return ativacao?.entrada === entrada ? ativacao.paciente_id : null;
}
