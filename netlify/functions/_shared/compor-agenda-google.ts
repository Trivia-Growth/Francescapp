import type { ContextoImportacaoHospedada } from './agenda-google-importacao-hospedada.ts';
import { comporImportacaoAgenda, pedidoImportacaoAgenda } from './agenda-google-importacao.ts';
import { retirarVinculoAgenda } from './agenda-google-retirar-vinculo-handler.ts';
import { criarIntencaoDesconexao } from './agenda-google-desconexao-intencao.ts';
import { processarDesconexaoAgenda } from './agenda-google-desconexao-handler.ts';
import { consultarVinculosAgenda } from './agenda-google-consulta-vinculos-handler.ts';
import { processarVinculoAgenda } from './agenda-google-vinculo-handler.ts';
import { processarReconciliacaoAgenda } from './agenda-google-reconciliacao-handler.ts';
import { processarEscritaAgenda } from './agenda-google-escrita-handler.ts';
import { processarLeituraAgenda } from './agenda-google-leitura-handler.ts';
import { criarCanalAgenda } from '../../../supabase/functions/_shared/agenda-google-canal.ts';
import { criarExecutorAgendaPostgres } from '../../../supabase/functions/_shared/agenda-google-postgres.ts';
import { criarRepositorioAgenda } from '../../../supabase/functions/_shared/agenda-google-repositorio.ts';
import { criarStateAgenda } from '../../../supabase/functions/_shared/agenda-google-state.ts';
import { criarExecutorCofrePostgres } from '../../../supabase/functions/_shared/cofre-vault-postgres.ts';
import { criarInfraGoogleJwks } from '../../../supabase/functions/_shared/identidade/google-jwks.ts';
import { autorizarOperacaoNativa } from './auth-nativo/operacao-protegida.ts';
import { carregarConfiguracaoAuthNativo } from './auth-nativo/cliente.ts';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import {
  configurarDependenciasNativas,
  type DependenciasNativas,
} from './configurar-dependencias-nativas.ts';
import { carregarCofreNativo } from './cofre-nativo.ts';
import { criarCookieAgenda } from './agenda-google-cookie.ts';
import { processarConexaoAgenda } from './agenda-google-conexao-handler.ts';
import { lerSegredoIntegracao } from './segredo-integracao.ts';
import { servicoAtivo, textoConfigurado } from './configuracao-servidor.ts';
import { derivarChavesAgendaGoogle } from './chaves-agenda-google.ts';

import {
  comporAgendaInstitucional,
  consultarAgendaInstitucional,
  pedidoAgendaInstitucional,
} from './agenda-google-institucional.ts';

const jwks = criarInfraGoogleJwks();

