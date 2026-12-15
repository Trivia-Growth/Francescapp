import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { assinarCaminhoLocal, funcaoPublicada } from './assinatura-local.ts';
import { type Caso, type ChamarCaso, type Lote, type Plataforma, sessao } from './tipos.ts';

const origem = process.env.FFCM_APP_ORIGIN ?? '';
const auth = process.env.FFCM_SUPABASE_URL ?? '';
const anon = process.env.FFCM_SUPABASE_ANON_KEY ?? '';
const plataformas: readonly Plataforma[] = ['node', 'edge'];
const novoFluxo = () => randomBytes(16).toString('base64url');
const atributosCookie = (idade: number) =>
  `HttpOnly; Max-Age=${idade}; Path=/; SameSite=Lax; Secure`;

function conferir(condicao: unknown, etapa: string): asserts condicao {
  if (!condicao) throw new Error(etapa);
}

function confirmarStatus(resposta: Response, esperado: number, etapa: string) {
  conferir(resposta.status === esperado, `${etapa}: HTTP ${resposta.status}, esperado ${esperado}`);
}

const caminhos = [
  '/api/auth/google',
  '/api/auth/tecnica',
  '/api/auth/interno',
  '/api/auth/interno/confirmacao/solicitar',
  '/api/auth/interno/confirmacao/verificar',
  '/api/auth/familiar',
  '/api/auth/familiar/ativar',
  '/api/auth/familiar/convite-link',
  '/api/auth/callback',
  '/api/sessao',
  '/api/sessao/sair',
  '/api/familiar/sessao',
  '/api/familiar/sessao/sair',
] as const;

const cabecalhosComparados = [
  'cache-control',
  'content-type',
  'expires',
  'pragma',
  'referrer-policy',
  'x-content-type-options',
];

function cookies(resposta: Response) {
  return resposta.headers.getSetCookie().map((cookie) => {
    const [par = '', ...atributos] = cookie.split('; ');
    const separador = par.indexOf('=');
    conferir(separador > 0, 'Set-Cookie inválido');
    return {
      nome: par.slice(0, separador),
      valor: par.slice(separador + 1),
      atributos: atributos.sort().join('; '),
      par,
    };
  });
}

function login(fluxo: string, email = 'tecnica-lote7@example.test'): Caso {
  return {
    nome: 'entrada técnica',
    caminho: '/api/auth/tecnica',
    metodo: 'POST',
    cabecalhos: { origin: origem, 'content-type': 'application/json', 'x-fluxo': fluxo },
    corpo: JSON.stringify({ email, senha: 'senha-ficticia-lote-7!' }),
    esperado: 200,
  };
}

