import { z } from 'zod';
import { projetarPacienteBasicoExperimental } from '../../../packages/cadastro/src/projetar-paciente-experimental.ts';
import {
  consultaBuscaSchema,
  limiteResultadosBusca,
  normalizarTermoBusca,
  respostaBuscaSchema,
  type RespostaBusca,
  type TipoBusca,
} from '../../../packages/contracts/src/busca-global.ts';
import { codigoErroSchema, uuidSchema } from '../../../packages/contracts/src/comum.ts';
import { conteudoDocumentoSchema } from '../../../packages/contracts/src/documento-caso.ts';
import { redeCuidadoSchema } from '../../../packages/contracts/src/rede-cuidado.ts';
import {
  campoCifradoSchema,
  pacienteBasicoRpcSaidaSchema,
  type AdaptadorCifra,
} from '../../../packages/contracts/src/rpc.ts';
import {
  criarContextoAuthNativo,
  credencialAuthRejeitada,
} from '../../../netlify/functions/_shared/auth-nativo/cliente.ts';
import { carregarCofreNativo } from '../../../netlify/functions/_shared/cofre-nativo.ts';
import { lerJsonAte8KiB } from '../../../netlify/functions/_shared/ler-json-ate-8-kib.ts';
import type { AtenderDominio } from '../_shared/edge/agregadora.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { cabecalhosErroEdge, respostaDeErroEdge } from '../_shared/edge/erro-edge.ts';

