import { createHash, randomBytes } from 'node:crypto';
import { type Caso, type ChamarCaso, type Lote, type Plataforma, sessao } from './tipos.ts';

const origem = process.env.FFCM_APP_ORIGIN ?? '';
const auth = process.env.FFCM_SUPABASE_URL ?? '';
const anon = process.env.FFCM_SUPABASE_ANON_KEY ?? '';
const plataformas: readonly Plataforma[] = ['node', 'edge'];
const novoFluxo = () => randomBytes(16).toString('base64url');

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
          atributos === 'HttpOnly; Max-Age=34560000; Path=/; SameSite=Lax',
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
    const leituraExpirada = await chamar(
      {
        ...leitura,
        cabecalhos: { ...cabecalhos, cookie: `ffcm-auth-${fluxo}=${expirado}` },
      },
      leitor,
    );
    confirmarStatus(leituraExpirada, 401, 'renovação automática em rota de leitura');
    conferir(!leituraExpirada.headers.has('set-cookie'), 'consulta publicou refresh');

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

    const refreshRevogado = await fetch(`${auth}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: anon, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: nativa.refresh_token }),
    });
    confirmarStatus(refreshRevogado, 400, 'Auth aceitou refresh revogado');
  }
  return 18;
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
    conferir(localizacao?.startsWith(auth), 'OAuth não aponta ao Supabase local');
    const autorizar = new URL(localizacao);
    conferir(
      autorizar.origin === auth &&
        autorizar.pathname === '/auth/v1/authorize' &&
        autorizar.searchParams.get('provider') === 'google' &&
        autorizar.searchParams.get('redirect_to') ===
          `${origem}/api/auth/callback?fluxo=${fluxo}` &&
        autorizar.searchParams.get('code_challenge_method') === 's256',
      'redirect OAuth/PKCE divergente',
    );
    const [verificador, ...extras] = cookies(inicio);
    conferir(
      verificador &&
        extras.length === 0 &&
        verificador.nome === `ffcm-auth-${fluxo}-code-verifier` &&
        verificador.atributos === 'HttpOnly; Max-Age=600; Path=/; SameSite=Lax',
      'cookie PKCE divergente',
    );
    const valor = decodeURIComponent(verificador.valor);
    conferir(valor.startsWith('base64-'), 'codificação do verificador PKCE mudou');
    const bruto = Buffer.from(valor.slice(7), 'base64url').toString('utf8');
    const desafio = createHash('sha256').update(bruto).digest('base64url');
    conferir(autorizar.searchParams.get('code_challenge') === desafio, 'PKCE não confere');

    const retorno = await chamar(
      {
        nome: 'callback OAuth no app',
        caminho: `/api/auth/callback?fluxo=${fluxo}&code=codigo-local-invalido`,
        cabecalhos: { cookie: verificador.par },
        esperado: 303,
      },
      leitor,
    );
    confirmarStatus(retorno, 303, `callback OAuth Google em ${leitor}`);
    conferir(
      retorno.headers.get('location') === '/?acesso=indisponivel#',
      'callback aceitou código inválido',
    );
    const [limpeza, ...sobras] = cookies(retorno);
    conferir(
      limpeza?.nome === verificador.nome &&
        limpeza.valor === '' &&
        sobras.length === 0 &&
        limpeza.atributos === 'HttpOnly; Max-Age=0; Path=/; SameSite=Lax',
      'callback não limpou só o cookie PKCE',
    );
  }
  return 4;
}

async function borda(): Promise<number> {
  for (const caminho of caminhos) {
    const resposta = await fetch(`${process.env.FFCM_PROVA_EDGE_BASE}/auth${caminho}`, {
      redirect: 'manual',
    });
    confirmarStatus(resposta, 404, `chamada direta ${caminho}`);
    conferir(!resposta.headers.has('set-cookie'), 'chamada direta publicou cookie');
  }
  return caminhos.length;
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
  },
};
