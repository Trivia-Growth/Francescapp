/* Stub único das integrações externas (Google e OpenRouter) para a pilha local. Roda em Node
 * (servidor local, e2e:conectado) e em Deno (prova de contrato das Edge), só em loopback.
 *
 * O código real chama `<stub>/<integração><caminho real>` quando FFCM_SUPABASE_URL é local e
 * FFCM_INTEGRACOES_STUB_URL aponta para cá (supabase/functions/_shared/integracao-url.ts).
 * Respostas FICTÍCIAS e coerentes com o que o código confere:
 * - google-contas  /o/oauth2/v2/auth: guarda nonce, PKCE e client_id e volta ao redirect_uri
 *   com `code` e `state`, como o Google;
 * - google-oauth   /token: troca o código (confere o PKCE) e devolve access/refresh e um
 *   id_token RS256 assinado pela chave deste stub, com aud, nonce, sub, email e hd; refresh
 *   devolve novo access_token; /revoke responde 200;
 * - google-apis    /oauth2/v3/certs: JWKS da chave deste stub; agenda primary/events: lista
 *   vazia, criação e consulta de evento fictício; drive: id fictício;
 * - openrouter     /api/v1/audio/transcriptions: texto fictício;
 *                  /api/v1/chat/completions: rascunho fictício do relatório mensal (J11).
 * Rota sem simulação → 501, nunca resposta inventada. `GET /__chamadas` devolve as chamadas
 * (método e caminho; nada de corpo, token ou credencial) e `DELETE /__chamadas` as zera.
 *
 * Uso: node --experimental-transform-types scripts/local/stub-integracoes.ts [porta]
 *      (padrão 55428; FFCM_STUB_GOOGLE_SUB e FFCM_STUB_GOOGLE_DOMINIO definem a identidade). */

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export type ChamadaStub = Readonly<{ metodo: string; caminho: string }>;
export type OpcoesStub = Readonly<{
  porta?: number;
  sub?: string;
  dominio?: string;
  perderRespostaAgenda?: boolean;
  falharTranscricao?: boolean;
  antesDeTrocarAgendaInstitucional?: () => void;
  subjectAgendaImportacao?: () => string;
  lerAgendaImportacao?: (id?: string) => unknown | Promise<unknown>;
}>;

const escopoAgenda = 'https://www.googleapis.com/auth/calendar.events';
const escopoImportacao = 'https://www.googleapis.com/auth/calendar.events.owned.readonly';