const limiteCandidatos = 100;
// Vocabulário da projeção de compromissos da J5.
const tiposCompromisso = {
  sessao: 'Sessão',
  consulta: 'Consulta',
  visita: 'Visita',
  reuniao: 'Reunião',
} as const;
const diaEmSaoPaulo = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const dataEmSaoPaulo = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'short',
});
const registro = z.strictObject({
  id: uuidSchema,
  paciente_id: uuidSchema,
  registro_id: uuidSchema,
  versao: z.number().int().positive(),
  conteudo: campoCifradoSchema,
});
const candidatosSchema = z.strictObject({
  tem_extensao: z.boolean(),
  perfil: z.enum(['administrador', 'profissional', 'familia']),
  casos: pacienteBasicoRpcSaidaSchema
    .extend({ codigo: z.string().nullable() })
    .array()
    .max(limiteCandidatos + 1),
  documentos: registro.array().max(limiteCandidatos + 1),
  rede: registro.array().max(limiteCandidatos + 1),
  equipe: registro
    .omit({ registro_id: true, versao: true })
    .extend({ operacao_id: uuidSchema })
    .array()
    .max(limiteCandidatos + 1),
  compromissos: z
    .strictObject({
      id: uuidSchema,
      tipo: z.enum(['sessao', 'consulta', 'visita', 'reuniao']),
      inicio: z.iso.datetime({ offset: true }),
      caso: pacienteBasicoRpcSaidaSchema,
    })
    .array()
    .max(limiteCandidatos + 1)
    .nullable(),
});
const recusada = z.strictObject({ erro: z.strictObject({ codigo: codigoErroSchema }) });
async function buscarNosCandidatos(
  candidatos: z.infer<typeof candidatosSchema>,
  consulta: string,
  cifra: Pick<AdaptadorCifra, 'decifrar'>,
  signal: AbortSignal,
): Promise<RespostaBusca> {
  const itens: RespostaBusca['itens'] = [];
  const parcial = new Set<TipoBusca>();
  const contagem = new Map<TipoBusca, number>();
  const nomes = new Map<string, ReturnType<typeof projetarPacienteBasicoExperimental>>();
  function nomeDoCaso(dados: z.infer<typeof pacienteBasicoRpcSaidaSchema>) {
    const anterior = nomes.get(dados.paciente_id);
    if (anterior) return anterior;
    const consulta = projetarPacienteBasicoExperimental(dados, cifra);
    nomes.set(dados.paciente_id, consulta);
    return consulta;
  }
  const corresponde = (texto: string | null) =>
    texto && normalizarTermoBusca(texto).includes(consulta);
  const decifrarRegistro = async (
    item: z.infer<typeof registro>,
    tabela: 'cadastro.documento_caso_versao' | 'cadastro.rede_cuidado_versao',
  ): Promise<unknown> =>
    JSON.parse(
      await cifra.decifrar(item.conteudo, {
        tabela,
        paciente_id: item.paciente_id,
        registro_id: item.registro_id,
        versao: item.versao,
        campo: 'conteudo',
        formato: 1,
      }),
    );

  async function projetar<T>(
    tipo: TipoBusca,
    fonte: readonly T[],
    montar: (item: T) => Promise<RespostaBusca['itens']>,
  ) {
    if (fonte.length > limiteCandidatos) parcial.add(tipo);
    const candidatosLimitados = fonte.slice(0, limiteCandidatos);
    for (let indice = 0; indice < candidatosLimitados.length; indice += 12) {
      signal.throwIfAborted();
      if ((contagem.get(tipo) ?? 0) >= limiteResultadosBusca) break;
      const lote = candidatosLimitados.slice(indice, indice + 12);
      const resultados = await Promise.allSettled(lote.map(montar));
      for (const resultado of resultados) {
        if (resultado.status === 'rejected') {
          parcial.add(tipo);
          continue;
        }
        for (const item of resultado.value) {
          const quantidade = contagem.get(tipo) ?? 0;
          if (quantidade >= limiteResultadosBusca) break;
          contagem.set(tipo, quantidade + 1);
          itens.push(item);
        }
      }
    }
  }

  await projetar('caso', candidatos.casos, async ({ codigo, ...item }) => {
    const caso = await nomeDoCaso(item);
    const nome = caso.nome_preferencia ?? caso.nome;
    if (![caso.nome, caso.nome_preferencia, codigo].some(corresponde)) return [];
    return [
      {
        tipo: 'caso',
        paciente_id: caso.id,
        id: caso.id,
        rotulo: codigo ? `${nome} · ${codigo}` : nome,
        secao: candidatos.perfil === 'familia' ? 'dados' : 'visao',
      },
    ];
  });
  await projetar('pessoa', candidatos.rede, async (item) => {
    const rede = redeCuidadoSchema.parse(
      await decifrarRegistro(item, 'cadastro.rede_cuidado_versao'),
    );
    return rede
      .filter(({ nome }) => corresponde(nome))
      .map(({ id, nome }) => ({
        tipo: 'pessoa',
        paciente_id: item.paciente_id,
        id,
        rotulo: nome,
        secao: 'rede',
      }));
  });
  await projetar('pessoa', candidatos.equipe, async (item) => {
    const nome = await cifra.decifrar(item.conteudo, {
      tabela: 'identidade.acesso_gerenciado',
      registro_id: item.operacao_id,
      campo: 'nome',
      formato: 1,
    });
    return corresponde(nome)
      ? [
          {
            tipo: 'pessoa',
            paciente_id: item.paciente_id,
            id: item.id,
            rotulo: nome,
            secao: 'equipe',
          },
        ]
      : [];
  });
  await projetar('documento', candidatos.documentos, async (item) => {
    const { nome_visivel } = conteudoDocumentoSchema.parse(
      await decifrarRegistro(item, 'cadastro.documento_caso_versao'),
    );
    return corresponde(nome_visivel)
      ? [
          {
            tipo: 'documento',
            paciente_id: item.paciente_id,
            id: item.id,
            rotulo: nome_visivel,
            secao: 'documentos',
          },
        ]
      : [];
  });
  await projetar('compromisso', candidatos.compromissos ?? [], async (item) => {
    const caso = await nomeDoCaso(item.caso);
    const tipo = tiposCompromisso[item.tipo];
    const inicio = new Date(item.inicio);
    const data = dataEmSaoPaulo.format(inicio);
    if (![caso.nome, caso.nome_preferencia, tipo, data].some(corresponde)) return [];
    return [
      {
        tipo: 'compromisso',
        id: item.id,
        paciente_id: caso.id,
        rotulo: `${tipo} · ${caso.nome_preferencia ?? caso.nome} · ${data}`,
        dia: diaEmSaoPaulo.format(inicio),
      },
    ];
  });
  signal.throwIfAborted();
  return respostaBuscaSchema.parse({
    itens,
    parcial: [...parcial],
    compromissosDisponiveis: candidatos.tem_extensao,
  });
}

