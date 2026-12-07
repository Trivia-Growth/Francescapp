import { estadoAgendaEspelhoSchema } from '../../../packages/contracts/src/agenda-operacao.ts';
import { z } from 'zod';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import type { ConexaoCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import { criarStateAgenda } from '../../../supabase/functions/_shared/agenda-google-state.ts';
import type { ConfiguracaoOAuthAgenda } from '../../../supabase/functions/_shared/agenda-google-oauth.ts';
import { escoposEspelhoGoogle } from '../../../supabase/functions/_shared/agenda-google-oauth.ts';
import { transacaoEspelho } from '../../../supabase/functions/_shared/agenda-espelho/postgres.ts';
import { criarInfraGoogleJwks } from '../../../supabase/functions/_shared/identidade/google-jwks.ts';
import { autorizarOperacaoNativa } from './auth-nativo/operacao-protegida.ts';
import { criarCookieAgenda } from './agenda-google-cookie.ts';
import { processarConexaoAgenda } from './agenda-google-conexao-handler.ts';

const jwks = criarInfraGoogleJwks();
const papel = 'ffcmapp_agenda_espelho_oauth_executor';

export function pedidoAgendaInstitucional(request: Request): boolean {
  const url = new URL(request.url);
  const caminho = url.pathname;
  if (caminho === '/api/agenda/google/callback')
    return /^espelho_[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('state') ?? '');
  return (
    (caminho === '/api/agenda/google/conectar' || caminho === '/api/agenda/google/conexao') &&
    request.headers.get('x-ffcm-agenda-institucional') === '1'
  );
}

async function autorizarAgendaInstitucional(request: Request, fonte: FonteDeConfiguracao) {
  const atual = await autorizarOperacaoNativa(request, fonte);
  if (atual.estado !== 'autorizado' || atual.sessao.usuario.perfil !== 'administrador') return null;
  return { usuarioId: atual.sessao.usuario.id, sessaoId: atual.sessao.session_id };
}

export async function consultarAgendaInstitucional(
  request: Request,
  fonte: FonteDeConfiguracao,
  pool: ConexaoCofrePostgres,
) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (request.method !== 'GET' || new URL(request.url).search)
    return new Response(null, { status: 405, headers });
  const admin = await autorizarAgendaInstitucional(request, fonte);
  if (!admin) return new Response(null, { status: 401, headers });
  const resumo = await transacaoEspelho(pool, papel, async (db) => {
    const resposta = await db.query(
      'select identidade.agenda_espelho_status($1::uuid,$2::uuid) as resultado',
      [admin.usuarioId, admin.sessaoId],
    );
    return estadoAgendaEspelhoSchema.parse(resposta.rows[0]?.resultado);
  });
  return Response.json(resumo, { headers });
}

export async function comporAgendaInstitucional(
  request: Request,
  fonte: FonteDeConfiguracao,
  pool: ConexaoCofrePostgres,
  oauth: ConfiguracaoOAuthAgenda,
  origem: string,
  dominio: string,
  chaves: Readonly<{ stateEspelho: Uint8Array; cookieEspelho: Uint8Array }>,
): Promise<Response> {
  const executar = (consulta: string, args: unknown[]) =>
    transacaoEspelho(
      pool,
      papel,
      async (db) => (await db.query(consulta, args)).rows[0]?.resultado,
    );
  const emailInstitucional = `agenda@${dominio}`;
  return await processarConexaoAgenda(request, {
    origem,
    retorno: '/#administracao/configuracao',
    oauth: { ...oauth, escopos: escoposEspelhoGoogle, prefixoState: 'espelho_' },
    emailInstitucional,
    validacao: (nonce) => ({
      audienciaEsperada: oauth.clientId,
      dominioWorkspace: dominio,
      nonceEsperado: nonce,
      chaveDeVerificacao: jwks.chaveDeVerificacao,
    }),
    state: criarStateAgenda(chaves.stateEspelho, {
      async registrar(dados) {
        await executar(
          'select identidade.agenda_espelho_registrar_state($1::uuid,$2::uuid,$3::text,$4::text)',
          [dados.usuarioId, dados.sessaoId, dados.hash, dados.selado],
        );
      },
      async consumir(dados) {
        return z
          .object({ selado: z.string(), geracao: z.string() })
          .nullable()
          .parse(
            await executar(
              'select identidade.agenda_espelho_consumir_state($1::uuid,$2::uuid,$3::text) as resultado',
              [dados.usuarioId, dados.sessaoId, dados.hash],
            ),
          );
      },
    }),
    cookie: criarCookieAgenda(chaves.cookieEspelho, true),
    autorizar: (pedido) => autorizarAgendaInstitucional(pedido, fonte),
    async salvar(refresh, geracao, admin, subject) {
      await executar(
        'select identidade.agenda_espelho_salvar_conta($1::uuid,$2::uuid,$3::bigint,$4::text,$5::text,$6::text)',
        [admin.usuarioId, admin.sessaoId, geracao, subject, emailInstitucional, refresh],
      );
    },
  });
}