/** Disponibilidade pelo catálogo não substitui sessão, atestado ou autorização SQL. */
export async function comporAgendaGoogle(
  request: Request,
  fonte: FonteDeConfiguracao,
  compartilhadas?: Omit<DependenciasNativas, 'fonte'>,
  configurar: (fonte: FonteDeConfiguracao) => DependenciasNativas = configurarDependenciasNativas,
  hospedada?: ContextoImportacaoHospedada,
): Promise<Response> {
  let dependencias = compartilhadas;
  const obterDependencias = () => {
    dependencias ??= configurar(fonte);
    return dependencias;
  };
  try {
    const origem = carregarConfiguracaoAuthNativo(fonte).origem;
    if (pedidoImportacaoAgenda(request))
      return await comporImportacaoAgenda(request, fonte, obterDependencias, origem, hospedada);
    const deps = obterDependencias();
    const institucional = pedidoAgendaInstitucional(request);
    if (institucional && new URL(request.url).pathname === '/api/agenda/google/conexao')
      return await consultarAgendaInstitucional(request, fonte, deps.pool);
    // O ajuste institucional é administrativo. As operações do OAuth o leem no
    // catálogo privado, na mesma transação que autoriza ou consome o consentimento.
    if (!institucional && !(await servicoAtivo(deps.pool, 'ffcm.agenda_google.ativa', false)))
      throw new Error();
    const referencia = deps.referencias.referenciaHmac;
    const [clientId, clientSecret] = await Promise.all([
      lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_calendar_client_id'),
      lerSegredoIntegracao(deps.pool, 'ffcmapp.integracao.google_calendar_client_secret'),
    ]);
    const dominio = await textoConfigurado(deps.pool, 'ffcm.agenda_google.dominio_workspace', '');
    if (
      !/^ffcmapp\.cifra\.[a-z0-9][a-z0-9_-]{0,63}$/.test(referencia) ||
      !clientId ||
      !clientSecret ||
      !dominio
    )
      throw new Error();
    const [cofre, textoChave] = await Promise.all([
      institucional
        ? undefined
        : carregarCofreNativo(deps.pool, deps.referencias, deps.keyIdAtestado, request.signal),
      criarExecutorCofrePostgres(deps.pool).executar('identidade.ler_chave_cifra_vault', {
        p_referencia: referencia,
      }),
    ]);
    if (typeof textoChave !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(textoChave))
      throw new Error();
    const binario = atob(textoChave);
    const chave = Uint8Array.from(binario, (caractere) => caractere.charCodeAt(0));
    if (chave.length !== 32 || btoa(binario) !== textoChave) throw new Error();
    const chaves = await derivarChavesAgendaGoogle(chave);
    chave.fill(0);
    const oauth = { clientId, clientSecret, redirectUri: `${origem}/api/agenda/google/callback` };
    if (institucional)
      return await comporAgendaInstitucional(
        request,
        fonte,
        deps.pool,
        oauth,
        origem,
        dominio,
        chaves,
      );

    if (!cofre) throw new Error();
    const executar = criarExecutorAgendaPostgres(deps.pool);
    let identidade: { usuarioId: string; sessaoId: string; subjectGoogle: string } | undefined;
    const canal = {
      async identidade() {
        return identidade ?? null;
      },
      async chamar(nome: string, argumentos: Record<string, string>) {
        if (!identidade) throw new Error();
        return criarCanalAgenda({
          identidade,
          keyId: deps.keyIdAtestado,
          atestador: cofre.atestador,
          executar,
        }).chamar(nome, argumentos);
      },
    };
    const repositorio = criarRepositorioAgenda(canal);
    const autorizar = async (pedido: Request) => {
      const autorizacao = await autorizarOperacaoNativa(pedido, fonte);
      if (autorizacao.estado !== 'autorizado') {
        identidade = undefined;
        return null;
      }
      const resultado = await autorizacao.contexto.cliente.auth.getUser();
      if (
        resultado.error ||
        autorizacao.contexto.cookiesAlterados ||
        resultado.data.user?.id !== autorizacao.sessao.usuario.id
      ) {
        identidade = undefined;
        return null;
      }
      const google =
        resultado.data.user.identities?.filter((item) => item.provider === 'google') ?? [];
      const subject = google.length === 1 ? google[0]?.identity_data?.sub : undefined;
      if (typeof subject !== 'string' || !subject) {
        identidade = undefined;
        return null;
      }
      identidade = {
        usuarioId: autorizacao.sessao.usuario.id,
        sessaoId: autorizacao.sessao.session_id,
        subjectGoogle: subject,
      };
      return identidade;
    };
    if (
      ['/api/agenda/google/pendencia', '/api/agenda/google/reconciliar'].includes(
        new URL(request.url).pathname,
      )
    ) {
      return await processarReconciliacaoAgenda(request, {
        origem,
        oauth,
        autorizar,
        lerCredencial: () => repositorio.lerCredencial(),
        pendencia: () => repositorio.pendencia(),
        resolverEscrita: (...args) => repositorio.resolverEscrita(...args),
      });
    }
    if (new URL(request.url).pathname === '/api/agenda/google/vinculos/consulta') {
      return await consultarVinculosAgenda(request, {
        origem,
        autorizar,
        lerCredencial: () => repositorio.lerCredencial(),
        consultarVinculos: (...args) => repositorio.consultarVinculos(...args),
        cifra: cofre.cifra,
      });
    }
    if (new URL(request.url).pathname === '/api/agenda/google/vinculos/retirar') {
      return await retirarVinculoAgenda(request, {
        origem,
        autorizar,
        lerCredencial: () => repositorio.lerCredencial(),
        retirarVinculo: (...args) => repositorio.retirarVinculo(...args),
      });
    }
    if (new URL(request.url).pathname === '/api/agenda/google/vinculos') {
      return await processarVinculoAgenda(request, {
        origem,
        oauth,
        autorizar,
        lerCredencial: () => repositorio.lerCredencial(),
        vincularPaciente: (...args) => repositorio.vincularPaciente(...args),
      });
    }
    if (
      [
        '/api/agenda/google/desconectar',
        '/api/agenda/google/conexao',
        '/api/agenda/google/desconexao/recibo',
        '/api/agenda/google/desconexao/cancelar',
      ].includes(new URL(request.url).pathname)
    ) {
      return await processarDesconexaoAgenda(request, {
        origem,
        intencao: criarIntencaoDesconexao(chaves.desconexao),
        autorizar,
        statusConexao: (subject) => repositorio.statusConexao(subject),
        consultarDesconexao: (...args) => repositorio.consultarDesconexao(...args),
        cancelarDesconexao: (...args) => repositorio.cancelarDesconexao(...args),
        desconectar: (...args) => repositorio.desconectar(...args),
      });
    }
    if (new URL(request.url).pathname === '/api/agenda/google/operacoes') {
      return await processarEscritaAgenda(request, {
        origem,
        oauth,
        autorizar,
        lerCredencial: () => repositorio.lerCredencial(),
        reservarEscrita: (...args) => repositorio.reservarEscrita(...args),
        resolverEscrita: (...args) => repositorio.resolverEscrita(...args),
      });
    }
    if (new URL(request.url).pathname === '/api/agenda/google/compromissos') {
      return await processarLeituraAgenda(request, {
        origem,
        oauth,
        autorizar,
        lerCredencial: () => repositorio.lerCredencial(),
      });
    }
    return await processarConexaoAgenda(request, {
      origem,
      retorno: '/?agenda=conectada',
      oauth,
      validacao: (nonce) => ({
        audienciaEsperada: clientId,
        dominioWorkspace: dominio,
        nonceEsperado: nonce,
        chaveDeVerificacao: jwks.chaveDeVerificacao,
      }),
      state: criarStateAgenda(chaves.state, repositorio),
      cookie: criarCookieAgenda(chaves.cookie),
      autorizar,
      async salvar(refresh, geracao, atual, subject) {
        if (
          !identidade ||
          identidade.usuarioId !== atual.usuarioId ||
          identidade.sessaoId !== atual.sessaoId
        )
          throw new Error();
        await repositorio.salvarCredencial(refresh, geracao, subject);
      },
    });
  } finally {
    const pool = dependencias?.pool;
    if (!compartilhadas && pool && 'end' in pool && typeof pool.end === 'function')
      await pool.end();
  }
}