async function ciclo(chamar: ChamarCaso, familiar: boolean): Promise<number> {
  const caminhoSessao = familiar ? '/api/familiar/sessao' : '/api/sessao';
  const perfil = familiar ? 'familia' : 'administrador';
  let atributosDaEntrada: string | undefined;
  for (const emissor of plataformas) {
    const leitor = emissor === 'node' ? 'edge' : 'node';
    const fluxo = novoFluxo();
    const credenciais = familiar
      ? { ...login(fluxo, 'familia-lote7@example.test'), caminho: '/api/auth/familiar' }
      : login(fluxo);
    const entrada = await chamar(credenciais, emissor);
    confirmarStatus(entrada, 200, `entrada ${emissor}`);
    const gravados = cookies(entrada);
    conferir(gravados.length > 0, 'entrada não gravou cookie');
    conferir(
      gravados.every(
        ({ nome, atributos }) =>
          new RegExp(`^ffcm-auth-${fluxo}(\\.\\d+)?$`).test(nome) &&
          atributos === atributosCookie(34_560_000),
      ),
      'contrato dos cookies da entrada',
    );
    const cabecalhosDaEntrada = JSON.stringify({
      atributos: [...new Set(gravados.map(({ atributos }) => atributos))],
      cabecalhos: cabecalhosComparados.map((nome) => entrada.headers.get(nome)),
    });
    atributosDaEntrada ??= cabecalhosDaEntrada;
    conferir(atributosDaEntrada === cabecalhosDaEntrada, 'cabeçalhos de entrada divergentes');

    const { dados } = await entrada.json();
    conferir(dados.usuario.perfil === perfil, 'perfil inesperado');
    const cabecalhos = {
      'x-fluxo': fluxo,
      'x-sessao': dados.session_id as string,
      cookie: gravados.map(({ par }) => par).join('; '),
    };
    const leitura = { nome: 'consulta cruzada', caminho: caminhoSessao, cabecalhos, esperado: 200 };
    const sessaoCruzada = await chamar(leitura, leitor);
    confirmarStatus(sessaoCruzada, 200, `leitura ${emissor} → ${leitor}`);
    conferir(!sessaoCruzada.headers.has('set-cookie'), 'consulta publicou cookie');
    conferir(
      JSON.stringify((await sessaoCruzada.json()).dados) === JSON.stringify(dados),
      'sessão mudou após cruzar plataformas',
    );

    const logout = {
      nome: 'saída cruzada',
      caminho: `${caminhoSessao}/sair`,
      metodo: 'POST',
      cabecalhos: { ...cabecalhos, origin: origem, 'content-type': 'application/json' },
      corpo: '{}',
      esperado: 200,
    };
    const alvoAlheio = await chamar(
      {
        ...logout,
        cabecalhos: { ...logout.cabecalhos, 'x-sessao': sessao(2) },
      },
      leitor,
    );
    confirmarStatus(alvoAlheio, 401, 'saída com sessão de outra pessoa');
    const origemAlheia = await chamar(
      {
        ...logout,
        cabecalhos: { ...logout.cabecalhos, origin: 'https://example.test' },
      },
      leitor,
    );
    confirmarStatus(origemAlheia, 422, 'saída com origem alheia');

    // A validade armazenada no navegador e a política de refresh continuam sendo as do SDK.
    // O Auth local renova o token real. A resposta da consulta nunca deve publicar cookies,
    // mesmo se o SDK renovar ao ler uma sessão antiga.
    const armazenado = gravados.map(({ valor }) => decodeURIComponent(valor)).join('');
    conferir(armazenado.startsWith('base64-'), 'formato SDK divergente');
    const nativa = JSON.parse(Buffer.from(armazenado.slice(7), 'base64url').toString('utf8'));
    conferir(nativa.expires_in === 3600, 'TTL do Auth local mudou');
    const expirado = `base64-${Buffer.from(
      JSON.stringify({
        ...nativa,
        expires_at: Math.floor(Date.now() / 1000) - 60,
      }),
    ).toString('base64url')}`;
    conferir(!renovadaNoAuth(cabecalhos['x-sessao']), 'fixture já estava renovada');
    const leituraExpirada = await chamar(
      {
        ...leitura,
        cabecalhos: { ...cabecalhos, cookie: `ffcm-auth-${fluxo}=${expirado}` },
      },
      leitor,
    );
    confirmarStatus(leituraExpirada, 401, 'renovação automática em rota de leitura');
    conferir(!leituraExpirada.headers.has('set-cookie'), 'consulta publicou refresh');
    conferir(renovadaNoAuth(cabecalhos['x-sessao']), 'GoTrue não renovou a sessão');

    const saida = await chamar(logout, leitor);
    confirmarStatus(saida, 200, `saída ${emissor} → ${leitor}`);
    conferir(!saida.headers.has('set-cookie'), 'saída publicou cookie');
    const { dados: dadosSaida } = await saida.json();
    conferir(
      dadosSaida.encerrada_localmente && !dadosSaida.pendencia_externa,
      'saída não concluiu',
    );
    for (const plataforma of plataformas)
      confirmarStatus(await chamar(leitura, plataforma), 401, `sessão revogada em ${plataforma}`);

    const novo = await chamar(credenciais, leitor);
    confirmarStatus(novo, 200, 'reentrada após expiração e saída');
    const novaSessao = (await novo.json()).dados.session_id;
    conferir(novaSessao !== dados.session_id, 'reentrada reutilizou sessão encerrada');
    const gravadosNaReentrada = cookies(novo);
    const novosCabecalhos = {
      ...cabecalhos,
      'x-sessao': novaSessao,
      cookie: gravadosNaReentrada.map(({ par }) => par).join('; '),
    };
    confirmarStatus(
      await chamar({ ...leitura, cabecalhos: novosCabecalhos }, emissor),
      200,
      'leitura cruzada após reentrada',
    );

    // Reentrada cria um refresh ativo que ainda não sofreu a rotação exercitada acima.
    conferir(!renovadaNoAuth(novaSessao), 'refresh da reentrada rotacionou antes da saída');
    const ativa = JSON.parse(
      decodificarCookieSdk(gravadosNaReentrada.map(({ valor }) => valor).join('')),
    );
    conferir(
      typeof ativa.refresh_token === 'string' && ativa.refresh_token.length > 0,
      'reentrada não emitiu refresh',
    );
    confirmarStatus(
      await chamar(
        {
          ...logout,
          cabecalhos: { ...logout.cabecalhos, ...novosCabecalhos },
        },
        emissor,
      ),
      200,
      'saída da sessão com refresh ativo',
    );
    const refreshRevogado = await fetch(`${auth}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: anon, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: ativa.refresh_token }),
    });
    confirmarStatus(refreshRevogado, 400, 'Auth aceitou refresh revogado');
  }
  return 24;
}

async function google(chamar: ChamarCaso): Promise<number> {
  for (const emissor of plataformas) {
    const leitor = emissor === 'node' ? 'edge' : 'node';
    const fluxo = novoFluxo();
    const inicio = await chamar(
      {
        nome: 'início OAuth Google',
        caminho: '/api/auth/google',
        metodo: 'POST',
        cabecalhos: { origin: origem, 'content-type': 'application/x-www-form-urlencoded' },
        corpo: new URLSearchParams({ fluxo }).toString(),
        esperado: 303,
      },
      emissor,
    );
    confirmarStatus(inicio, 303, `início OAuth Google em ${emissor}`);
    const localizacao = inicio.headers.get('location');
    conferir(localizacao, 'OAuth não devolveu redirect');
    const autorizar = new URL(localizacao);
    const redirecionar = new URL(autorizar.searchParams.get('redirect_to') ?? '');
    conferir(
      autorizar.origin === auth &&
        autorizar.pathname === '/auth/v1/authorize' &&
        autorizar.searchParams.get('provider') === 'google' &&
        redirecionar.href === `${origem}/api/auth/callback?fluxo=${fluxo}` &&
        autorizar.searchParams.get('code_challenge_method') === 's256',
      'redirect OAuth/PKCE divergente',
    );
    const verificadores = cookies(inicio);
    const indice = verificadores.find(
      ({ nome }) => nome === `ffcm-auth-${fluxo}-flows-code-verifier`,
    );
    conferir(indice, 'índice PKCE ausente');
    const [id] = JSON.parse(decodificarCookieSdk(indice.valor)) as string[];
    conferir(id && /^[A-Za-z0-9_-]{8,64}$/.test(id), 'identificador de fluxo do SDK inválido');
    const nomesEsperados = [
      `ffcm-auth-${fluxo}-code-verifier`,
      `ffcm-auth-${fluxo}-flow-${id}-code-verifier`,
      indice.nome,
    ].sort();
    conferir(
      verificadores
        .map(({ nome }) => nome)
        .sort()
        .join(';') === nomesEsperados.join(';') &&
        verificadores.every(({ atributos }) => atributos === atributosCookie(600)),
      'cookies PKCE divergentes',
    );
    const slot = verificadores.find(
      ({ nome }) => nome === `ffcm-auth-${fluxo}-flow-${id}-code-verifier`,
    );
    conferir(slot, 'verificador PKCE do fluxo ausente');
    const bruto: string = JSON.parse(decodificarCookieSdk(slot.valor));
    const desafio = createHash('sha256').update(bruto).digest('base64url');
    conferir(autorizar.searchParams.get('code_challenge') === desafio, 'PKCE não confere');

    // Supabase pode devolver sb_flow_id; o callback também aceita o retorno legado.
    if (leitor === 'edge') redirecionar.searchParams.set('sb_flow_id', id);
    const outroFluxo = novoFluxo();
    const cookie = [
      ...verificadores.map(({ par }) => par),
      `ffcm-auth-${outroFluxo}-code-verifier=tenta-em-paralelo`,
    ].join('; ');
    const voltar = async (code: string) => {
      const retorno = await chamar(
        {
          nome: 'callback OAuth no app',
          caminho: `${redirecionar.pathname}${redirecionar.search}&code=${code}`,
          cabecalhos: { cookie },
          esperado: 303,
        },
        leitor,
      );
      confirmarStatus(retorno, 303, 'retorno OAuth da Edge');
      conferir(
        retorno.headers.get('location') === `/retorno-google.html?fluxo=${fluxo}#`,
        'o retorno OAuth não encaminhou à página estática',
      );
      const pendente = cookies(retorno).find(({ nome }) => nome === `ffcm-retorno-google-${fluxo}`);
      conferir(pendente, 'cookie transitório do retorno ausente');
      return chamar(
        {
          nome: 'finalização OAuth no app',
          caminho: '/api/auth/callback',
          metodo: 'POST',
          cabecalhos: { origin: origem, 'x-fluxo': fluxo, cookie: `${cookie}; ${pendente.par}` },
          esperado: 303,
        },
        leitor,
      );
    };
    const recusada = await voltar('codigo-local-invalido');
    confirmarStatus(recusada, 303, 'callback com código inválido');
    conferir(
      recusada.headers.get('location') === '/?acesso=indisponivel#',
      'callback aceitou código inválido',
    );
    const removidos = cookies(recusada).filter(
      ({ nome }) => nome !== `ffcm-retorno-google-${fluxo}`,
    );
    conferir(
      removidos
        .map(({ nome }) => nome)
        .sort()
        .join(';') === nomesEsperados.join(';') &&
        removidos.every(({ valor, atributos }) => valor === '' && atributos === atributosCookie(0)),
      'callback não limpou apenas os cookies PKCE',
    );

    const codigo = simularAutorizacaoGoogle(desafio);
    const aceita = await voltar(codigo);
    confirmarStatus(aceita, 303, 'callback com troca PKCE no GoTrue local');
    conferir(
      aceita.headers.get('location') === `/?fluxo=${fluxo}#`,
      'callback não admitiu a sessão',
    );
    const gravados = cookies(aceita);
    const novaSessao = gravados.filter(({ nome }) =>
      new RegExp(`^ffcm-auth-${fluxo}(\\.\\d+)?$`).test(nome),
    );
    conferir(
      novaSessao.length > 0 &&
        novaSessao.every(({ atributos }) => atributos === atributosCookie(34_560_000)),
      'cookie de sessão emitido pelo callback divergiu',
    );
    const expirados = gravados.filter(
      (cookie) => !novaSessao.includes(cookie) && cookie.nome !== `ffcm-retorno-google-${fluxo}`,
    );
    const expiradosEsperados =
      leitor === 'edge' ? nomesEsperados : [`ffcm-auth-${fluxo}-code-verifier`];
    conferir(
      expirados
        .map(({ nome }) => nome)
        .sort()
        .join(';') === expiradosEsperados.join(';') &&
        expirados.every(({ valor, atributos }) => valor === '' && atributos === atributosCookie(0)),
      'callback publicou cookies inesperados ou não limpou o PKCE',
    );
    const nativa = JSON.parse(decodificarCookieSdk(novaSessao.map(({ valor }) => valor).join('')));
    conferir(
      !nativa.provider_token && !nativa.provider_refresh_token,
      'cookie reteve token do provedor',
    );
    const [, payload] = nativa.access_token.split('.');
    const { iat, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    // setSession normaliza expires_in para o tempo remanescente, já descontado o callback.
    conferir(
      exp - iat === 3600 &&
        nativa.expires_at === exp &&
        nativa.expires_in > 30 &&
        nativa.expires_in <= 3600,
      'expiração após callback divergente',
    );
    const leitura = await chamar(
      {
        nome: 'sessão OAuth cruzada',
        caminho: '/api/sessao',
        cabecalhos: { cookie: novaSessao.map(({ par }) => par).join('; '), 'x-fluxo': fluxo },
        esperado: 200,
      },
      emissor,
    );
    confirmarStatus(leitura, 200, `sessão OAuth ${leitor} → ${emissor}`);
    conferir(
      (await leitura.json()).dados.usuario.perfil === 'administrador',
      'sessão OAuth admitida com perfil inesperado',
    );
    const repetida = await voltar(codigo);
    confirmarStatus(repetida, 303, 'repetição do callback');
    conferir(
      repetida.headers.get('location') === '/?acesso=indisponivel#',
      'código OAuth reutilizado',
    );
  }
  return 10;
}

