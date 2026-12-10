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
import { criarCookieAgenda } from './agenda-google-cookie.ts';
import { processarConexaoAgenda } from './agenda-google-conexao-handler.ts';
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

const listaCifrada = listaImportacaoAgendaSchema.extend({
  itens: z.array(
    listaImportacaoAgendaSchema.shape.itens.element
      .omit({ titulo: true })
      .extend({ tituloCifrado: campoCifradoSchema }),
  ),
});
const aad = (id: string) =>
  ({
    tabela: 'identidade.agenda_importacao_compromisso',
    registro_id: id,
    campo: 'titulo',
    formato: 1,
  }) as const;

const credencial = z.object({
  id: z.uuid().nullable(),
  geracao: z.string().regex(/^\d{1,19}$/),
  refresh: z.string().min(1).max(4096),
  evento: z.string().nullable(),
  revisaoLocal: z.string().nullable(),
});

const selecao = z.object({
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
  if (url.pathname === callback)
    return /^importar_[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('state') ?? '');
  return (
    url.pathname === caminho ||
    (url.pathname === conectar && request.headers.get('x-ffcm-agenda-importacao') === '1')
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

export async function comporImportacaoAgenda(
  request: Request,
  fonte: FonteDeConfiguracao,
  deps: Omit<DependenciasNativas, 'fonte'>,
  origem: string,
): Promise<Response> {
  try {
    return await atenderImportacaoAgenda(request, fonte, deps, origem);
  } catch (erro) {
    if (erro instanceof SessaoImportacaoAgendaEncerrada) return sessaoEncerrada();
    throw erro;
  }
}

async function atenderImportacaoAgenda(
  request: Request,
  fonte: FonteDeConfiguracao,
  deps: Omit<DependenciasNativas, 'fonte'>,
  origem: string,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.origin !== origem) return new Response(null, { status: 403, headers });
  const autorizar = async (entrada: Request): Promise<Identidade | null> => {
    const atual = await autorizarOperacaoNativa(entrada, fonte);
    if (atual.estado !== 'autorizado' || atual.sessao.usuario.perfil !== 'profissional')
      return null;
    return { usuarioId: atual.sessao.usuario.id, sessaoId: atual.sessao.session_id };
  };
  const executar = (identidade: Identidade, acao: string, dados: object = {}) =>
    transacaoEspelho(deps.pool, 'ffcmapp_agenda_importacao_executor', async (db) => {
      const result = await db.query(
        'select identidade.agenda_importacao_comando($1::uuid,$2::uuid,$3::text,$4::jsonb) as resultado',
        [identidade.usuarioId, identidade.sessaoId, acao, JSON.stringify(dados)],
      );
      return result.rows[0]?.resultado;
    });

  const obterCifra = async () =>
    (await carregarCofreNativo(deps.pool, deps.referencias, deps.keyIdAtestado, request.signal))
      .cifra;
  let identidade: Identidade | null = null;
  let entrada: PedidoImportacaoAgenda | undefined;
  if (url.pathname === caminho) {
    if (request.method !== 'POST' || url.search || request.headers.get('origin') !== origem)
      return new Response(null, { status: 403, headers });
    const acesso = await autorizarOperacaoNativa(request, fonte);
    if (acesso.estado === 'servico_indisponivel') throw new Error();
    if (acesso.estado !== 'autorizado') return sessaoEncerrada();
    if (acesso.sessao.usuario.perfil !== 'profissional') return semPermissao();
    identidade = { usuarioId: acesso.sessao.usuario.id, sessaoId: acesso.sessao.session_id };
    const validado = pedidoImportacaoAgendaSchema.safeParse(
      await lerJsonLimitado(request, 8192).catch(() => null),
    );
    if (!validado.success) return new Response(null, { status: 400, headers });
    entrada = validado.data;
    if ('inicio' in entrada) {
      const intervalo = Date.parse(entrada.fim) - Date.parse(entrada.inicio);
      if (intervalo <= 0 || intervalo > 31 * 86_400_000)
        return new Response(null, { status: 400, headers });
    }
    if (entrada.acao === 'desconectar') {
      await executar(identidade, 'desconectar');
      return Response.json({ ok: true }, { headers });
    }
    if (entrada.acao === 'retirar') {
      await executar(identidade, 'retirar', entrada);
      return Response.json({ ok: true }, { headers });
    }
    if (entrada.acao === 'listar') {
      const lista = listaCifrada.parse(await executar(identidade, 'listar', entrada));
      if (!lista.itens.length) return Response.json(lista, { headers });
      const cifra = await obterCifra();
      const itens = await Promise.all(
        lista.itens.map(async ({ tituloCifrado, ...item }) => ({
          ...item,
          titulo: await cifra.decifrar(tituloCifrado, aad(item.id)),
        })),
      );
      return Response.json({ conectada: lista.conectada, itens }, { headers });
    }
  }
  const [clientId, clientSecret, textoChave] = await Promise.all([
    lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_importacao_client_id'),
    lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_importacao_client_secret'),
    criarExecutorCofrePostgres(deps.pool).executar('identidade.ler_chave_cifra_vault', {
      p_referencia: deps.referencias.referenciaHmac,
    }),
  ]);
  if (typeof textoChave !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(textoChave)) throw new Error();
  const chave = Uint8Array.from(atob(textoChave), (item) => item.charCodeAt(0));
  const chaves = await derivarChavesAgendaGoogle(chave);
  chave.fill(0);
  const oauth = {
    clientId,
    clientSecret,
    redirectUri: `${origem}${callback}`,
    escopos: [escopoImportacaoAgenda],
    prefixoState: 'importar_' as const,
  };

  if (!entrada || !identidade) {
    return processarConexaoAgenda(request, {
      origem,
      retorno: '/#agenda',
      oauth,
      autorizar,
      validacao: (nonce) => ({
        audienciaEsperada: clientId,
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
        await executar(titular, 'conectar', { refresh, geracao, subject });
      },
    });
  }
  const atual = identidade;
  const conexao = credencial.parse(
    await executar(atual, 'credencial', entrada.acao === 'conferir' ? { id: entrada.id } : {}),
  );
  const confirmarConexao = () =>
    executar(atual, 'filtrar', { geracao: conexao.geracao, eventos: [] });
  const emitir = (dados: Omit<z.infer<typeof selecao>, keyof Identidade | 'geracao' | 'expira'>) =>
    new CompactEncrypt(
      new TextEncoder().encode(
        JSON.stringify({
          ...dados,
          ...atual,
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
      escolhido.usuarioId !== atual.usuarioId ||
      escolhido.sessaoId !== atual.sessaoId ||
      escolhido.geracao !== conexao.geracao ||
      escolhido.expira <= Date.now()
    )
      return new Response(null, { status: 409, headers });
    const google = criarLeituraImportacaoAgenda(await renovarAcessoAgenda(oauth, conexao.refresh));
    await confirmarConexao();
    const evento = await google.consultar(escolhido.evento);
    if (
      !evento ||
      (evento.cancelado
        ? escolhido.acao !== 'cancelar'
        : escolhido.acao === 'cancelar' || evento.revisao !== escolhido.revisao)
    )
      return new Response(null, { status: 409, headers });
    if (escolhido.expira <= Date.now()) return new Response(null, { status: 409, headers });
    if (evento.cancelado) {
      await executar(atual, 'cancelar', escolhido);
    } else {
      const id = escolhido.acao === 'importar' ? crypto.randomUUID() : escolhido.id;
      if (!id) throw new Error();
      const cifra = await obterCifra();
      await executar(atual, escolhido.acao, {
        ...escolhido,
        id,
        inicio: evento.inicio,
        fim: evento.fim,
        tituloCifrado: await cifra.cifrar(evento.titulo, aad(id)),
      });
    }
    return Response.json({ ok: true }, { headers });
  }

  const google = criarLeituraImportacaoAgenda(await renovarAcessoAgenda(oauth, conexao.refresh));
  await confirmarConexao();
  if (entrada.acao === 'previa') {
    const itens = (await google.listar(entrada.inicio, entrada.fim)).filter(
      (item) => !item.cancelado,
    );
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
    return Response.json({ itens: previa }, { headers });
  }

  if (!conexao.id || !conexao.evento || !conexao.revisaoLocal) throw new Error();
  const evento = await google.consultar(conexao.evento);
  await confirmarConexao();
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
