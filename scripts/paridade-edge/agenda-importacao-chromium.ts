import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { type Response, chromium, expect } from '@playwright/test';
import {
  listaImportacaoAgendaSchema,
  previaImportacaoAgendaSchema,
} from '../../packages/contracts/src/agenda-google-importacao.ts';
import { sessaoNativaSchema } from '../../packages/contracts/src/identidade.ts';
import type { iniciarStubIntegracoes } from '../local/stub-integracoes.ts';
import {
  conferirDestinosChromium,
  servirDestinosChromium,
} from './agenda-importacao-edge-chromium.ts';
import {
  type observarProvedorPkce,
  retornoEsperadoDaAgenda,
} from './agenda-importacao-pkce-chromium.ts';
import { criarSessaoFicticia } from './sessao-ficticia.ts';
import { pessoa, sessao } from './tipos.ts';

const conectar = '/api/agenda/google/conectar';
const callback = '/api/agenda/google/callback';
const importacao = '/api/agenda/google/importacao';
const provedor = 'https://accounts.google.com';
const autorizar = '/o/oauth2/v2/auth';
const cookieOAuth = '__Host-ffcm-agenda-importacao';

export function iniciarSessaoFicticiaDaAba({ fluxo, id }: { fluxo: string; id: string }) {
  // Na recarga, pagehide apaga o id da sessão pelo cliente, mas preserva o fluxo da aba.
  if (sessionStorage.getItem('fluxo-google')) return;
  sessionStorage.setItem('modo-acesso', 'google');
  sessionStorage.setItem('fluxo-google', fluxo);
  sessionStorage.setItem('sessao-google', id);
}

