import { z } from 'zod';
import { campoCifradoSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { projetarPacienteBasicoExperimental } from '../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import { conteudoEvolucaoDiarioSchema } from '../../../packages/contracts/src/diario.ts';
import { codigosErro } from '../../../packages/contracts/src/erros.ts';
import { conteudoPlanoSchema } from '../../../packages/contracts/src/plano-cuidado.ts';
import { dadosPublicacaoFamilia } from '../../../packages/contracts/src/portal-familia.ts';
import { atividadesTurno } from '../../../packages/contracts/src/registro-turno.ts';
import { pacienteBasicoRpcSaidaSchema } from '../../../packages/contracts/src/rpc.ts';
import {
  caminhosRelatorioMensal,
  comandoRelatorioMensalSchema,
  gravacaoRelatorioMensalSchema,
  lembreteRelatorioMensalSchema,
  listaRelatorioMensalSchema,
  relatorioMensalFamiliaSchema,
} from '../../../packages/contracts/src/relatorio-mensal.ts';
import { aadPublicacao } from '../../../netlify/functions/_shared/acompanhamento-familia.ts';
import { criarContextoAuthNativo } from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import {
  servicoAtivo,
  textoConfigurado,
} from '../../../netlify/functions/_shared/configuracao-servidor.ts';
import { lerJsonLimitado } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import {
  criarPortaRedacaoOpenRouter,
  dataCivilSaoPaulo,
  type ItemPublicavel,
  MODELO_RELATORIO_PADRAO,
  MODELOS_RELATORIO_ACEITOS,
  type PortaRedacaoRelatorio,
  redigirRascunho,
} from '../../../netlify/functions/_shared/relatorio-mensal-redacao.ts';
import { lerSegredoIntegracao } from '../../../netlify/functions/_shared/segredo-integracao.ts';
import type { AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';
import { verificarTokenAcesso } from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';

/** J11 · FR-109 (E12, domínio exclusivo da agregadora). A Edge valida sessão, origem e
 * esquema; a RPC `api.relatorio_mensal_familia` revalida a sessão, a assinatura das mutações,
 * o CM vigente e o vínculo. O pacote, o prompt e o texto nunca são registrados. */

const REFERENCIA_CHAVE = 'ffcmapp.integracao.openrouter';
const erros = z.object({ erro: z.object({ codigo: z.enum(codigosErro) }).strict() }).strict();
const conteudo = z
  .object({
    registro_id: uuidSchema,
    versao: z.number().int().positive(),
    envelope: campoCifradoSchema,
  })
  .strict();
const listaPrivada = listaRelatorioMensalSchema
  .extend({
    relatorios: listaRelatorioMensalSchema.shape.relatorios.element
      .omit({ texto: true })
      .extend({ conteudo })
      .array()
      .max(24),
  })
  .strict();
const familiaPrivada = relatorioMensalFamiliaSchema
  .omit({ texto: true })
  .extend({ versao: z.number().int().positive(), conteudo })
  .strict()
  .array()
  .max(24);
const instante = z.iso.datetime({ offset: true });
const pacoteSchema = z
  .object({
    competencia: z.iso.date(),
    evolucoes: z
      .object({
        diario_registro_id: uuidSchema,
        registro_id: uuidSchema,
        versao: z.number().int().positive(),
        instante,
        conteudo: campoCifradoSchema,
      })
      .strict()
      .array()
      .max(120),
    turnos: z
      .object({
        turno_id: uuidSchema,
        versao: z.number().int().positive(),
        instante,
        tipo_atividade: z.string(),
        descricao: campoCifradoSchema,
      })
      .strict()
      .array()
      .max(120),
    objetivos: z
      .object({
        objetivo_id: uuidSchema,
        registro_id: uuidSchema,
        versao: z.number().int().positive(),
        instante,
        conteudo: campoCifradoSchema,
      })
      .strict()
      .array()
      .max(30),
    publicacoes: z
      .object({
        id: uuidSchema,
        revisao_id: uuidSchema,
        tipo: z.enum(['recado', 'compromisso']),
        instante,
        conteudo: campoCifradoSchema,
      })
      .strict()
      .array()
      .max(120),
  })
  .strict();

export function aadRelatorio(paciente_id: string, registro_id: string, versao: number) {
  return {
    tabela: 'cadastro.relatorio_mensal_familia_versao',
    paciente_id,
    registro_id,
    versao,
    campo: 'conteudo',
    formato: 1,
  } as const;
}

type Cifra = Awaited<ReturnType<typeof carregarCofreNativo>>['cifra'];

/** Reduz o pacote cifrado aos textos que a família já lê. Item que não abre ou não valida
 * (versão legada, chave retirada) fica fora, sem registrar conteúdo. */
export async function decifrarPacote(
  paciente_id: string,
  pacote: z.output<typeof pacoteSchema>,
  cifra: Pick<Cifra, 'decifrar'>,
): Promise<ItemPublicavel[]> {
  const tentar = async (fazer: () => Promise<ItemPublicavel | null>) => {
    try {
      return await fazer();
    } catch {
      return null;
    }
  };
  const itens = await Promise.all([
    ...pacote.objetivos.map((o) =>
      tentar(async () => {
        const { objetivo } = conteudoPlanoSchema.parse(
          JSON.parse(
            await cifra.decifrar(o.conteudo, {
              tabela: 'cadastro.objetivo_cuidado_versao',
              paciente_id,
              objetivo_id: o.objetivo_id,
              registro_id: o.registro_id,
              versao: o.versao,
              campo: 'conteudo',
              formato: 1,
            }),
          ),
        );
        // Mesmos campos que a família lê no Plano publicado; sem campos extras do catálogo.
        return {
          tipo: 'objetivo' as const,
          data: dataCivilSaoPaulo(o.instante),
          texto: `${objetivo.descricao} (${objetivo.area}; situação: ${objetivo.estado}). Progresso: ${objetivo.observacaoProgresso}`,
        };
      }),
    ),
    ...pacote.evolucoes.map((e) =>
      tentar(async () => {
        const claro = conteudoEvolucaoDiarioSchema.parse(
          JSON.parse(
            await cifra.decifrar(e.conteudo, {
              tabela: 'cadastro.diario_registro_versao',
              paciente_id,
              diario_registro_id: e.diario_registro_id,
              registro_id: e.registro_id,
              versao: e.versao,
              campo: 'conteudo',
              formato: 1,
            }),
          ),
        );
        const partes = [
          claro.atividade,
          claro.progresso,
          claro.observacoesCompartilhaveis,
          claro.orientacao,
          claro.proximoPasso,
        ].filter(Boolean);
        return {
          tipo: 'evolucao' as const,
          // Item 35, A3: a data contada é a do atendimento ("4/12" registrado em 5/12); o
          // mês continua sendo o do registro (decisão da coordenação, 07/12/2026).
          data: claro.data,
          registrado: dataCivilSaoPaulo(e.instante),
          texto: `${claro.area}: ${partes.join(' ') || 'registro da equipe.'}`,
        };
      }),
    ),
    ...pacote.turnos.map((t) =>
      tentar(async () => {
        const descricao = await cifra.decifrar(t.descricao, {
          tabela: 'cadastro.turno_registro',
          paciente_id,
          turno_id: t.turno_id,
          registro_id: t.turno_id,
          versao: t.versao,
          campo: 'descricao_familiar',
          formato: 1,
        });
        const rotulo =
          atividadesTurno[t.tipo_atividade as keyof typeof atividadesTurno] ?? 'Atendimento';
        return {
          tipo: 'turno' as const,
          data: dataCivilSaoPaulo(t.instante),
          texto: `${rotulo}: ${descricao}`,
        };
      }),
    ),
    ...pacote.publicacoes.map((p) =>
      tentar(async () => {
        const valor: unknown = JSON.parse(
          await cifra.decifrar(p.conteudo, aadPublicacao(p.revisao_id)),
        );
        const texto =
          p.tipo === 'recado'
            ? dadosPublicacaoFamilia.recado.parse(valor).texto
            : dadosPublicacaoFamilia.compromisso.parse(valor).titulo;
        return { tipo: p.tipo, data: dataCivilSaoPaulo(p.instante), texto };
      }),
    ),
  ]);
  return itens.filter((item): item is ItemPublicavel => item !== null);
}

export function criarRotaRelatorioMensal(
  fonte: FonteDeConfiguracao,
  portaTeste?: PortaRedacaoRelatorio,
): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao, { padrao, parametros }) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof erros>['erro']['codigo']) =>
      respostaDeErroEdge(codigo, requestId);
    const familia = padrao === caminhosRelatorioMensal.familia;
    const lembretes = padrao === caminhosRelatorioMensal.lembretes;
    const gravar = requisicao.method === 'POST' && !familia && !lembretes;
    if (requisicao.method !== 'GET' && !gravar) return erro('nao_encontrado');
    const url = new URL(requisicao.url);
    if (url.search || url.hash) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const paciente = uuidSchema.safeParse(parametros.paciente_id);
    if (!lembretes && !paciente.success) return erro('entrada_invalida');
    const sessaoId = sessao.data.toLowerCase();
    const pacienteId = paciente.data?.toLowerCase() ?? '';
    // Mais folga que as outras rotas: a geração pode esperar o provedor.
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(60_000)]);

    let enviada = false;
    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      let comando: z.infer<typeof comandoRelatorioMensalSchema> | undefined;
      if (gravar) {
        if (
          request.headers.get('origin') !== contexto.origem ||
          request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
            'application/json'
        )
          return erro('entrada_invalida');
        try {
          comando = comandoRelatorioMensalSchema.parse(await lerJsonLimitado(request, 32_768));
        } catch {
          return erro('entrada_invalida');
        }
      }
      const token = await verificarTokenAcesso(contexto, {
        verificarCancelamento: () => signal.throwIfAborted(),
      });
      if (token.estado !== 'autenticado') return erro(token.estado);
      const usuarioId = token.usuarioId;

      let cofreCarregado: ReturnType<typeof carregarCofreNativo> | undefined;
      const cofre = () => {
        cofreCarregado ??= carregarCofreNativo(
          deps.pool,
          deps.referencias,
          deps.keyIdAtestado,
          signal,
        );
        return cofreCarregado;
      };
      const chamar = async (
        operacao: string,
        entrada: Record<string, unknown>,
        escrita = false,
      ) => {
        signal.throwIfAborted();
        if (escrita) enviada = true;
        const resposta = await contexto.cliente
          .schema('api')
          .rpc('relatorio_mensal_familia', {
            p_sessao_id: sessaoId,
            p_request_id: requestId,
            p_operacao: operacao,
            p_comando: entrada,
          })
          .abortSignal(signal);
        signal.throwIfAborted();
        if (contexto.cookiesAlterados) return { falha: erro('nao_autenticado') };
        if (resposta.error)
          return {
            falha: erro(
              resposta.status === 401
                ? 'nao_autenticado'
                : escrita
                  ? 'pendencia_externa'
                  : 'servico_indisponivel',
            ),
          };
        const recusa = erros.safeParse(resposta.data);
        if (recusa.success) return { falha: erro(recusa.data.erro.codigo) };
        return { dados: resposta.data as unknown };
      };
      const responder = (dados: unknown) =>
        Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });

      if (lembretes) {
        const lido = await chamar('lembretes', {});
        if (lido.falha) return lido.falha;
        const itens = z
          .object({
            caso: pacienteBasicoRpcSaidaSchema,
            competencia: z.iso.date(),
            estado: z.enum(['rascunho', 'revisado']).nullable(),
          })
          .strict()
          .array()
          .max(200)
          .parse(lido.dados);
        if (!itens.length) return responder([]);
        const { cifra } = await cofre();
        return responder(
          await Promise.all(
            itens.map(async ({ caso, ...resto }) => {
              const pessoa = await projetarPacienteBasicoExperimental(caso, cifra);
              return lembreteRelatorioMensalSchema.parse({
                ...resto,
                paciente_id: pessoa.id,
                nome: pessoa.nome_preferencia ?? pessoa.nome,
              });
            }),
          ),
        );
      }

      if (!comando) {
        const lido = await chamar(familia ? 'familia' : 'listar', { paciente_id: pacienteId });
        if (lido.falha) return lido.falha;
        const { cifra } = await cofre();
        const abrir = (c: z.output<typeof conteudo>) =>
          cifra.decifrar(c.envelope, aadRelatorio(pacienteId, c.registro_id, c.versao));
        if (familia) {
          const itens = familiaPrivada.parse(lido.dados);
          return responder(
            await Promise.all(
              itens.map(async ({ conteudo: c, versao: _versao, ...resto }) =>
                relatorioMensalFamiliaSchema.parse({ ...resto, texto: await abrir(c) }),
              ),
            ),
          );
        }
        const lista = listaPrivada.parse(lido.dados);
        return responder(
          listaRelatorioMensalSchema.parse({
            ...lista,
            relatorios: await Promise.all(
              lista.relatorios.map(async ({ conteudo: c, ...resto }) => ({
                ...resto,
                texto: await abrir(c),
              })),
            ),
          }),
        );
      }

      const base = {
        paciente_id: pacienteId,
        competencia: comando.competencia,
        versao: comando.versao,
      };
      let dados: Record<string, unknown> = base;
      if (comando.acao !== 'publicar') {
        let texto: string;
        let extras: Record<string, unknown> = {};
        if (comando.acao === 'revisar') texto = comando.texto;
        else {
          const lido = await chamar('pacote', {
            paciente_id: pacienteId,
            competencia: comando.competencia,
          });
          if (lido.falha) return lido.falha;
          const pacote = pacoteSchema.parse(lido.dados);
          const { cifra } = await cofre();
          const itens = await decifrarPacote(pacienteId, pacote, cifra);
          const [iaAtiva, modelo] = await Promise.all([
            servicoAtivo(deps.pool, 'ffcm.relatorio_mensal.ia_ativa', false),
            textoConfigurado(
              deps.pool,
              'ffcm.relatorio_mensal.modelo',
              MODELO_RELATORIO_PADRAO,
              MODELOS_RELATORIO_ACEITOS,
            ),
          ]);
          const rascunho = await redigirRascunho({
            competencia: comando.competencia,
            itens,
            iaAtiva,
            modelo,
            // Prazo próprio do provedor: em tempo esgotado ainda sobra tempo para compilar,
            // cifrar e gravar dentro do prazo da rota.
            signal: AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
            porta: () =>
              portaTeste ??
              criarPortaRedacaoOpenRouter(() => lerSegredoIntegracao(deps.pool, REFERENCIA_CHAVE)),
          });
          texto = rascunho.texto;
          extras = {
            origem: rascunho.origem,
            modelo: rascunho.modelo,
            versao_prompt: rascunho.versao_prompt,
            itens: rascunho.itens,
          };
        }
        const registro = crypto.randomUUID();
        const { cifra } = await cofre();
        const envelope = await cifra.cifrar(
          texto,
          aadRelatorio(pacienteId, registro, comando.versao + 1),
        );
        dados = { ...base, registro_id: registro, conteudo: envelope, ...extras };
      }
      const { atestador } = await cofre();
      const agora = Date.now();
      const prova = await atestador.atestarEntrada(
        {
          key_id: deps.keyIdAtestado,
          emitido_em: new Date(agora).toISOString(),
          expira_em: new Date(agora + 30_000).toISOString(),
          request_id: requestId,
          usuario_id: usuarioId,
          session_id: sessaoId,
          operacao: `api.relatorio_mensal.${comando.acao}`,
        },
        dados,
      );
      const gravado = await chamar(
        comando.acao,
        {
          entrada: { ...dados, atestado: prova.atestado },
          entrada_canonica: prova.entradaCanonica,
          dados_canonicos: prova.dadosCanonicos,
        },
        true,
      );
      if (gravado.falha) return gravado.falha;
      return responder(gravacaoRelatorioMensalSchema.parse(gravado.dados));
    } catch {
      return erro(enviada ? 'pendencia_externa' : 'servico_indisponivel');
    }
  };
}