function decodificarCookieSdk(valor: string): string {
  const decodificado = decodeURIComponent(valor);
  conferir(decodificado.startsWith('base64-'), 'codificação SDK mudou');
  return Buffer.from(decodificado.slice(7), 'base64url').toString('utf8');
}

function sqlDaFixture(sql: string): string {
  conferir(
    process.env.FFCM_TRAVA_DETIDA_PILHA === '1' &&
      !!process.env.FFCM_PILHA_DIR &&
      auth === 'http://127.0.0.1:55421',
    'fixture de identidade requer a pilha local sob trava',
  );
  return execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_ffcmapp',
      'psql',
      '-X',
      '-qAt',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      stdio: ['pipe', 'pipe', 'ignore'],
      input: sql,
      encoding: 'utf8',
    },
  ).trim();
}

function renovadaNoAuth(id: string): boolean {
  conferir(/^[0-9a-f-]{36}$/.test(id), 'sessão Auth inválida');
  const renovada = sqlDaFixture(
    `select refreshed_at is not null from auth.sessions where id = '${id}';`,
  );
  conferir(renovada === 't' || renovada === 'f', 'sessão Auth ausente');
  return renovada === 't';
}

// O único dublê é o resultado do provedor Google. O GoTrue valida o desafio S256,
// troca o código, emite uma sessão real e o PostgREST avalia a admissão do app.
function simularAutorizacaoGoogle(desafio: string): string {
  conferir(/^[A-Za-z0-9_-]{43}$/.test(desafio), 'desafio PKCE inválido');
  const codigo = randomUUID();
  sqlDaFixture(`insert into auth.flow_state
    (id, user_id, auth_code, code_challenge_method, code_challenge, provider_type,
     provider_access_token, provider_refresh_token, authentication_method,
     created_at, updated_at, auth_code_issued_at)
    values (gen_random_uuid(), '10000000-0000-4000-8000-000000000001', '${codigo}',
      's256', '${desafio}', 'google', 'token-ficticio-do-provedor', 'refresh-ficticio-do-provedor',
      'oauth', now(), now(), now());`);
  return codigo;
}