export async function provarChromium({
  origem,
  ambiente,
  ajustesD8,
  stub,
  provedor: simulador,
  evento,
  outroEvento,
  divergirProximoSubject,
  conferirRecusaSubject,
  conferirItensPrivados,
  lerPersistencia,
}: {
  origem: string;
  ambiente: { supabaseUrl: string; anon: string; segredoJwt: string };
  ajustesD8: Readonly<Record<string, string>>;
  stub: Awaited<ReturnType<typeof iniciarStubIntegracoes>>;
  provedor: Awaited<ReturnType<typeof observarProvedorPkce>>;
  evento: { summary: string };
  outroEvento: { summary: string };
  divergirProximoSubject: () => void;
  conferirRecusaSubject: () => void;
  conferirItensPrivados: () => void;
  lerPersistencia: () => { vinculo: boolean; token: boolean };
}) {
  const temporario = process.env.TMPDIR;
  assert.ok(temporario && process.env.FFCM_TRAVA_DETIDA_TESTES === '1');
  assert.match(origem, /^https:\/\/localhost:554\d{2}$/);
  assert.match(simulador.url, /^http:\/\/127\.0\.0\.1:554\d{2}$/);
  const destinos = await servirDestinosChromium(ambiente.supabaseUrl, ajustesD8);
  const env = {
    ...process.env,
    ...ajustesD8,
    FFCM_INTEGRACOES_SIMULADAS: '1',
    // A Edge usa o stub já iniciado pelo runner. O servidor HTTPS só precisa do proxy.
    FFCM_INTEGRACOES_STUB_URL: '',
    FFCM_PROVA_EDGE_BASE: destinos.url,
    FFCM_SERVIDOR_LOCAL_TLS: join(temporario, 'agenda-importacao-https'),
  };
  const servidor = spawn(
    process.execPath,
    ['--experimental-transform-types', '--no-warnings', 'scripts/local/servidor-local.ts'],
    { env, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const fechou = once(servidor, 'close');
  let navegador: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let prazo: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      new Promise<void>((resolve) => {
        let saida = '';
        servidor.stdout.setEncoding('utf8').on('data', (texto: string) => {
          saida += texto;
          if (saida.includes(`servidor-local: ${origem} `)) resolve();
        });
      }),
      fechou.then(([codigo]) => {
        throw new Error(`Servidor HTTPS encerrou com código ${codigo}.`);
      }),
      new Promise<never>((_, reject) => {
        prazo = setTimeout(() => reject(new Error('Servidor HTTPS não ficou pronto.')), 20_000);
      }),
    ]);
    const fluxoTitular = 'AAAAAAAAAAAAAAAAAAAAAA';
    const fluxoOutro = 'BBBBBBBBBBBBBBBBBBBBBA';
    const titular = await criarSessaoFicticia(ambiente, 2, { fluxo: fluxoTitular });
    const outro = await criarSessaoFicticia(ambiente, 4, { fluxo: fluxoOutro });
    await conferirDestinosChromium(origem, {
      cookie: titular.cabecalhoCookie,
      'x-fluxo': fluxoTitular,
      'x-sessao': sessao(2),
    });
    navegador = await chromium.launch({
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
    });
    const contexto = await navegador.newContext({
      ignoreHTTPSErrors: true,
      serviceWorkers: 'block',
      timezoneId: 'America/Sao_Paulo',
    });
    const pagina = await contexto.newPage();
    pagina.setDefaultTimeout(10_000);
    await pagina.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));
    const cookies = (valores: Map<string, string>) =>
      [...valores].map(([name, value]) => ({ name, value, url: origem, secure: true }));
    await contexto.addCookies(cookies(titular.cookies));
    await contexto.addInitScript(iniciarSessaoFicticiaDaAba, {
      fluxo: fluxoTitular,
      id: sessao(2),
    });

    let caso: 'destino' | 'state' | 'cookie' | 'pkce' | 'subject' | 'positivo' = 'destino';
    let consentimentos = 0;
    let etapa = 'sessao-inicial';
    const http: { etapa: string; caminho: string; status: number }[] = [];
    let disponivelInicial: boolean | null = null;
    const troca: {
      sessao?: {
        status: number;
        fluxoEsperado: boolean;
        sessaoEsperada: boolean;
        titularEsperado: boolean;
        profissionalAtivo: boolean;
      };
      lista?: {
        status: number;
        fluxoEsperado: boolean;
        sessaoEsperada: boolean;
        disponivel: boolean | null;
        conectada: boolean | null;
        quantidadeItens: number | null;
      };
    } = {};
    pagina.on('response', (resposta) => {
      const url = new URL(resposta.url());
      if (
        url.origin === origem &&
        ['/api/sessao', importacao, conectar, callback].includes(url.pathname)
      )
        http.push({ etapa, caminho: url.pathname, status: resposta.status() });
    });
    await contexto.route('**/*', async (rota) => {
      const pedido = rota.request();
      const url = new URL(pedido.url());
      if (url.origin === origem) {
        if (
          url.pathname !== conectar ||
          pedido.method() !== 'POST' ||
          pedido.headers()['x-ffcm-agenda-importacao'] !== '1'
        )
          return rota.continue();
        const real = await rota.fetch({ maxRedirects: 0 });
        if (!real.ok() || caso === 'destino') return rota.fulfill({ response: real });
        const destino = new URL((await real.json()).url);
        assert.equal(destino.origin, simulador.url);
        assert.equal(destino.pathname, `/google-contas${autorizar}`);
        const canonico = new URL(autorizar, provedor);
        canonico.search = destino.search;
        const { 'content-length': _tamanhoAnterior, ...headers } = real.headers();
        assert.match(
          headers['set-cookie'] ?? '',
          /__Host-ffcm-agenda-importacao=.*HttpOnly; Secure; SameSite=Lax/,
        );
        return rota.fulfill({ response: real, headers, json: { url: canonico.href } });
      }
      if (url.origin !== provedor || url.pathname !== autorizar || !pedido.isNavigationRequest())
        return rota.abort('blockedbyclient');
      consentimentos++;
      const simulado = new URL(`/google-contas${autorizar}`, simulador.url);
      simulado.search = url.search;
      assert.equal(simulado.searchParams.get('redirect_uri'), `${origem}${callback}`);
      assert.match(simulado.searchParams.get('state') ?? '', /^importar_[\w-]{43}$/);
      assert.equal(simulado.searchParams.get('code_challenge_method'), 'S256');
      const desafioOriginal = simulado.searchParams.get('code_challenge') ?? '';
      const desafioDoStub = 'A'.repeat(43);
      if (caso === 'pkce') {
        assert.match(desafioOriginal, /^[\w-]{43}$/);
        assert.notEqual(desafioOriginal, desafioDoStub);
        simulado.searchParams.set('code_challenge', desafioDoStub);
      }
      const aprovacao = await fetch(simulado, { redirect: 'manual' });
      assert.equal(aprovacao.status, 302);
      const volta = new URL(aprovacao.headers.get('location') ?? '');
      assert.equal(volta.origin, origem);
      assert.equal(volta.pathname, callback);
      if (caso === 'pkce') {
        const codigo = volta.searchParams.get('code');
        assert.ok(codigo);
        simulador.registrar({ codigo, desafioOriginal, desafioDoStub });
      }
      if (caso === 'state') volta.searchParams.set('state', `importar_${'A'.repeat(43)}`);
      if (caso === 'cookie') await contexto.clearCookies({ name: cookieOAuth });
      return rota.fulfill({ status: 302, headers: { location: volta.href } });
    });

    const abrir = () => pagina.goto(`${origem}/#agenda`);
    const botao = pagina.getByRole('button', { name: 'Conectar Google Agenda para importar' });
    const tituloAgenda = pagina.locator('#agenda-operacao-titulo');
    const privados = pagina.getByRole('region', { name: 'Compromissos privados', exact: true });
    const listaPrevia = pagina.getByRole('list', { name: 'Prévia de eventos' });
    const itemAnterior = pagina.getByText(evento.summary, { exact: true });
    const eventoDaPrevia = pagina.getByText(outroEvento.summary, { exact: true });
    const chamadasCalendar = () =>
      stub.chamadas.filter(({ caminho }) => caminho.startsWith('/google-apis/calendar/'));
    const trocas = () =>
      stub.chamadas.filter(({ caminho }) => caminho === '/google-oauth/token').length;
    try {
      const [respostaSessao, respostaLista] = await Promise.all([
        pagina.waitForResponse((resposta) => new URL(resposta.url()).pathname === '/api/sessao'),
        pagina.waitForResponse((resposta) => new URL(resposta.url()).pathname === importacao),
        abrir(),
      ]);
      const resultado = await respostaLista.json().catch(() => null);
      disponivelInicial = typeof resultado?.disponivel === 'boolean' ? resultado.disponivel : null;
      console.log(
        'AGENDA_IMPORTACAO_CHROMIUM_INICIO',
        JSON.stringify({
          sessao: respostaSessao.status(),
          lista: respostaLista.status(),
          disponivel: disponivelInicial,
        }),
      );
      assert.equal(respostaSessao.status(), 200);
      assert.equal(respostaLista.status(), 200);
      assert.equal(disponivelInicial, true);

      etapa = 'destino';
      await botao.click();
      await expect(
        pagina.getByRole('alert').filter({ hasText: 'Não foi possível concluir' }),
      ).toBeVisible();
      assert.equal(consentimentos, 0);
      assert.equal(trocas(), 0);
      assert.deepEqual(lerPersistencia(), { vinculo: false, token: false });

      for (const negativo of ['state', 'cookie', 'pkce', 'subject'] as const) {
        caso = negativo;
        if (negativo === 'subject') divergirProximoSubject();
        etapa = negativo;
        const retorno = pagina.waitForResponse(
          (resposta) => new URL(resposta.url()).pathname === callback,
        );
        await botao.click();
        const res = await retorno;
        if (negativo === 'pkce' || negativo === 'subject') {
          etapa = `${negativo}-callback`;
          assert.equal(res.status(), 303);
          const destino = new URL(res.headers().location ?? '', origem);
          assert.ok(retornoEsperadoDaAgenda(destino, origem, 'autorizar-novamente'));
          assert.equal(trocas(), negativo === 'pkce' ? 1 : 2);
          assert.equal(simulador.emissoes(), negativo === 'subject' ? 1 : 0);
          if (negativo === 'subject') {
            conferirRecusaSubject();
            assert.equal(chamadasCalendar().length, 0);
          } else {
            const recusa = simulador.resultado();
            assert.deepEqual(recusa, {
              status: 400,
              correspondeAoDesafioOriginal: true,
              divergeDoDesafioDoStub: true,
              invalidGrant: true,
              emitiuToken: false,
            });
            console.log(
              'AGENDA_IMPORTACAO_CHROMIUM_PKCE_CALLBACK',
              JSON.stringify({
                status: res.status(),
                caminho: destino.pathname,
                estado: 'autorizar-novamente',
                provedor: recusa,
              }),
            );
          }
          etapa = `${negativo}-retorno-ui`;
          await expect(privados.getByRole('status')).toHaveText(
            'A autorização da importação não foi concluída. Conecte novamente.',
          );
          await expect(botao).toBeVisible();
          await expect(
            privados.getByRole('button', { name: 'Ver eventos do Google Agenda' }),
          ).toHaveCount(0);
          const paginaDeRetorno = new URL(pagina.url());
          assert.ok(retornoEsperadoDaAgenda(paginaDeRetorno, origem, null));
          assert.ok(!(await contexto.cookies(origem)).some(({ name }) => name === cookieOAuth));
          const persistencia = lerPersistencia();
          assert.deepEqual(persistencia, { vinculo: false, token: false });
          console.log(
            negativo === 'pkce'
              ? 'AGENDA_IMPORTACAO_CHROMIUM_PKCE_RECUSADO'
              : 'AGENDA_IMPORTACAO_CHROMIUM_SUBJECT_DIVERGENTE_OK',
            JSON.stringify({ retornoLimpo: paginaDeRetorno.search === '', persistencia }),
          );
        } else {
          assert.equal(res.status(), 503);
          assert.equal(trocas(), 0);
          await res.finished();
          await pagina.waitForURL(`${origem}${callback}?*`);
          await abrir();
        }
      }

      caso = 'positivo';
      etapa = 'consentimento';
      const retorno = pagina.waitForResponse(
        (resposta) => new URL(resposta.url()).pathname === callback,
      );
      await botao.click();
      const autorizado = await retorno;
      assert.equal(autorizado.status(), 303);
      assert.ok(
        retornoEsperadoDaAgenda(
          new URL(autorizado.headers().location ?? '', origem),
          origem,
          'conectada',
        ),
      );
      assert.equal(trocas(), 3);
      assert.equal(consentimentos, 5);
      assert.equal(simulador.emissoes(), 2);
      etapa = 'importacao';
      const previa = pagina.getByRole('button', { name: 'Ver eventos do Google Agenda' });
      await expect(previa).toBeVisible();
      assert.ok(!(await contexto.cookies(origem)).some(({ name }) => name === cookieOAuth));
      const [respostaPrevia] = await Promise.all([
        pagina.waitForResponse(
          (r) => r.url() === origem + importacao && r.request().postDataJSON()?.acao === 'previa',
        ),
        previa.click(),
      ]);
      assert.equal(respostaPrevia.status(), 200);
      const dadosPrevia = previaImportacaoAgendaSchema.parse(await respostaPrevia.json());
      const pendente = dadosPrevia.itens.find((item) => item.titulo === outroEvento.summary);
      assert.ok(pendente);
      await expect(listaPrevia).toContainText(evento.summary);
      await pagina.getByRole('button', { name: `Importar ${evento.summary}`, exact: true }).click();
      await expect(
        pagina.getByRole('button', { name: `Remover ${evento.summary} da Agenda privada` }),
      ).toBeVisible();
      await expect(listaPrevia).toContainText(outroEvento.summary);
      assert.ok(
        stub.chamadas.some(
          ({ caminho, metodo }) =>
            caminho === '/google-apis/calendar/v3/calendars/primary/events' && metodo === 'GET',
        ),
      );
      assert.ok(
        stub.chamadas
          .filter(({ caminho }) => caminho.includes('/calendars/'))
          .every(({ metodo }) => metodo === 'GET'),
      );

      conferirItensPrivados();
      etapa = 'troca-recarregar';
      await contexto.addCookies(cookies(outro.cookies));
      await pagina.evaluate(
        ({ fluxo, id }) => {
          sessionStorage.setItem('fluxo-google', fluxo);
          sessionStorage.setItem('sessao-google', id);
        },
        { fluxo: fluxoOutro, id: sessao(4) },
      );
      const pedidoLocal = (resposta: Response, caminho: string, metodo: string) => {
        const url = new URL(resposta.url());
        return (
          url.origin === origem &&
          url.pathname === caminho &&
          resposta.request().method() === metodo
        );
      };
      // Observe o primeiro listar da nova página, mesmo se vier com a identidade errada.
      // Conferir os cabeçalhos depois da captura distingue fluxo incorreto de ausência da leitura.
      const listaDaTroca = pagina
        .waitForResponse(
          (resposta) =>
            pedidoLocal(resposta, importacao, 'POST') &&
            resposta.request().postDataJSON()?.acao === 'listar',
        )
        .catch(() => undefined);
      const [sessaoDaTroca] = await Promise.all([
        pagina.waitForResponse((resposta) => pedidoLocal(resposta, '/api/sessao', 'GET')),
        pagina.reload(),
      ]);

      etapa = 'troca-identidade';
      const corpoSessao = await sessaoDaTroca.json().catch(() => null);
      const identidade = sessaoNativaSchema.safeParse(corpoSessao?.dados).data;
      troca.sessao = {
        status: sessaoDaTroca.status(),
        fluxoEsperado: sessaoDaTroca.request().headers()['x-fluxo'] === fluxoOutro,
        sessaoEsperada: identidade?.session_id === sessao(4),
        titularEsperado: identidade?.usuario.id === pessoa(4),
        profissionalAtivo:
          identidade?.usuario.perfil === 'profissional' && identidade.usuario.ativo,
      };
      assert.deepEqual(troca.sessao, {
        status: 200,
        fluxoEsperado: true,
        sessaoEsperada: true,
        titularEsperado: true,
        profissionalAtivo: true,
      });

      etapa = 'troca-lista';
      const segundaLista = await listaDaTroca;
      assert.ok(segundaLista);
      const corpoLista = await segundaLista.json().catch(() => null);
      // O contrato admite omissão por compatibilidade. Aqui exigimos a negativa explícita.
      assert.equal(corpoLista?.disponivel, false);
      const lista = listaImportacaoAgendaSchema.safeParse(corpoLista).data;
      const cabecalhos = segundaLista.request().headers();
      troca.lista = {
        status: segundaLista.status(),
        fluxoEsperado: cabecalhos['x-fluxo'] === fluxoOutro,
        sessaoEsperada: cabecalhos['x-sessao'] === sessao(4),
        disponivel: lista?.disponivel ?? null,
        conectada: lista?.conectada ?? null,
        quantidadeItens: lista?.itens.length ?? null,
      };
      assert.deepEqual(troca.lista, {
        status: 200,
        fluxoEsperado: true,
        sessaoEsperada: true,
        disponivel: false,
        conectada: false,
        quantidadeItens: 0,
      });
      console.log('AGENDA_IMPORTACAO_CHROMIUM_TROCA_API', JSON.stringify(troca));

      etapa = 'troca-rota-agenda';
      await expect(tituloAgenda).toBeVisible();
      assert.ok(retornoEsperadoDaAgenda(new URL(pagina.url()), origem, null));
      etapa = 'troca-sem-inscricao';
      await expect(
        privados.getByRole('button', { name: 'Conectar Google Agenda para importar' }),
      ).toHaveCount(0);
      etapa = 'troca-previa-descartada';
      await expect(listaPrevia).toHaveCount(0);
      etapa = 'troca-item-anterior-ausente';
      await expect(itemAnterior).toHaveCount(0);
      etapa = 'troca-evento-anterior-ausente';
      await expect(eventoDaPrevia).toHaveCount(0);
      await expect(privados).toHaveCount(0);
      console.log('AGENDA_IMPORTACAO_CHROMIUM_SEGUNDO_SEM_OFERTA_OK');

      // Contraprova HTTP pelo proxy com os cookies da segunda sessão. O DOM não oferece aceite.
      etapa = 'aceite-alheio-http';
      const antes = chamadasCalendar().length;
      assert.ok(antes > 0);
      const negado = await contexto.request.post(origem + importacao, {
        headers: { origin: origem, 'x-fluxo': fluxoOutro, 'x-sessao': sessao(4) },
        data: { acao: 'aceitar', comprovante: pendente.comprovante },
        maxRedirects: 0,
        timeout: 10_000,
      });
      assert.equal(negado.status(), 403);
      assert.equal(chamadasCalendar().length - antes, 0);
      assert.ok(chamadasCalendar().every(({ metodo }) => metodo === 'GET'));
      console.log('AGENDA_IMPORTACAO_HTTP_ACEITE_ALHEIO_403_ZERO_CALENDAR_OK');
      etapa = 'persistencia-apos-recusa';
      conferirItensPrivados();
      console.log('AGENDA_IMPORTACAO_SQL_CONTAGENS_PRIVADAS_OK');
      console.log('AGENDA_IMPORTACAO_CHROMIUM_HTTPS_OAUTH_E_TROCA_DE_SESSAO_OK');
    } catch (erro) {
      const url = new URL(pagina.url());
      console.error(
        'AGENDA_IMPORTACAO_CHROMIUM_FALHOU',
        JSON.stringify({
          etapa,
          tipo: erro instanceof Error ? erro.name : 'Erro',
          origemLocal: url.origin === origem,
          rotaAgenda: url.hash === '#agenda',
          tituloAgendaVisivel: await tituloAgenda.isVisible().catch(() => false),
          privadosVisiveis: await privados.isVisible().catch(() => false),
          botaoVisivel: await botao.isVisible().catch(() => false),
          previaPresente: (await listaPrevia.count().catch(() => 0)) > 0,
          itemAnteriorPresente: (await itemAnterior.count().catch(() => 0)) > 0,
          eventoDaPreviaPresente: (await eventoDaPrevia.count().catch(() => 0)) > 0,
          disponivelInicial,
          troca,
          http,
        }),
      );
      throw new Error(`Prova Chromium interrompida na etapa ${etapa}.`);
    }
  } finally {
    clearTimeout(prazo);
    try {
      await navegador?.close();
    } finally {
      servidor.kill();
      try {
        await fechou;
      } finally {
        await destinos.encerrar();
      }
    }
  }
}
