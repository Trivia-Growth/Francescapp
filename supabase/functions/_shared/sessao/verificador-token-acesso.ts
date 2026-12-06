import {
  createRemoteJWKSet,
  customFetch,
  decodeProtectedHeader,
  errors,
  type JWTVerifyGetKey,
  jwtVerify,
} from 'jose';

/**
 * Verificação local do token de acesso do Supabase Auth (item 32, parte 2).
 *
 * Substitui a ida ao GoTrue (`auth.getUser()`) por pedido: assinatura assimétrica conferida
 * contra o JWKS público do projeto, guardado em memória do isolate. Só decide se o token é
 * autêntico e vigente; **não autoriza nada**. A sessão (revogação, conta ativa, concessão,
 * perfil) continua conferida no banco, uma vez, dentro da transação do dado.
 *
 * Falha fechada: qualquer dúvida vira `invalido` (401) ou `indisponivel` (503). Nunca
 * aceita HS256 nem `none`, mesmo que o projeto ainda publique a chave legada: segredo
 * simétrico não é verificável localmente sem distribuí-lo à Edge, e o legado só serve aos
 * tokens emitidos antes de 01/12/2026, que já expiraram.
 */

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tamanhoMaximoToken = 16_384;

export type AlgoritmoAssimetrico = 'ES256' | 'RS256' | 'EdDSA';

export type ConfiguracaoVerificadorToken = Readonly<{
  /** URL do projeto (`FFCM_SUPABASE_URL`). Emissor e JWKS derivam dela. */
  supabaseUrl: URL;
  /** Algoritmos aceitos. Produção: ES256 (signing key `in_use` desde 01/12/2026). */
  algoritmos?: readonly AlgoritmoAssimetrico[];
  /** Teto de vida do token (exp − iat), em segundos. Barra token de vida longa forjado
   * por chave vazada e erro de configuração do Auth. Padrão: 3600 (o `jwt_exp` atual). */
  idadeMaximaSegundos?: number;
  /** Validade do JWKS em memória. Padrão: 10 min, o mesmo do SDK. */
  cacheJwksMs?: number;
  /** Intervalo mínimo entre buscas do JWKS ao ver `kid` desconhecido. Padrão: 30 s. */
  esperaEntreBuscasMs?: number;
  /** Prazo de cada busca do JWKS. Padrão: 3 s. */
  prazoBuscaMs?: number;
  /** Token a menos disto do `exp` conta como vencido. Padrão: 120 s, acima dos 90 s em que
   * o `auth-js` renova sozinho ao carregar a sessão, e igual à margem em que `cliente.ts`
   * esconde a sessão vencendo do SDK (`MARGEM_SESSAO_VENCENDO_SEGUNDOS`). */
  margemSegundos?: number;
  /** Injeção para testes; em produção, `fetch` global. */
  buscar?: typeof fetch;
  /** Relógio (segundos Unix) para testes. */
  agora?: () => number;
}>;

export type TokenVerificado = Readonly<{
  estado: 'valido';
  usuarioId: string;
  sessionId: string;
  /** `exp` em segundos Unix. */
  expiraEm: number;
}>;

export type ResultadoVerificacaoToken =
  | TokenVerificado
  /** Assinatura autêntica, mas vencido: a aba pode tentar UMA renovação. Os ids vêm do
   * corpo já verificado; servem só para a renovação conferir `x-sessao` antes de girar. */
  | Readonly<{ estado: 'expirado'; usuarioId: string; sessionId: string }>
  /** Forjado, malformado, de outro emissor/audiência, algoritmo não aceito ou `kid` que o
   * JWKS não publica. */
  | Readonly<{ estado: 'invalido' }>
  /** JWKS inalcançável ou ilegível. Falha fechada sem derrubar a sessão da pessoa. */
  | Readonly<{ estado: 'indisponivel' }>;

export type VerificadorTokenAcesso = (token: string) => Promise<ResultadoVerificacaoToken>;

const invalido = Object.freeze({ estado: 'invalido' as const });
const indisponivel = Object.freeze({ estado: 'indisponivel' as const });

/** Erros que dizem "este token não vale". Qualquer outro (rede, prazo, JWKS malformado,
 * HTTP ≠ 200) é indisponibilidade. */
function tokenRejeitado(erro: unknown): boolean {
  return (
    erro instanceof errors.JWSSignatureVerificationFailed ||
    erro instanceof errors.JWTClaimValidationFailed ||
    erro instanceof errors.JWSInvalid ||
    erro instanceof errors.JWTInvalid ||
    erro instanceof errors.JWKSNoMatchingKey ||
    erro instanceof errors.JWKSMultipleMatchingKeys ||
    erro instanceof errors.JOSEAlgNotAllowed ||
    erro instanceof errors.JOSENotSupported
  );
}

function identidade(
  payload: Record<string, unknown>,
  idadeMaxima: number,
): { usuarioId: string; sessionId: string } | null {
  if (
    payload.role !== 'authenticated' ||
    payload.is_anonymous === true ||
    typeof payload.sub !== 'string' ||
    !uuid.test(payload.sub) ||
    typeof payload.session_id !== 'string' ||
    !uuid.test(payload.session_id) ||
    typeof payload.exp !== 'number' ||
    typeof payload.iat !== 'number' ||
    payload.exp - payload.iat > idadeMaxima
  )
    return null;
  return { usuarioId: payload.sub.toLowerCase(), sessionId: payload.session_id.toLowerCase() };
}