async function borda(): Promise<number> {
  for (const caminho of caminhos) {
    const resposta = await fetch(
      `${process.env.FFCM_PROVA_EDGE_BASE}/${funcaoPublicada('auth')}${caminho}`,
      {
        redirect: 'manual',
      },
    );
    confirmarStatus(resposta, 404, `chamada direta ${caminho}`);
    conferir(!resposta.headers.has('set-cookie'), 'chamada direta publicou cookie');
  }
  const assinatura = await assinarCaminhoLocal(
    'auth',
    new URL('/api/sessao', origem),
    process.env.FFCM_PROXY_ASSINATURA_MESTRA ?? '',
  );
  conferir(assinatura, 'assinatura de leitura ausente');
  confirmarStatus(
    await fetch(`${process.env.FFCM_PROVA_EDGE_BASE}/${funcaoPublicada('auth')}/api/auth/google`, {
      headers: { 'x-nf-sign': assinatura },
      redirect: 'manual',
    }),
    404,
    'assinatura de uma regra aceita em outra',
  );
  return caminhos.length + 1;
}

export const lote: Lote = {
  funcao: 'auth',
  modulo: 'netlify/functions/auth.ts',
  casos: {
    negativas: [
      ...caminhos
        .filter((caminho) => !['/api/auth/callback', '/api/sessao'].includes(caminho))
        .map((caminho) => ({
          nome: `entrada sem credenciais em ${caminho}`,
          caminho,
          esperado: caminho.endsWith('/ativar')
            ? 503
            : caminho === '/api/familiar/sessao'
              ? 401
              : 422,
        })),
      { ...login(novoFluxo(), 'sem-acesso-lote7@example.test'), esperado: 401 },
      {
        nome: 'família com cookie de equipe',
        caminho: '/api/familiar/sessao',
        pessoa: 1,
        esperado: 401,
      },
      {
        nome: 'origem alheia no início OAuth',
        caminho: '/api/auth/google',
        metodo: 'POST',
        cabecalhos: {
          origin: 'https://example.test',
          'content-type': 'application/x-www-form-urlencoded',
        },
        corpo: new URLSearchParams({ fluxo: novoFluxo() }).toString(),
        esperado: 403,
      },
    ],
    parciais: [
      {
        nome: 'consulta com só auth global ligado',
        caminho: '/api/sessao',
        pessoa: 1,
        esperado: 200,
      },
      ...caminhos
        .filter(
          (caminho) =>
            caminho.startsWith('/api/auth/interno') ||
            caminho.startsWith('/api/auth/familiar') ||
            caminho === '/api/auth/tecnica' ||
            caminho === '/api/familiar/sessao',
        )
        .map((caminho) => ({
          nome: `interruptor específico desligado em ${caminho}`,
          caminho,
          esperado: 503,
        })),
    ],
    desligada: caminhos.map((caminho) => ({
      nome: `interruptor desligado em ${caminho}`,
      caminho,
      esperado: caminho.endsWith('/sair') ? 422 : 503,
    })),
  },
  provas: {
    tecnica: (chamar) => ciclo(chamar, false),
    familiar: (chamar) => ciclo(chamar, true),
    google,
    borda,
    async desligada(chamar) {
      const resposta = await chamar(
        {
          nome: 'saída permanece disponível com auth desligado',
          caminho: '/api/sessao/sair',
          metodo: 'POST',
          pessoa: 1,
          cabecalhos: { origin: origem, 'x-sessao': sessao(1), 'content-type': 'application/json' },
          corpo: '{}',
          esperado: 200,
        },
        'edge',
      );
      confirmarStatus(resposta, 200, 'saída autenticada com auth desligado');
      conferir(!resposta.headers.has('set-cookie'), 'saída com auth desligado publicou cookie');
      return 1;
    },
  },
};