export function criarRotaBusca(fonte: FonteDeConfiguracao): AtenderDominio {
  const deps = configurarDependenciasEdge(fonte);
  return async (requisicao) => {
    const requestId = crypto.randomUUID();
    const erro = (codigo: z.infer<typeof codigoErroSchema>) =>
      respostaDeErroEdge(codigo, requestId);
    const url = new URL(requisicao.url);
    if (requisicao.method !== 'POST') return erro('nao_encontrado');
    if (url.search || url.hash) return erro('entrada_invalida');
    const sessao = uuidSchema.safeParse(requisicao.headers.get('x-sessao'));
    if (!sessao.success) return erro('nao_autenticado');
    const sessaoId = sessao.data.toLowerCase();
    const signal = AbortSignal.any([requisicao.signal, AbortSignal.timeout(12_000)]);
    try {
      const request = new Request(requisicao, { signal });
      const contexto = criarContextoAuthNativo(request, fonte);
      if (
        request.headers.get('origin') !== contexto.origem ||
        request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
          'application/json'
      )
        return erro('entrada_invalida');

      let consulta: z.infer<typeof consultaBuscaSchema>;
      try {
        consulta = consultaBuscaSchema.parse(await lerJsonAte8KiB(request));
      } catch {
        return erro('entrada_invalida');
      }
      const termo = normalizarTermoBusca(consulta.q);
      if (termo.length < 2) return erro('entrada_invalida');
      const usuario = await contexto.cliente.auth.getUser();
      signal.throwIfAborted();
      if (contexto.cookiesAlterados) return erro('nao_autenticado');
      if (usuario.error)
        return erro(
          credencialAuthRejeitada(usuario.error) ? 'nao_autenticado' : 'servico_indisponivel',
        );
      if (!usuario.data.user) return erro('nao_autenticado');
      const cofre = await carregarCofreNativo(
        deps.pool,
        deps.referencias,
        deps.keyIdAtestado,
        signal,
      );
      // O termo é usado somente em memória na Edge. A RPC recebe apenas a seleção de tipo.
      const entrada = { request_id: requestId, ...(consulta.tipo ? { tipo: consulta.tipo } : {}) };
      const agora = Date.now();
      const prova = await cofre.atestador.atestarEntrada(
        {
          key_id: deps.keyIdAtestado,
          emitido_em: new Date(agora).toISOString(),
          expira_em: new Date(agora + 30_000).toISOString(),
          request_id: requestId,
          usuario_id: usuario.data.user.id,
          session_id: sessaoId,
          operacao: 'api.busca_global',
        },
        entrada,
      );
      const resposta = await contexto.cliente
        .schema('api')
        .rpc('busca_global', {
          p_sessao_id: sessaoId,
          p_request_id: requestId,
          p_transporte: {
            entrada: { ...entrada, atestado: prova.atestado },
            entrada_canonica: prova.entradaCanonica,
            dados_canonicos: prova.dadosCanonicos,
          },
        })
        .abortSignal(signal);
      signal.throwIfAborted();
      if (contexto.cookiesAlterados || resposta.status === 401) return erro('nao_autenticado');
      if (resposta.error) return erro('servico_indisponivel');
      const recusa = recusada.safeParse(resposta.data);
      if (recusa.success) return erro(recusa.data.erro.codigo);
      const dados = await buscarNosCandidatos(
        candidatosSchema.parse(resposta.data),
        termo,
        cofre.cifra,
        signal,
      );
      return Response.json({ dados, request_id: requestId }, { headers: cabecalhosErroEdge });
    } catch {
      return erro('servico_indisponivel');
    }
  };
}
