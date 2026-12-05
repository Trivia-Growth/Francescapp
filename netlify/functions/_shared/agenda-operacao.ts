import { z } from 'zod';
import { projetarPacienteBasicoExperimental } from '../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import {
  agendaOperacaoSchema,
  filtrosAgendaOperacaoSchema,
  itemAgendaOperacaoSchema,
} from '../../../packages/contracts/src/agenda-operacao.ts';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import {
  type CodigoErro,
  criarErroPublicoSemCampos,
  statusErroHttp,
} from '../../../packages/contracts/src/erros.ts';
import { pacienteBasicoRpcSaidaSchema } from '../../../packages/contracts/src/rpc.ts';
import { credencialAuthRejeitada, criarContextoAuthNativo } from './auth-nativo/cliente.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';

const erroRpc = z.object({
  erro: z.object({
    codigo: z.enum(['nao_autenticado', 'sem_permissao', 'entrada_invalida', 'limite_excedido']),
  }),
});

const nomeEquipeRpc = z
  .object({
    id: uuidSchema,
    campo: z.enum(['nome', 'email']),
    conteudo: z.unknown(),
  })
  .nullable();

export const profissionalRpcSchema = z.object({ id: uuidSchema, nome: nomeEquipeRpc });

const respostaRpc = z
  .object({
    itens: z.array(itemAgendaOperacaoSchema.strict()).max(500),
    pacientes: z.array(pacienteBasicoRpcSaidaSchema).max(500),
    profissionais: z.array(profissionalRpcSchema).max(500),
  })
  .strict();

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export type Cifra = Awaited<ReturnType<typeof carregarCofreNativo>>['cifra'];

/** Nome exibível do paciente a partir dos envelopes autorizados pela RPC. */
export async function decifrarNomesPacientes(
  pacientes: z.infer<typeof pacienteBasicoRpcSaidaSchema>[],
  cifra: Cifra,
): Promise<Map<string, string>> {
  const pessoas = await Promise.all(
    pacientes.map(async (paciente) => {
      const p = await projetarPacienteBasicoExperimental(paciente, cifra);
      return [p.id, p.nome_preferencia || p.nome] as const;
    }),
  );
  return new Map(pessoas);
}

/** Nome exibível de cada profissional: o nome gerenciado ou, na falta, a parte local do e-mail
 * institucional. Um envelope que não decifra vira `null`, sem derrubar a leitura. Reusado por
 * "Meus casos" (J4a). */
export async function decifrarNomesEquipe(
  profissionais: readonly { id: string; nome: z.infer<typeof nomeEquipeRpc> }[],
  cifra: Cifra,
): Promise<Map<string, string | null>> {
  const equipe = await Promise.all(
    profissionais.map(async ({ id, nome }) => {
      const envelope = campoCifradoSchema.safeParse(nome?.conteudo);
      if (!nome || !envelope.success) return [id, null] as const;
      const registro = { registro_id: nome.id, formato: 1 } as const;
      const valor = await cifra
        .decifrar(
          envelope.data,
          nome.campo === 'nome'
            ? { ...registro, tabela: 'identidade.acesso_gerenciado', campo: 'nome' }
            : { ...registro, tabela: 'identidade.concessao_equipe', campo: 'email' },
        )
        .catch(() => null);
      if (!valor) return [id, null] as const;
      const apresentacao =
        nome.campo === 'nome'
          ? valor
          : valor
              .split('@')[0]
              ?.split(/[._+-]+/)
              .filter(Boolean)
              .map((parte) => parte.charAt(0).toLocaleUpperCase('pt-BR') + parte.slice(1))
              .join(' ');
      return [id, apresentacao?.trim() || null] as const;
    }),
  );
  return new Map(equipe);
}

async function projetarAgenda(resposta: unknown, cifra: Cifra) {
  const { itens, pacientes, profissionais } = respostaRpc.parse(resposta);
  const [nomes, nomesEquipe] = await Promise.all([
    decifrarNomesPacientes(pacientes, cifra),
    decifrarNomesEquipe(profissionais, cifra),
  ]);
  return agendaOperacaoSchema.parse(
    itens.map((item) => ({
      ...item,
      paciente_nome: nomes.get(item.paciente_id),
      profissional_nome: nomesEquipe.get(item.profissional_id) ?? null,
    })),
  );
}

export async function atenderAgendaOperacao(
  request: Request,
  obterDependencias: () => DependenciasNativas,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const erro = (codigo: CodigoErro) =>
    Response.json(criarErroPublicoSemCampos(codigo, requestId), {
      status: statusErroHttp[codigo],
      headers,
    });
  if (request.method !== 'GET') return erro('nao_encontrado');
  const url = new URL(request.url);
  const parametros = [...url.searchParams];
  const filtros = filtrosAgendaOperacaoSchema.safeParse(Object.fromEntries(parametros));
  if (!filtros.success || parametros.length !== new Set(url.searchParams.keys()).size)
    return erro('entrada_invalida');
  const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
  if (!sessao.success) return erro('nao_autenticado');
  const sessaoId = sessao.data.toLowerCase();
  const { signal } = request;

  try {
    const dependencias = obterDependencias();
    const contexto = criarContextoAuthNativo(request, dependencias.fonte);
    const usuario = await contexto.cliente.auth.getUser();
    signal.throwIfAborted();
    if (contexto.cookiesAlterados) return erro('nao_autenticado');
    if (usuario.error)
      return erro(
        credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
      );
    if (!usuario.data.user) return erro('nao_autenticado');

    const cofre = await carregarCofreNativo(
      dependencias.pool,
      dependencias.referencias,
      dependencias.keyIdAtestado,
      signal,
    );
    const entrada = { ...filtros.data, request_id: requestId };
    const agora = Date.now();
    const prova = await cofre.atestador.atestarEntrada(
      {
        key_id: dependencias.keyIdAtestado,
        emitido_em: new Date(agora).toISOString(),
        expira_em: new Date(agora + 30_000).toISOString(),
        request_id: requestId,
        usuario_id: usuario.data.user.id,
        session_id: sessaoId,
        operacao: 'api.agenda_periodo',
      },
      entrada,
    );
    signal.throwIfAborted();
    const resultado = await contexto.cliente
      .schema('api')
      .rpc('agenda_periodo', {
        p_sessao_id: sessaoId,
        p_request_id: requestId,
        p_comando: {
          entrada: { ...entrada, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        },
      })
      .abortSignal(signal);
    if (contexto.cookiesAlterados || resultado.status === 401) return erro('nao_autenticado');
    signal.throwIfAborted();
    if (resultado.error) return erro('servico_indisponivel');
    const negativa = erroRpc.safeParse(resultado.data);
    if (negativa.success) return erro(negativa.data.erro.codigo);
    const dados = await projetarAgenda(resultado.data, cofre.cifra);
    signal.throwIfAborted();
    return Response.json({ dados, request_id: requestId }, { headers });
  } catch {
    return erro('servico_indisponivel');
  }
}
