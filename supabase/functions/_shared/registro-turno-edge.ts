import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { campoCifradoSchema } from '../../../packages/contracts/src/rpc.ts';
import {
  registroTurnoSchema,
  salvarRegistroTurnoSchema,
  versaoRegistroTurnoSchema,
} from '../../../packages/contracts/src/registro-turno.ts';
import {
  criarContextoAuthNativo,
  credencialAuthRejeitada,
  fluxoValido,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { FonteDeConfiguracao } from './configuracao.ts';
import { configurarDependenciasEdge } from './edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from './edge/erro-edge.ts';

const registroCifrado = registroTurnoSchema.extend({ descricao: campoCifradoSchema });
const ultimoCifrado = z
  .array(
    z
      .object({
        profissional: z
          .object({ registro_id: uuidSchema, valor: campoCifradoSchema })
          .strict()
          .nullable(),
        instante: z.iso.datetime({ offset: true }),
        descricao: z
          .object({
            turno_id: uuidSchema,
            versao: versaoRegistroTurnoSchema,
            valor: campoCifradoSchema,
          })
          .strict(),
      })
      .strict(),
  )
  .max(1);

function aadDescricao(paciente: string, turno: string, versao: number, compartilhar: boolean) {
  return {
    tabela: 'cadastro.turno_registro',
    paciente_id: paciente,
    turno_id: turno,
    registro_id: turno,
    versao,
    campo: compartilhar ? 'descricao_familiar' : 'descricao',
    formato: 1,
  } as const;
}

function erroRpc(codigo: string) {
  switch (codigo) {
    case 'PT401':
      return respostaDeErroEdge('nao_autenticado');
    case '42501':
      return respostaDeErroEdge('sem_permissao');
    case 'PT404':
      return respostaDeErroEdge('nao_encontrado');
    case 'PT409':
      return respostaDeErroEdge('conflito_versao');
    default:
      return respostaDeErroEdge('servico_indisponivel');
  }
}

export function criarRotaRegistroTurno(fonte: FonteDeConfiguracao) {
  let dependencias: ReturnType<typeof configurarDependenciasEdge> | undefined;
  return async (request: Request, parametros: Readonly<Record<string, string>>) => {
    const caso = uuidSchema.safeParse(parametros.paciente_id);
    const turno =
      parametros.turno_id === undefined ? null : uuidSchema.safeParse(parametros.turno_id);
    const sessao = uuidSchema.safeParse(request.headers.get('x-sessao'));
    const escrita = request.method === 'PUT';
    if (request.method !== 'GET' && !(escrita && turno))
      return respostaDeErroEdge('nao_encontrado');
    if (!caso.success || turno?.success === false || new URL(request.url).search)
      return respostaDeErroEdge('entrada_invalida');
    if (!sessao.success || !fluxoValido(request.headers.get('x-fluxo')))
      return respostaDeErroEdge('nao_autenticado');

    const paciente = caso.data.toLowerCase();
    const turnoId = turno?.data.toLowerCase();
    const contexto = criarContextoAuthNativo(request, fonte);
    if (escrita && request.headers.get('origin') !== contexto.origem)
      return respostaDeErroEdge('entrada_invalida');
    const sessaoId = sessao.data.toLowerCase();
    let atorId: string;
    if (contexto.tokenLocal) {
      // Item 32 (R3-3): com o interruptor ligado, o mesmo verificador estrito do ponto único
      // (ES256 do JWKS em memória, `iss`/`aud`/papel, sem ida ao Auth nem volta ao `getUser`).
      const token = await verificarTokenAcesso(contexto);
      if (token.estado === 'servico_indisponivel')
        return respostaDeErroEdge('servico_indisponivel');
      if (token.estado !== 'autenticado' || token.sessionId !== sessaoId)
        return respostaDeErroEdge('nao_autenticado');
      atorId = token.usuarioId;
    } else {
      const { data, error } = await contexto.cliente.auth.getClaims();
      if (contexto.cookiesAlterados) return respostaDeErroEdge('nao_autenticado');
      if (error)
        return respostaDeErroEdge(
          credencialAuthRejeitada(error) || error.name === 'AuthInvalidJwtError'
            ? 'nao_autenticado'
            : 'servico_indisponivel',
        );
      const ator = uuidSchema.safeParse(data?.claims.sub);
      if (!ator.success || data?.claims.session_id !== sessaoId)
        return respostaDeErroEdge('nao_autenticado');
      atorId = ator.data;
    }

    const rpc = async (nome: string, args: Record<string, unknown>) => {
      const resposta = await contexto.cliente.schema('api').rpc(nome, args);
      request.signal.throwIfAborted();
      return resposta;
    };
    const cofre = () => {
      dependencias ??= configurarDependenciasEdge(fonte);
      return carregarCofreNativo(
        dependencias.pool,
        dependencias.referencias,
        dependencias.keyIdAtestado,
        request.signal,
      );
    };
    const sucesso = (dados: unknown) =>
      Response.json(turnoId ? { dados, request_id: crypto.randomUUID() } : { dados }, {
        headers: cabecalhosErroEdge,
      });

    const atestar = async (
      atestador: Awaited<ReturnType<typeof cofre>>['atestador'],
      operacao: string,
      entrada: Record<string, unknown>,
    ) => {
      const agora = Date.now();
      const { atestado, entradaCanonica, dadosCanonicos } = await atestador.atestarEntrada(
        {
          key_id: dependencias?.keyIdAtestado,
          usuario_id: atorId,
          session_id: sessaoId,
          request_id: crypto.randomUUID(),
          operacao,
          emitido_em: new Date(agora).toISOString(),
          expira_em: new Date(agora + 30_000).toISOString(),
        },
        entrada,
      );
      return {
        entrada: { ...entrada, atestado },
        entrada_canonica: entradaCanonica,
        dados_canonicos: dadosCanonicos,
      };
    };

    if (!turnoId) {
      // O fluxo do cookie identifica o JWT. A RPC decide entre sessão dedicada e gerenciada.
      const { cifra, atestador } = await cofre();
      const resposta = await rpc('consultar_ultimo_turno_compartilhado', {
        p_transporte: await atestar(atestador, 'api.consultar_ultimo_turno_compartilhado', {
          paciente_id: paciente,
        }),
      });
      if (resposta.error) return erroRpc(resposta.error.code);
      const [item] = ultimoCifrado.parse(resposta.data);
      if (!item) return sucesso(null);
      const [profissional, descricao] = await Promise.all([
        item.profissional
          ? cifra.decifrar(item.profissional.valor, {
              tabela: 'identidade.acesso_gerenciado',
              registro_id: item.profissional.registro_id,
              campo: 'nome',
              formato: 1,
            })
          : 'Profissional de cuidado',
        cifra.decifrar(
          item.descricao.valor,
          aadDescricao(paciente, item.descricao.turno_id, item.descricao.versao, true),
        ),
      ]);
      request.signal.throwIfAborted();
      return sucesso({ profissional, instante: new Date(item.instante).toISOString(), descricao });
    }

    if (!escrita) {
      const resposta = await rpc('consultar_registro_turno', {
        p_paciente_id: paciente,
        p_turno_id: turnoId,
      });
      if (resposta.error) return erroRpc(resposta.error.code);
      if (resposta.data === null) return sucesso(null);
      const registro = registroCifrado.parse(resposta.data);
      const { cifra } = await cofre();
      const descricao = await cifra.decifrar(
        registro.descricao,
        aadDescricao(paciente, turnoId, registro.versao, registro.compartilhar_com_familia),
      );
      request.signal.throwIfAborted();
      return sucesso(registroTurnoSchema.parse({ ...registro, descricao }));
    }

    let entrada: z.infer<typeof salvarRegistroTurnoSchema>;
    try {
      entrada = salvarRegistroTurnoSchema.parse(await lerJsonAte8KiB(request));
    } catch {
      return respostaDeErroEdge('entrada_invalida');
    }
    const { cifra, atestador } = await cofre();
    const versao = entrada.versao_esperada + 1;
    const [descricao, digest_comando] = await Promise.all([
      cifra.cifrar(
        entrada.descricao,
        aadDescricao(paciente, turnoId, versao, entrada.compartilhar_com_familia),
      ),
      cifra.calcularHmac(
        atestador.canonicalizar({
          dominio: 'registro-turno/v1',
          paciente,
          turno: turnoId,
          ...entrada,
        }),
      ),
    ]);
    const comando = {
      ...entrada,
      paciente_id: paciente,
      turno_id: turnoId,
      descricao,
      digest_comando,
    };
    const resposta = await rpc('salvar_registro_turno', {
      p_transporte: await atestar(atestador, 'api.salvar_registro_turno', comando),
    });
    if (resposta.error) return erroRpc(resposta.error.code);
    if (resposta.data !== versao) return respostaDeErroEdge('servico_indisponivel');
    return sucesso({
      tipo_atividade: entrada.tipo_atividade,
      descricao: entrada.descricao,
      compartilhar_com_familia: entrada.compartilhar_com_familia,
      versao,
    });
  };
}
