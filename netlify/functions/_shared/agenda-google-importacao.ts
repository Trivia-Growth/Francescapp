import { isDeepStrictEqual } from 'node:util';
import { criarErroPublicoSemCampos } from '../../../packages/contracts/src/erros.ts';
import { campoCifradoSchema } from '../../../packages/contracts/src/rpc.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import {
  listaImportacaoAgendaSchema,
  pedidoImportacaoAgendaSchema,
  type PedidoImportacaoAgenda,
} from '../../../packages/contracts/src/agenda-google-importacao.ts';
import { CompactEncrypt, compactDecrypt } from 'jose';
import { z } from 'zod';
import { criarExecutorCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { criarLeituraImportacaoAgenda } from '../../../supabase/functions/_shared/agenda-google-importacao-leitura.ts';
import {
  escopoImportacaoAgenda,
  renovarAcessoAgenda,
} from '../../../supabase/functions/_shared/agenda-google-oauth.ts';
import { criarStateAgenda } from '../../../supabase/functions/_shared/agenda-google-state.ts';
import {
  SessaoImportacaoAgendaEncerrada,
  transacaoEspelho,
} from '../../../supabase/functions/_shared/agenda-espelho/postgres.ts';
import { criarInfraGoogleJwks } from '../../../supabase/functions/_shared/identidade/google-jwks.ts';
import { autorizarOperacaoNativa } from './auth-nativo/operacao-protegida.ts';
import { cookieAgendaBemFormado, criarCookieAgenda } from './agenda-google-cookie.ts';
import { processarConexaoAgenda } from './agenda-google-conexao-handler.ts';
import {
  conferirInscricaoHospedada,
  destinoD8Confere,
  type ContextoImportacaoHospedada,
} from './agenda-google-importacao-hospedada.ts';
import { conferirInscricao } from './agenda-google-importacao-restricao.ts';
import { lerPilotoImportacaoAgenda } from './agenda-google-importacao-piloto.ts';
import { derivarChavesAgendaGoogle } from './chaves-agenda-google.ts';
import type { DependenciasNativas } from './configurar-dependencias-nativas.ts';
import { lerJsonLimitado } from './ler-json-ate-8-kib.ts';
import { lerSegredoIntegracao } from './segredo-integracao.ts';

const jwks = criarInfraGoogleJwks();
const caminho = '/api/agenda/google/importacao';
const callback = '/api/agenda/google/callback';
const conectar = '/api/agenda/google/conectar';
const headers = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

const listaCifrada = listaImportacaoAgendaSchema.omit({ disponivel: true }).extend({
  itens: z.array(
    listaImportacaoAgendaSchema.shape.itens.element
      .omit({ titulo: true })
      .extend({ tituloCifrado: campoCifradoSchema }),
  ),
});
const geracaoAgenda = z.string().regex(/^\d{1,19}$/);
const leituraCifrada = z.object({ lista: listaCifrada, geracao: geracaoAgenda.nullable() });
const aad = (id: string) =>
  ({
    tabela: 'identidade.agenda_importacao_compromisso',
    registro_id: id,
    campo: 'titulo',
    formato: 1,
  }) as const;

const credencial = z.object({
  id: z.uuid().nullable(),
  geracao: geracaoAgenda,
  refresh: z.string().min(1).max(4096),
  evento: z.string().nullable(),
  revisaoLocal: z.string().nullable(),
});

const selecao = z.object({
  inscricaoId: z.uuid(),
  sessaoId: z.uuid(),
  usuarioId: z.uuid(),
  geracao: z.string(),
  evento: z.string(),
  id: z.uuid().optional(),
  acao: z.enum(['importar', 'atualizar', 'cancelar']),
  revisao: z.string().optional(),
  revisaoLocal: z.string().optional(),
  expira: z.number(),
});

export function pedidoImportacaoAgenda(request: Request): boolean {
  const url = new URL(request.url);
  if (url.pathname === callback) {
    const states = url.searchParams.getAll('state');
    if (
      request.method !== 'GET' ||
      request.headers.has('x-ffcm-agenda-importacao') ||
      states.length !== 1
    )
      return true;

    // Só encaminhar aos outros fluxos quando state, cookie e finalidade forem coerentes.
    const cookie = request.headers.get('cookie') ?? '';
    const [state = ''] = states;
    if (/^espelho_[\w-]{43}$/.test(state)) {
      const finalidade = request.headers.get('x-ffcm-agenda-institucional');
      return (
        (finalidade !== null && finalidade !== '1') ||
        !cookieAgendaBemFormado(cookie, 'institucional')
      );
    }
    return (
      request.headers.has('x-ffcm-agenda-institucional') ||
      state.startsWith('importar_') ||
      state.startsWith('espelho_') ||
      !/^[\w-]{43}$/.test(state) ||
      !cookieAgendaBemFormado(cookie, 'legado')
    );
  }
  return (
    url.pathname === caminho ||
    (url.pathname === conectar && request.headers.has('x-ffcm-agenda-importacao'))
  );
}

type Identidade = { usuarioId: string; sessaoId: string };
const sessaoEncerrada = () =>
  Response.json(criarErroPublicoSemCampos('nao_autenticado', crypto.randomUUID()), {
    status: 401,
    headers,
  });
const semPermissao = () =>
  Response.json(criarErroPublicoSemCampos('sem_permissao', crypto.randomUUID()), {
    status: 403,
    headers,
  });
const indisponivel = () =>
  Response.json(criarErroPublicoSemCampos('servico_indisponivel', crypto.randomUUID()), {
    status: 503,
    headers,
  });
const listaIndisponivel = () =>
  Response.json({ disponivel: false, conectada: false, itens: [] }, { headers });

type Dependencias = Omit<DependenciasNativas, 'fonte'>;

export async function comporImportacaoAgenda(
  request: Request,
  fonte: FonteDeConfiguracao,
  obterDependencias: () => Dependencias,
  origem: string,
  hospedada?: ContextoImportacaoHospedada,
): Promise<Response> {
  try {
    return await atenderImportacaoAgenda(request, fonte, obterDependencias, origem, hospedada);
  } catch (erro) {
    if (erro instanceof SessaoImportacaoAgendaEncerrada) return sessaoEncerrada();
    throw erro;
  }
}

async function atenderImportacaoAgenda(
  request: Request,
  fonte: FonteDeConfiguracao,
  obterDependencias: () => Dependencias,
  origem: string,
  hospedada?: ContextoImportacaoHospedada,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.origin !== origem) return new Response(null, { status: 403, headers });
  const retornoOAuth = url.pathname === callback;
  if (request.headers.has('x-ffcm-agenda-institucional')) return semPermissao();
  if (
    retornoOAuth
      ? request.method !== 'GET'
      : request.method !== 'POST' ||
        url.search ||
        request.headers.get('origin') !== origem ||
        (url.pathname === conectar && request.headers.get('x-ffcm-agenda-importacao') !== '1')
  )
    return semPermissao();

  if (
    retornoOAuth &&
    (request.headers.has('x-ffcm-agenda-importacao') ||
      url.searchParams.getAll('state').length !== 1 ||
      !/^importar_[\w-]{43}$/.test(url.searchParams.get('state') ?? '') ||
      !cookieAgendaBemFormado(request.headers.get('cookie') ?? '', 'pessoal'))
  )
    return indisponivel();
  if (hospedada?.estado === 'incompativel') return indisponivel();
  const administrada = hospedada;
  const piloto = lerPilotoImportacaoAgenda(fonte, origem);
  const pilotoAtivo = () =>
    administrada
      ? Boolean(
          fonte.FFCM_AGENDA_IMPORTACAO_HOSPEDADA === 'true' &&
            administrada.ingresso &&
            administrada.conferirAuth,
        )
      : piloto.estado === 'configurado' && piloto.local;
  const dependencias = () => {
    if (piloto.estado === 'incompativel') throw new Error();
    const deps = obterDependencias();
    if (piloto.estado === 'configurado') {
      const opcoes = deps.pool.options as Readonly<Record<string, unknown>>;
      if (Object.entries(piloto.destino).some(([campo, valor]) => opcoes[campo] !== valor))
        throw new Error();
    }
    return deps;
  };

  // O alvo hospedado e o slot da fixture são conferidos antes mesmo da consulta de sessão.
  // A dependência por pedido é reutilizada nas transações e sua construção não abre o socket.
  if (administrada && !destinoD8Confere(administrada.alvo, dependencias().pool.options))
    return indisponivel();
  if (piloto.estado !== 'desligado' && piloto.local) dependencias();

  let identidade: Identidade | undefined;
  if (!retornoOAuth) {
    const acesso = await autorizarOperacaoNativa(request, fonte);
    if (acesso.estado === 'servico_indisponivel') return indisponivel();
    if (acesso.estado !== 'autorizado') return sessaoEncerrada();
    if (acesso.sessao.usuario.perfil !== 'profissional') return semPermissao();
    identidade = { usuarioId: acesso.sessao.usuario.id, sessaoId: acesso.sessao.session_id };
  }

  let inscricaoId: string | undefined;
  const executar = (identidade: Identidade, acao: string, dados: object = {}) => {
    const alvo = acao === 'retirar' || acao === 'desconectar' ? undefined : administrada?.alvo;
    const destino = alvo && { ref: alvo.ref, revisaoDeploy: alvo.revisaoDeploy };
    return transacaoEspelho(
      dependencias().pool,
      'ffcmapp_agenda_importacao_executor',
      async (db) => {
        const result = await db.query(
          'select identidade.agenda_importacao_piloto($1::uuid,$2::uuid,$3::text,$4::jsonb) as resultado',
          [
            identidade.usuarioId,
            identidade.sessaoId,
            acao,
            JSON.stringify({ ...dados, ...destino, origem: alvo?.origem ?? origem, inscricaoId }),
          ],
        );
        return result.rows[0]?.resultado;
      },
      alvo ? 'read committed' : undefined,
    );
  };

  const conferir = async (titular: Identidade, ponto: Parameters<typeof conferirInscricao>[2]) => {
    if (!pilotoAtivo()) return false;
    const ler = () => executar(titular, 'evidencias');
    const id = administrada
      ? await conferirInscricaoHospedada(administrada, titular, ponto, ler, inscricaoId)
      : await conferirInscricao(fonte, titular, ponto, ler, inscricaoId);
    if (!id) return false;
    inscricaoId = id;
    return true;
  };

  const lerLista = (identidade: Identidade, periodo: { inicio: string; fim: string }) =>
    transacaoEspelho(dependencias().pool, 'ffcmapp_agenda_importacao_executor', async (db) => {
      // A mesma transação autoriza o titular e fixa a geração, sem devolver o refresh ao runtime.
      const resultado = await db.query(
        `with leitura as materialized (
           select identidade.agenda_importacao_piloto($1::uuid,$2::uuid,'lista_local',$3::jsonb) as dados
         )
         select dados->'lista' as lista, dados->>'geracao' as geracao from leitura`,
        [identidade.usuarioId, identidade.sessaoId, JSON.stringify(periodo)],
      );
      const { lista, geracao } = leituraCifrada.parse(resultado.rows[0]);
      if (lista.conectada !== (geracao !== null)) throw new Error();
      return { lista, geracao, itensPorId: new Map(lista.itens.map((item) => [item.id, item])) };
    });

  const obterCifra = async () => {
    const { pool, referencias, keyIdAtestado } = dependencias();
    return (await carregarCofreNativo(pool, referencias, keyIdAtestado, request.signal)).cifra;
  };
  const carregarOAuth = async () => {
    const { pool, referencias } = dependencias();
    const [clientId, clientSecret, textoChave] = await Promise.all([
      lerSegredoIntegracao(pool, 'ffcmapp.integracao.google_importacao_client_id'),
      lerSegredoIntegracao(pool, 'ffcmapp.integracao.google_importacao_client_secret'),
      criarExecutorCofrePostgres(pool).executar('identidade.ler_chave_cifra_vault', {
        p_referencia: referencias.referenciaHmac,
      }),
    ]);
    if (typeof textoChave !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(textoChave))
      throw new Error();
    return {
      textoChave,
      oauth: {
        clientId,
        clientSecret,
        redirectUri: `${origem}${callback}`,
        escopos: [escopoImportacaoAgenda],
        prefixoState: 'importar_' as const,
      },
    };
  };
  let entrada:
    | Extract<PedidoImportacaoAgenda, { acao: 'previa' | 'aceitar' | 'conferir' }>
    | undefined;
  if (url.pathname === caminho && identidade) {
    const validado = pedidoImportacaoAgendaSchema.safeParse(
      await lerJsonLimitado(request, 8192).catch(() => null),
    );
    if (!validado.success) return new Response(null, { status: 400, headers });
    const entradaLocal = validado.data;
    if ('inicio' in entradaLocal) {
      const intervalo = Date.parse(entradaLocal.fim) - Date.parse(entradaLocal.inicio);
      if (intervalo <= 0 || intervalo > 31 * 86_400_000)
        return new Response(null, { status: 400, headers });
    }
    if (entradaLocal.acao === 'desconectar') {
      await executar(identidade, 'desconectar');
      return Response.json({ ok: true }, { headers });
    }
    if (entradaLocal.acao === 'retirar') {
      await executar(identidade, 'retirar', entradaLocal);
      return Response.json({ ok: true }, { headers });
    }
    if (entradaLocal.acao === 'listar') {
      try {
        const { lista, geracao, itensPorId } = await lerLista(identidade, entradaLocal);
        const oferta = async () => {
          try {
            return await conferir(identidade, { etapa: 'listar', geracao });
          } catch (erro) {
            if (erro instanceof SessaoImportacaoAgendaEncerrada) throw erro;
            return false;
          }
        };
        const habilitada =
          (await oferta()) &&
          (await carregarOAuth().then(
            () => true,
            () => false,
          ));
        const cifra = lista.itens.length ? await obterCifra() : undefined;
        const itens = cifra
          ? await Promise.all(
              lista.itens.map(async ({ tituloCifrado, ...item }) => ({
                ...item,
                titulo: await cifra.decifrar(tituloCifrado, aad(item.id)),
              })),
            )
          : [];
        const disponivel = habilitada && (await oferta());
        const atual = await lerLista(identidade, entradaLocal);
        if (atual.geracao !== geracao || !isDeepStrictEqual(itensPorId, atual.itensPorId))
          return listaIndisponivel();
        return Response.json({ disponivel, conectada: lista.conectada, itens }, { headers });
      } catch (erro) {
        if (erro instanceof SessaoImportacaoAgendaEncerrada) throw erro;
        return listaIndisponivel();
      }
    }
    entrada = entradaLocal;
  }
  if (!pilotoAtivo()) return indisponivel();
  if (
    identidade &&
    !(await conferir(identidade, entrada ? { etapa: entrada.acao } : { etapa: 'inicio' }))
  )
    return semPermissao();
  const { oauth, textoChave } = await carregarOAuth();
  const chave = Uint8Array.from(atob(textoChave), (item) => item.charCodeAt(0));
  const chaves = await derivarChavesAgendaGoogle(chave);
  chave.fill(0);
  if (!entrada || !identidade) {
    const autorizarRetorno = async (pedido: Request) => {
      const atual = await autorizarOperacaoNativa(pedido, fonte);
      if (administrada && atual.estado !== 'autorizado' && atual.estado !== 'servico_indisponivel')
        throw new SessaoImportacaoAgendaEncerrada();
      if (atual.estado !== 'autorizado' || atual.sessao.usuario.perfil !== 'profissional')
        return null;
      const titular = { usuarioId: atual.sessao.usuario.id, sessaoId: atual.sessao.session_id };
      return (await conferir(titular, { etapa: administrada ? 'callback' : 'inicio' }))
        ? titular
        : null;
    };
    return processarConexaoAgenda(request, {
      origem,
      retorno: '/#agenda',
      oauth,
      async autorizar(pedido) {
        if (!retornoOAuth) return pilotoAtivo() ? (identidade ?? null) : null;
        return autorizarRetorno(pedido);
      },
      ...(administrada && {
        async conferirAposState(pedido: Request, titular: Identidade) {
          const atual = await autorizarRetorno(pedido);
          return atual?.usuarioId === titular.usuarioId && atual.sessaoId === titular.sessaoId;
        },
      }),
      validacao: (nonce) => ({
        audienciaEsperada: oauth.clientId,
        dominioWorkspace: null,
        nonceEsperado: nonce,
        chaveDeVerificacao: jwks.chaveDeVerificacao,
      }),
      cookie: criarCookieAgenda(chaves.cookieImportacao, 'importacao'),
      state: criarStateAgenda(chaves.stateImportacao, {
        async registrar(dados) {
          await executar(dados, 'registrar', dados);
        },
        async consumir(dados) {
          return z
            .object({ selado: z.string(), geracao: z.string() })
            .nullable()
            .parse(await executar(dados, 'consumir', dados));
        },
      }),
      async salvar(refresh, geracao, titular, subject) {
        if (
          !subject ||
          !(await conferir(titular, { etapa: 'retorno', subjectVerificado: subject }))
        )
          throw new Error();
        await executar(titular, 'conectar', { refresh, geracao, subject });
      },
    });
  }
  const atual = identidade;
  const conexao = credencial.parse(
    await executar(atual, 'credencial', entrada.acao === 'conferir' ? { id: entrada.id } : {}),
  );
  const etapa = entrada.acao;
  const confirmarConexao = async () => {
    if (!(await conferir(atual, { etapa, geracao: conexao.geracao }))) throw new Error();
  };
  const carregarGoogle = async () => {
    await confirmarConexao();
    const acesso = await renovarAcessoAgenda(oauth, conexao.refresh);
    return criarLeituraImportacaoAgenda(acesso, async (url, init) => {
      await confirmarConexao();
      return fetch(url, init);
    });
  };
  const emitir = (
    dados: Omit<z.infer<typeof selecao>, keyof Identidade | 'geracao' | 'expira' | 'inscricaoId'>,
  ) =>
    new CompactEncrypt(
      new TextEncoder().encode(
        JSON.stringify({
          ...dados,
          ...atual,
          inscricaoId,
          geracao: conexao.geracao,
          expira: Date.now() + 5 * 60_000,
        }),
      ),
    )
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM', typ: 'ffcm-agenda-importacao-previa' })
      .encrypt(chaves.previaImportacao);

  if (entrada.acao === 'aceitar') {
    let escolhido: z.infer<typeof selecao>;
    try {
      const { plaintext, protectedHeader } = await compactDecrypt(
        entrada.comprovante,
        chaves.previaImportacao,
        {
          keyManagementAlgorithms: ['dir'],
          contentEncryptionAlgorithms: ['A256GCM'],
        },
      );
      if (protectedHeader.typ !== 'ffcm-agenda-importacao-previa') throw new Error();
      escolhido = selecao.parse(JSON.parse(new TextDecoder().decode(plaintext)));
    } catch {
      return new Response(null, { status: 400, headers });
    }
    if (
      escolhido.inscricaoId !== inscricaoId ||
      escolhido.usuarioId !== atual.usuarioId ||
      escolhido.sessaoId !== atual.sessaoId ||
      escolhido.geracao !== conexao.geracao ||
      escolhido.expira <= Date.now()
    )
      return new Response(null, { status: 409, headers });
    const google = await carregarGoogle();
    const evento = await google.consultar(escolhido.evento);
    if (
      !evento ||
      (evento.cancelado
        ? escolhido.acao !== 'cancelar'
        : escolhido.acao === 'cancelar' || evento.revisao !== escolhido.revisao)
    )
      return new Response(null, { status: 409, headers });
    if (escolhido.expira <= Date.now()) return new Response(null, { status: 409, headers });
    if (!pilotoAtivo()) return indisponivel();
    if (evento.cancelado) {
      if (administrada) await confirmarConexao();
      await executar(atual, 'cancelar', escolhido);
    } else {
      const id = escolhido.acao === 'importar' ? crypto.randomUUID() : escolhido.id;
      if (!id) throw new Error();
      const cifra = await obterCifra();
      const tituloCifrado = await cifra.cifrar(evento.titulo, aad(id));
      if (!pilotoAtivo()) return indisponivel();
      if (administrada) await confirmarConexao();
      await executar(atual, escolhido.acao, {
        ...escolhido,
        id,
        inicio: evento.inicio,
        fim: evento.fim,
        tituloCifrado,
      });
    }
    return Response.json({ ok: true }, { headers });
  }

  const google = await carregarGoogle();
  if (entrada.acao === 'previa') {
    const itens = (await google.listar(entrada.inicio, entrada.fim)).filter(
      (item) => !item.cancelado,
    );
    if (!pilotoAtivo()) return indisponivel();
    const ids = new Set(
      z.array(z.string()).parse(
        await executar(atual, 'filtrar', {
          geracao: conexao.geracao,
          eventos: itens.map((item) => item.id),
        }),
      ),
    );
    const previa = await Promise.all(
      itens
        .filter((item) => ids.has(item.id))
        .map(async (item) => ({
          titulo: item.titulo,
          inicio: item.inicio,
          fim: item.fim,
          comprovante: await emitir({ evento: item.id, revisao: item.revisao, acao: 'importar' }),
        })),
    );
    await confirmarConexao();
    return Response.json({ itens: previa }, { headers });
  }

  if (!conexao.id || !conexao.evento || !conexao.revisaoLocal) throw new Error();
  const evento = await google.consultar(conexao.evento);
  await confirmarConexao();
  if (!pilotoAtivo()) return indisponivel();
  if (!evento || (!evento.cancelado && evento.revisao === conexao.revisaoLocal))
    return Response.json({ estado: evento ? 'igual' : 'indisponivel' }, { headers });
  const acao = evento.cancelado ? 'cancelar' : 'atualizar';
  return Response.json(
    {
      estado: acao,
      ...(!evento.cancelado && { titulo: evento.titulo, inicio: evento.inicio, fim: evento.fim }),
      comprovante: await emitir({
        evento: evento.id,
        id: conexao.id,
        acao,
        revisaoLocal: conexao.revisaoLocal,
        revisao: !evento.cancelado ? evento.revisao : undefined,
      }),
    },
    { headers },
  );
}
