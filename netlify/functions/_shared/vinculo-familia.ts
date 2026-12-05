import { z } from 'zod';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import {
  caminhosVinculoFamilia,
  consultaVinculosFamiliaSchema,
  listaVinculosFamiliaSchema,
  resultadoVinculoFamiliaSchema,
  revogarVinculoFamiliaSchema,
  vincularFamiliaSchema,
} from '../../../packages/contracts/src/vinculo-familia.ts';
import { calcularHmacEmailConcessao } from '../../../supabase/functions/_shared/hmac-email-concessao.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

/** Orca 27 (FR-037, D3): domínio `vinculo-familia` da agregadora `api` (exceção E12). A rota
 * valida a entrada, calcula o HMAC do e-mail com a chave que o banco confere, cifra o motivo,
 * atesta e projeta nomes; quem prova sessão, alçada no caso (`cadastro.gere_caso`) e conta
 * Família ativa é a RPC `api.vinculo_familia` (supabase/tests/vinculo_familia_local.sql). */

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/** Recusas de negócio da RPC mapeadas no envelope público existente (sem código novo). */
const recusas = {
  nao_autenticado: 'nao_autenticado',
  sem_permissao: 'sem_permissao',
  entrada_invalida: 'entrada_invalida',
  paciente_indisponivel: 'nao_encontrado',
  familiar_indisponivel: 'nao_encontrado',
  vinculo_indisponivel: 'nao_encontrado',
  acesso_ja_existente: 'conflito',
  limite_vinculos: 'limite_excedido',
  acesso_revogado: 'conflito_idempotencia',
  operacao_divergente: 'conflito_idempotencia',
} as const satisfies Record<string, CodigoErro>;

const erroRpc = z
  .object({
    erro: z.object({ codigo: z.enum(Object.keys(recusas) as [keyof typeof recusas]) }).strict(),
  })
  .strict();