export async function iniciarStubIntegracoes(opcoes: OpcoesStub = {}) {
  const chamadas: ChamadaStub[] = [];
  const sub = opcoes.sub ?? 'google-pessoa-ficticia';
  const dominio = opcoes.dominio ?? 'example.test';
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'stub-ficticio', alg: 'RS256', use: 'sig' };
  const renovacoes = new Map<string, string>();
  const eventos = new Map<string, Record<string, unknown>>();
  const codigos = new Map<
    string,
    {
      nonce: string;
      desafio: string;
      clientId: string;
      escopos: string;
      institucional: boolean;
      importacao: boolean;
    }
  >();

  const json = (res: ServerResponse, corpo: unknown, status = 200, extra = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...extra });
    res.end(JSON.stringify(corpo));
  };
  const lerCorpo = async (req: IncomingMessage) => {
    const partes: Buffer[] = [];
    for await (const parte of req) partes.push(parte as Buffer);
    return Buffer.concat(partes).toString('utf8');
  };

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://stub.local');
    const metodo = req.method ?? 'GET';
    if (url.pathname === '/__chamadas') {
      if (metodo === 'DELETE') chamadas.length = 0;
      return json(res, chamadas);
    }
    chamadas.push({ metodo, caminho: url.pathname });
    const [, integracao = '', ...resto] = url.pathname.split('/');
    const caminho = `/${resto.join('/')}`;

    if (integracao === 'google-contas' && caminho === '/o/oauth2/v2/auth') {
      const p = url.searchParams;
      const destino = p.get('redirect_uri');
      if (
        !destino ||
        !p.get('state') ||
        !p.get('nonce') ||
        p.get('code_challenge_method') !== 'S256'
      )
        return json(res, { error: 'invalid_request' }, 400);
      const codigo = randomBytes(24).toString('base64url');
      const escopos = p.get('scope') ?? '';
      const institucional = escopos
        .split(' ')
        .includes('https://www.googleapis.com/auth/calendar.app.created');
      const importacao = escopos.split(' ').includes(escopoImportacao);
      codigos.set(codigo, {
        importacao,
        escopos,
        institucional,
        nonce: p.get('nonce') ?? '',
        desafio: p.get('code_challenge') ?? '',
        clientId: p.get('client_id') ?? '',
      });
      const volta = new URL(destino);
      volta.searchParams.set('code', codigo);
      volta.searchParams.set('state', p.get('state') ?? '');
      volta.searchParams.set(
        'scope',
        institucional || importacao ? escopos : `openid email ${escopoAgenda}`,
      );
      res.writeHead(302, { location: volta.href });
      return res.end();
    }
    if (integracao === 'google-oauth' && caminho === '/token' && metodo === 'POST') {
      const p = new URLSearchParams(await lerCorpo(req));
      if (p.get('grant_type') === 'refresh_token') {
        const escopo = renovacoes.get(p.get('refresh_token') ?? '');
        if (!escopo) return json(res, { error: 'invalid_grant' }, 400);
        return json(res, {
          access_token: `acesso-${randomUUID()}`,
          expires_in: 3600,
          scope: escopo,
          token_type: 'Bearer',
        });
      }
      const pedido = codigos.get(p.get('code') ?? '');
      codigos.delete(p.get('code') ?? '');
      const verificador = p.get('code_verifier') ?? '';
      if (
        !pedido ||
        createHash('sha256').update(verificador).digest('base64url') !== pedido.desafio
      )
        return json(res, { error: 'invalid_grant' }, 400);
      if (pedido.institucional) opcoes.antesDeTrocarAgendaInstitucional?.();
      const agora = Math.floor(Date.now() / 1000);
      const idToken = await new SignJWT({
        nonce: pedido.nonce,
        email: pedido.institucional ? `agenda@${dominio}` : 'pessoa-ficticia@example.test',
        email_verified: true,
        ...(!pedido.importacao && { hd: dominio }),
      })
        .setProtectedHeader({ alg: 'RS256', kid: jwk.kid, typ: 'JWT' })
        .setIssuer('https://accounts.google.com')
        .setAudience(pedido.clientId)
        .setSubject(pedido.importacao ? (opcoes.subjectAgendaImportacao?.() ?? sub) : sub)
        .setIssuedAt(agora)
        .setExpirationTime(agora + 600)
        .sign(privateKey);
      const refreshToken = `renovacao-${randomUUID()}`;
      renovacoes.set(refreshToken, pedido.importacao ? escopoImportacao : escopoAgenda);
      return json(res, {
        access_token: `acesso-${randomUUID()}`,
        refresh_token: refreshToken,
        id_token: idToken,
        expires_in: 3600,
        scope:
          pedido.institucional || pedido.importacao
            ? pedido.escopos
            : `openid email ${escopoAgenda}`,
        token_type: 'Bearer',
      });
    }
    if (integracao === 'google-oauth' && caminho === '/revoke') return json(res, {});
    if (integracao === 'google-apis' && caminho === '/oauth2/v3/certs') {
      return json(res, { keys: [jwk] }, 200, { 'cache-control': 'public, max-age=3600' });
    }
    if (
      integracao === 'google-apis' &&
      caminho.startsWith('/calendar/v3/calendars/primary/events')
    ) {
      if (metodo === 'GET' && opcoes.lerAgendaImportacao) {
        const id = caminho.split('/')[6];
        const dados = await opcoes.lerAgendaImportacao(id);
        return dados === undefined ? json(res, {}, 404) : json(res, dados);
      }
      if (metodo === 'GET' && caminho === '/calendar/v3/calendars/primary/events')
        return json(res, { items: [] });
      if (opcoes.perderRespostaAgenda) {
        if (metodo === 'POST' && caminho === '/calendar/v3/calendars/primary/events') {
          const evento = JSON.parse(await lerCorpo(req)) as Record<string, unknown>;
          if (typeof evento.id !== 'string') return json(res, {}, 422);
          if (eventos.has(evento.id)) return json(res, {}, 409);
          eventos.set(evento.id, { ...evento, status: 'confirmed', etag: '"ficticio"' });
          // Grava o efeito e deliberadamente não envia resposta. O prazo real do cliente
          // encerra a chamada. Uma consulta posterior ao evento ainda o encontra.
          return;
        }
        if (metodo === 'GET') {
          const evento = eventos.get(caminho.split('/').at(-1) ?? '');
          return evento ? json(res, evento) : json(res, {}, 404);
        }
      }
      if (metodo === 'DELETE') {
        res.writeHead(204);
        return res.end();
      }
      return json(res, { id: 'evento-ficticio', status: 'confirmed' });
    }
    if (integracao === 'google-apis' && /^\/(upload\/)?drive\/v3\/files/.test(caminho)) {
      return json(res, { id: 'arquivo-ficticio', ids: ['arquivo-ficticio'] });
    }
    if (integracao === 'openrouter' && caminho === '/api/v1/audio/transcriptions') {
      if (opcoes.falharTranscricao) {
        // O provedor recebeu o pedido completo e a resposta se perdeu antes de enviar cabeçalhos.
        for await (const _ of req) {
          /* descarta o áudio fictício */
        }
        return req.socket.destroy();
      }
      return json(res, { text: 'transcrição fictícia' });
    }
    if (integracao === 'openrouter' && caminho === '/api/v1/chat/completions') {
      for await (const _ of req) {
        /* descarta o pacote fictício sem registrá-lo */
      }
      return json(res, {
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content:
                // As notas imitam o modelo real em produção (05/12): o servidor as tira do texto.
                'Rascunho fictício do relatório do mês, escrito pelo simulador local a partir dos registros publicados à família.\n\n---\n\n**Notas para revisão (não fazem parte do relatório)**\n- Nota fictícia só para quem revisa.',
            },
          },
        ],
      });
    }
    return json(res, { error: 'sem_simulacao' }, 501);
  });

  const porta = opcoes.porta ?? 0;
  await new Promise<void>((pronto) => servidor.listen(porta, '127.0.0.1', pronto));
  const endereco = servidor.address();
  const url = `http://127.0.0.1:${typeof endereco === 'object' && endereco ? endereco.port : porta}`;
  return {
    url,
    chamadas,
    fechar: () => new Promise<void>((fim) => servidor.close(() => fim())),
  };
}

const principal = (globalThis as { process?: { argv?: string[] } }).process?.argv?.[1] ?? '';
if (principal.endsWith('stub-integracoes.ts')) {
  const ambiente =
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
  const stub = await iniciarStubIntegracoes({
    porta: Number((globalThis as { process?: { argv?: string[] } }).process?.argv?.[2] ?? 55428),
    sub: ambiente.FFCM_STUB_GOOGLE_SUB,
    dominio: ambiente.FFCM_STUB_GOOGLE_DOMINIO,
    perderRespostaAgenda: ambiente.FFCM_STUB_AGENDA_PERDER_RESPOSTA === '1',
    falharTranscricao: ambiente.FFCM_STUB_TRANSCRICAO_FALHAR === '1',
  });
  console.log(`stub-integracoes: ${stub.url}`);
}
