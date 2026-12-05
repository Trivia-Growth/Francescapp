import { z } from 'zod';
import { uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import { conteudoPlanoSchema } from '../../../packages/contracts/src/plano-cuidado.ts';
import {
  caminhosProgressoObjetivos,
  comandoProgressoObjetivosSchema,
  progressoObjetivosSchema,
  registroProgressoObjetivosSchema,
} from '../../../packages/contracts/src/progresso-objetivos.ts';
import { campoCifradoSchema } from '../../../packages/contracts/src/rpc.ts';
import {
  criarContextoAuthNativo,
  credencialAuthRejeitada,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonLimitado } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

const erros = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();
const versao = z.number().int().min(1).max(2147483647);
const nivelCifrado = z
  .object({
    revisao_versao: versao,
    nivel: z.number().int().min(-2).max(2),
    registrado_em: z.iso.datetime({ offset: true }),
    id: uuidSchema.optional(),
    autor_usuario_id: uuidSchema.optional(),
    observacao: campoCifradoSchema.nullable().optional(),
  })
  .strict();
const leituraCifrada = z
  .object({
    objetivos: z
      .object({
        objetivo_id: uuidSchema,
        registro_id: uuidSchema,
        versao,
        conteudo: campoCifradoSchema,
        publico: z.boolean(),
        niveis: nivelCifrado.array().max(24),
      })
      .strict()
      .array()
      .max(100),
  })
  .strict();
type Cifra = Awaited<ReturnType<typeof carregarCofreNativo>>['cifra'];

/** Decifra só o que a tela usa: descrição, estado e medida do objetivo vigente. */
async function projetar(
  leitura: z.infer<typeof leituraCifrada>,
  pacienteId: string,
  familia: boolean,
  cifra: () => Promise<Cifra>,
) {
  if (!leitura.objetivos.length) return progressoObjetivosSchema.parse({ objetivos: [] });
  const chave = await cifra();
  const objetivos = await Promise.all(
    leitura.objetivos.map(async (item) => {
      const { objetivo } = conteudoPlanoSchema.parse(
        JSON.parse(
          await chave.decifrar(item.conteudo, {
            tabela: 'cadastro.objetivo_cuidado_versao',
            paciente_id: pacienteId,
            objetivo_id: item.objetivo_id,
            registro_id: item.registro_id,
            versao: item.versao,
            campo: 'conteudo',
            formato: 1,
          }),
        ),
      );
      const niveis = await Promise.all(
        item.niveis.map(async ({ id, observacao, ...nivel }) =>
          familia
            ? {
                revisao_versao: nivel.revisao_versao,
                nivel: nivel.nivel,
                registrado_em: nivel.registrado_em,
              }
            : {
                ...nivel,
                observacao:
                  observacao && id
                    ? await chave.decifrar(observacao, {
                        tabela: 'cadastro.nivel_objetivo',
                        registro_id: id,
                        campo: 'observacao',
                        formato: 1,
                      })
                    : null,
              },
        ),
      );
      return {
        objetivo_id: item.objetivo_id,
        descricao: objetivo.descricao,
        estado: objetivo.estado,
        medida: objetivo.medida ?? null,
        ...(familia ? {} : { publico: item.publico }),
        niveis,
      };
    }),
  );
  return progressoObjetivosSchema.parse({ objetivos });
}

export function criarRotaProgressoObjetivos(fonte: FonteDeConfiguracao): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao, { padrao, parametros }) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erros>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    const familia = padrao === caminhosProgressoObjetivos.familia;
    const gravar = requisicao.method === 'POST' && !familia;
    if (requisicao.method !== 'GET' && !gravar) return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    if (url.search || url.hash) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const paciente = uuidSchema.safeParse(parametros.paciente_id);
    if (!paciente.success) return erro('entrada_invalida');
    const sessaoId = sessao.data.toLowerCase();
    const pacienteId = paciente.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(15_000)]);

    let enviada = false;
    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      let comando: z.infer<typeof comandoProgressoObjetivosSchema> | undefined;
      if (gravar) {
        if (
          request.headers.get('origin') !== contexto.origem ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        try {
          comando = comandoProgressoObjetivosSchema.parse(await lerJsonLimitado(request, 32_768));
        } catch {
          return erro('entrada_invalida');
        }
      }
      const usuario = await contexto.cliente.auth.getUser();
      signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (usuario.error)
        return erro(
          credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
        );
      if (!usuario.data.user) return erro('nao_autenticado');

      let cofre: Awaited<ReturnType<typeof carregarCofreNativo>> | undefined;
      const cofreDaRota = async () => {
        cofre ??= await carregarCofreNativo(
          deps.pool,
          deps.referencias,
          deps.keyIdAtestado,
          signal,
        );
        return cofre;
      };
      const operacao = gravar ? 'registrar' : familia ? 'familia' : 'consultar';
      let entrada: Record<string, unknown> = { paciente_id: pacienteId };
      if (comando) {
        const { atestador, cifra } = await cofreDaRota();
        const niveis = await Promise.all(
          comando.niveis.map(async ({ observacao, ...item }) => {
            const id = crypto.randomUUID();
            return {
              id,
              ...item,
              ...(observacao
                ? {
                    observacao: await cifra.cifrar(observacao, {
                      tabela: 'cadastro.nivel_objetivo',
                      registro_id: id,
                      campo: 'observacao',
                      formato: 1,
                    }),
                  }
                : {}),
            };
          }),
        );
        const agora = Date.now();
        const atestar = (acao: string, dados: Record<string, unknown>) =>
          atestador.atestarEntrada(
            {
              key_id: deps.keyIdAtestado,
              emitido_em: new Date(agora).toISOString(),
              expira_em: new Date(agora + 30_000).toISOString(),
              request_id: requestId,
              usuario_id: usuario.data.user.id,
              session_id: sessaoId,
              operacao: acao,
            },
            dados,
          );
        const dados = { paciente_id: pacienteId, versao: comando.versao, niveis };
        const revisao = { paciente_id: pacienteId, versao: comando.versao };
        const [prova, provaRevisao] = await Promise.all([
          atestar('api.progresso_objetivos.registrar', dados),
          atestar('api.revisao_plano.registrar', revisao),
        ]);
        entrada = {
          entrada: { ...dados, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
          revisao: {
            entrada: { ...revisao, atestado: provaRevisao.atestado },
            entrada_canonica: provaRevisao.entradaCanonica,
            dados_canonicos: provaRevisao.dadosCanonicos,
          },
        };
      }
      signal.throwIfAborted();
      enviada = gravar;
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('progresso_objetivos', {
          p_sessao_id: sessaoId,
          p_request_id: requestId,
          p_operacao: operacao,
          p_comando: entrada,
        })
        .abortSignal(signal);
      signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (resposta.error)
        return erro(
          resposta.status === 401
            ? 'nao_autenticado'
            : enviada
              ? 'pendencia_externa'
              : 'servico_indisponivel',
        );
      const recusa = erros.safeParse(resposta.data);
      if (recusa.success) return erro(recusa.data.erro.codigo);

      const cifra = async () => (await cofreDaRota()).cifra;
      let dados: unknown;
      if (gravar) {
        const registro = z
          .object({ revisao: z.unknown(), progresso: leituraCifrada })
          .strict()
          .parse(resposta.data);
        dados = registroProgressoObjetivosSchema.parse({
          revisao: registro.revisao,
          progresso: await projetar(registro.progresso, pacienteId, false, cifra),
        });
      } else {
        dados = await projetar(leituraCifrada.parse(resposta.data), pacienteId, familia, cifra);
      }
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch {
      return erro(enviada ? 'pendencia_externa' : 'servico_indisponivel');
    }
  };
}