const listaRpc = z
  .object({
    itens: z
      .array(
        z
          .object({
            acesso_id: uuidSchema,
            concedido_em: z.string(),
            revogada_em: z.string().nullable(),
            conta_id: uuidSchema.nullable(),
            // Conta antiga pode ter envelope incompleto: vira nome ausente, não derruba a lista.
            nome_cifrado: z.unknown(),
            email_cifrado: z.unknown(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();

type Contexto = ReturnType<typeof criarContextoAuthNativo>;
type Cofre = Awaited<ReturnType<typeof carregarCofreNativo>>;
type Cifra = Cofre['cifra'];

export type PortasVinculoFamilia = Readonly<{
  contexto: Contexto;
  carregarCofre: (sinal: AbortSignal) => Promise<Cofre>;
  hmacEmail: (email: string) => Promise<string>;
  keyIdAtestado: string;
}>;

/** Postgres devolve `timestamptz` como `2026-12-05 10:00:00.123+00`; o contrato quer ISO. */
function instante(valor: string): string {
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) throw new Error('Instante inválido.');
  return data.toISOString();
}

async function abrir(cifra: Cifra, conta: string | null, campo: 'nome' | 'email', valor: unknown) {
  if (!conta || !valor) return null;
  try {
    return await cifra.decifrar(campoCifradoSchema.parse(valor), {
      tabela: 'identidade.acesso_gerenciado',
      registro_id: conta,
      campo,
      formato: 1,
    });
  } catch {
    return null;
  }
}

async function projetarLista(resposta: unknown, cifra: Cifra) {
  const { itens } = listaRpc.parse(resposta);
  return listaVinculosFamiliaSchema.parse({
    itens: await Promise.all(
      itens.map(async (item) => ({
        acesso_id: item.acesso_id,
        nome: await abrir(cifra, item.conta_id, 'nome', item.nome_cifrado),
        email: await abrir(cifra, item.conta_id, 'email', item.email_cifrado),
        concedido_em: instante(item.concedido_em),
        revogada_em: item.revogada_em ? instante(item.revogada_em) : null,
      })),
    ),
  });
}

/** Núcleo da rota com Auth, cofre e HMAC injetados (testável sem rede). */
export async function atenderVinculoFamiliaCom(
  request: Request,
  portas: PortasVinculoFamilia,
  requestId: string = crypto.randomUUID(),
): Promise<Response> {
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  const url = new URL(request.url);
  const { contexto } = portas;
  const listar = request.method === 'GET' && url.pathname === caminhosVinculoFamilia.vinculos;
  const vincular = request.method === 'POST' && url.pathname === caminhosVinculoFamilia.vinculos;
  const revogar = request.method === 'POST' && url.pathname === caminhosVinculoFamilia.revogacao;
  if (!listar && !vincular && !revogar) return erro('nao_encontrado');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  // Mutação só da própria origem (o cookie de sessão é same-site, mas a origem fecha o CSRF).
  if (!listar && request.headers.get('origin') !== contexto.origem) return erro('sem_permissao');
  const sessaoId = sessao.data.toLowerCase();
  const { signal } = request;

  let entrada:
    | z.infer<typeof consultaVinculosFamiliaSchema>
    | z.infer<typeof vincularFamiliaSchema>
    | z.infer<typeof revogarVinculoFamiliaSchema>;
  if (listar) {
    const parametros = [...url.searchParams];
    const consulta = consultaVinculosFamiliaSchema.safeParse(Object.fromEntries(parametros));
    if (!consulta.success || parametros.length !== 1) return erro('entrada_invalida');
    entrada = consulta.data;
  } else {
    if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
      return erro('entrada_invalida');
    let corpo: unknown;
    try {
      const texto = await request.text();
      if (texto.length > 4096) return erro('entrada_invalida');
      corpo = JSON.parse(texto);
    } catch {
      return erro('entrada_invalida');
    }
    const dados = (vincular ? vincularFamiliaSchema : revogarVinculoFamiliaSchema).safeParse(corpo);
    if (!dados.success) return erro('entrada_invalida');
    entrada = dados.data;
  }

  let enviado = false;
  try {
    const usuario = await contexto.cliente.auth.getUser();
    signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (usuario.error)
      return erro(
        credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
      );
    if (!usuario.data.user) return erro('nao_autenticado');

    const cofre = await portas.carregarCofre(signal);
    let comando: Record<string, unknown>;
    if (listar) {
      comando = { operacao: 'listar', paciente_id: entrada.paciente_id.toLowerCase() };
    } else {
      const corpo = entrada as z.infer<typeof revogarVinculoFamiliaSchema> & { email?: string };
      const acessoId = corpo.acesso_id.toLowerCase();
      const motivoCifrado = await cofre.cifra.cifrar(corpo.motivo, {
        tabela: 'cadastro.acesso_paciente',
        registro_id: acessoId,
        campo: vincular ? 'motivo_concessao' : 'motivo_revogacao',
        formato: 1,
      });
      comando = {
        operacao: vincular ? 'vincular' : 'revogar',
        paciente_id: corpo.paciente_id.toLowerCase(),
        acesso_id: acessoId,
        motivo_cifrado: motivoCifrado,
        ...(vincular && corpo.email
          ? { email_hmac: await portas.hmacEmail(corpo.email.trim().toLowerCase()) }
          : {}),
      };
    }
    signal.throwIfAborted();
    const comPedido = { ...comando, request_id: requestId };
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: portas.keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: usuario.data.user.id,
        session_id: sessaoId,
        operacao: 'api.vinculo_familia',
      },
      comPedido,
    );
    signal.throwIfAborted();
    enviado = true;
    const resultado = await contexto.cliente
      .schema('api')
      .rpc('vinculo_familia', {
        p_sessao_id: sessaoId,
        p_request_id: requestId,
        p_comando: {
          entrada: { ...comPedido, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        },
      })
      .abortSignal(signal);
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    signal.throwIfAborted();
    // Mutação enviada sem resposta legível: o resultado é incerto, não uma falha simples.
    if (resultado.error) return erro(listar ? 'servico_indisponivel' : 'resultado_incerto');
    const negativa = erroRpc.safeParse(resultado.data);
    if (negativa.success) return erro(recusas[negativa.data.erro.codigo]);
    const dados = listar
      ? await projetarLista(resultado.data, cofre.cifra)
      : resultadoVinculoFamiliaSchema.parse(resultado.data);
    signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro(enviado && !listar ? 'resultado_incerto' : 'servico_indisponivel');
  }
}

export async function atenderVinculoFamilia(
  request: Request,
  obterDependencias: () => DependenciasNativas,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  let dependencias: DependenciasNativas;
  let contexto: Contexto;
  try {
    dependencias = obterDependencias();
    contexto = criarContextoAuthNativo(request, dependencias.fonte);
  } catch {
    return Response.json(criarErroPublicoSemCampos('servico_indisponivel', requestId), {
      status: 503,
      headers,
    });
  }
  return atenderVinculoFamiliaCom(
    request,
    {
      contexto,
      carregarCofre: (sinal) =>
        carregarCofreNativo(
          dependencias.pool,
          dependencias.referencias,
          dependencias.keyIdAtestado,
          sinal,
        ),
      hmacEmail: (email) => calcularHmacEmailConcessao(dependencias.pool, email),
      keyIdAtestado: dependencias.keyIdAtestado,
    },
    requestId,
  );
}