export function emissorDoProjeto(supabaseUrl: URL): string {
  return new URL('/auth/v1', supabaseUrl).href;
}

export function criarVerificadorTokenAcesso(
  configuracao: ConfiguracaoVerificadorToken,
): VerificadorTokenAcesso {
  const algoritmos = [...(configuracao.algoritmos ?? ['ES256'])];
  if (
    algoritmos.length === 0 ||
    algoritmos.some((alg) => alg !== 'ES256' && alg !== 'RS256' && alg !== 'EdDSA')
  )
    throw new TypeError('Algoritmo de verificação não aceito.');
  const idadeMaxima = configuracao.idadeMaximaSegundos ?? 3600;
  if (!Number.isInteger(idadeMaxima) || idadeMaxima < 60 || idadeMaxima > 3600)
    throw new TypeError('Idade máxima do token fora do intervalo.');
  const local =
    configuracao.supabaseUrl.hostname === '127.0.0.1' ||
    configuracao.supabaseUrl.hostname === 'localhost';
  if (configuracao.supabaseUrl.protocol !== 'https:' && !local)
    throw new TypeError('JWKS só por HTTPS fora do loopback.');
  const emissor = emissorDoProjeto(configuracao.supabaseUrl);
  const jwks: JWTVerifyGetKey = createRemoteJWKSet(
    new URL('/auth/v1/.well-known/jwks.json', configuracao.supabaseUrl),
    {
      cacheMaxAge: configuracao.cacheJwksMs ?? 600_000,
      cooldownDuration: configuracao.esperaEntreBuscasMs ?? 30_000,
      timeoutDuration: configuracao.prazoBuscaMs ?? 3_000,
      ...(configuracao.buscar ? { [customFetch]: configuracao.buscar } : {}),
    },
  );
  const agora = configuracao.agora;
  const margem = configuracao.margemSegundos ?? 120;

  return async (token) => {
    if (typeof token !== 'string' || token.length === 0 || token.length > tamanhoMaximoToken)
      return invalido;
    let cabecalho: ReturnType<typeof decodeProtectedHeader>;
    try {
      cabecalho = decodeProtectedHeader(token);
    } catch {
      return invalido;
    }
    // Antes de qualquer rede: `none`, HS* e cabeçalho sem `kid` nem chegam ao JWKS, então um
    // token forjado não consegue forçar busca nem gastar a espera entre buscas.
    if (
      typeof cabecalho.alg !== 'string' ||
      !algoritmos.includes(cabecalho.alg as AlgoritmoAssimetrico) ||
      typeof cabecalho.kid !== 'string' ||
      cabecalho.kid.length === 0 ||
      cabecalho.kid.length > 128 ||
      cabecalho.crit !== undefined ||
      cabecalho.jku !== undefined ||
      cabecalho.jwk !== undefined ||
      cabecalho.x5u !== undefined
    )
      return invalido;
    try {
      const { payload } = await jwtVerify(token, jwks, {
        algorithms: algoritmos,
        issuer: emissor,
        audience: 'authenticated',
        requiredClaims: ['exp', 'iat', 'sub', 'session_id', 'role'],
        maxTokenAge: idadeMaxima,
        clockTolerance: 5,
        ...(agora ? { currentDate: new Date(agora() * 1000) } : {}),
      });
      const ids = identidade(payload, idadeMaxima);
      if (!ids) return invalido;
      // A menos de `margemSegundos` do fim conta como vencido: o SDK não vê essa sessão
      // (cliente.ts) e, se visse, giraria o refresh sozinho.
      const relogio = agora?.() ?? Math.floor(Date.now() / 1000);
      if ((payload.exp as number) - relogio < margem)
        return Object.freeze({ estado: 'expirado' as const, ...ids });
      return Object.freeze({
        estado: 'valido' as const,
        ...ids,
        expiraEm: payload.exp as number,
      });
    } catch (erro) {
      // `JWTExpired` só sai depois da assinatura e de `iss`/`aud` conferidos: autêntico vencido.
      if (erro instanceof errors.JWTExpired) {
        const ids = identidade(erro.payload, idadeMaxima);
        return ids ? Object.freeze({ estado: 'expirado' as const, ...ids }) : invalido;
      }
      if (tokenRejeitado(erro)) return invalido;
      return indisponivel;
    }
  };
}

/** Um verificador por emissor e por isolate, para o JWKS ficar em memória entre pedidos. */
const verificadoresPorEmissor = new Map<string, VerificadorTokenAcesso>();

export function verificadorTokenAcessoDoIsolate(supabaseUrl: URL): VerificadorTokenAcesso {
  const emissor = emissorDoProjeto(supabaseUrl);
  let verificador = verificadoresPorEmissor.get(emissor);
  if (!verificador) {
    verificador = criarVerificadorTokenAcesso({ supabaseUrl });
    verificadoresPorEmissor.set(emissor, verificador);
  }
  return verificador;
}
