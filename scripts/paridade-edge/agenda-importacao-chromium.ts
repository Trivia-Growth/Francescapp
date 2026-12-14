import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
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
import { sessao } from './tipos.ts';

const conectar = '/api/agenda/google/conectar';
const callback = '/api/agenda/google/callback';
const importacao = '/api/agenda/google/importacao';
const provedor = 'https://accounts.google.com';
const autorizar = '/o/oauth2/v2/auth';
const cookieOAuth = '__Host-ffcm-agenda-importacao';

export async function provarChromium({
  origem,
  ambiente,
  ajustesD8,
  stub,
  provedor: simulador,
  evento,
  outroEvento,
  lerPersistencia,
}: {
  origem: string;
  ambiente: { supabaseUrl: string; anon: string; segredoJwt: string };
  ajustesD8: Readonly<Record<string, string>>;
  stub: Awaited<ReturnType<typeof iniciarStubIntegracoes>>;
  provedor: Awaited<ReturnType<typeof observarProvedorPkce>>;
  evento: { summary: string };
  outroEvento: { summary: string };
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
    await contexto.addInitScript(
      ({ fluxo, id }) => {
        if (sessionStorage.getItem('sessao-google')) return;
        sessionStorage.setItem('modo-acesso', 'google');
        sessionStorage.setItem('fluxo-google', fluxo);
        sessionStorage.setItem('sessao-google', id);
      },
      { fluxo: fluxoTitular, id: sessao(2) },
    );

    let caso: 'destino' | 'state' | 'cookie' | 'pkce' | 'positivo' = 'destino';
    let consentimentos = 0;
    let etapa = 'sessao-inicial';
    const http: { etapa: string; caminho: string; status: number }[] = [];
    let disponivelInicial: boolean | null = null;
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

      for (const negativo of ['state', 'cookie', 'pkce'] as const) {
        caso = negativo;
        etapa = negativo;
        const retorno = pagina.waitForResponse(
          (resposta) => new URL(resposta.url()).pathname === callback,
        );
        await botao.click();
        const res = await retorno;
        if (negativo === 'pkce') {
          etapa = 'pkce-callback';
          assert.equal(res.status(), 303);
          const destino = new URL(res.headers().location ?? '', origem);
          assert.ok(retornoEsperadoDaAgenda(destino, origem, 'autorizar-novamente'));
          assert.equal(trocas(), 1);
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
          etapa = 'pkce-retorno-ui';
          const privados = pagina.getByRole('region', { name: 'Compromissos privados' });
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
            'AGENDA_IMPORTACAO_CHROMIUM_PKCE_RECUSADO',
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
      assert.equal(trocas(), 2);
      assert.equal(consentimentos, 4);
      etapa = 'importacao';
      const previa = pagina.getByRole('button', { name: 'Ver eventos do Google Agenda' });
      await expect(previa).toBeVisible();
      assert.ok(!(await contexto.cookies(origem)).some(({ name }) => name === cookieOAuth));
      await previa.click();
      const listaPrevia = pagina.getByRole('list', { name: 'Prévia de eventos' });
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

      etapa = 'troca-de-sessao';
      await contexto.addCookies(cookies(outro.cookies));
      await pagina.evaluate(
        ({ fluxo, id }) => {
          sessionStorage.setItem('fluxo-google', fluxo);
          sessionStorage.setItem('sessao-google', id);
        },
        { fluxo: fluxoOutro, id: sessao(4) },
      );
      await pagina.reload();
      await expect(botao).toBeVisible();
      await expect(listaPrevia).toHaveCount(0);
      await expect(pagina.getByText(evento.summary, { exact: true })).toHaveCount(0);
      await expect(pagina.getByText(outroEvento.summary, { exact: true })).toHaveCount(0);
      console.log('AGENDA_IMPORTACAO_CHROMIUM_HTTPS_OAUTH_E_TROCA_DE_SESSAO_OK');
    } catch (erro) {
      const url = new URL(pagina.url());
      const tituloAgenda = pagina.getByRole('heading', { name: 'Agenda', exact: true });
      console.error(
        'AGENDA_IMPORTACAO_CHROMIUM_FALHOU',
        JSON.stringify({
          etapa,
          tipo: erro instanceof Error ? erro.name : 'Erro',
          origemLocal: url.origin === origem,
          rotaAgenda: url.hash === '#agenda',
          tituloAgendaVisivel: await tituloAgenda.isVisible().catch(() => false),
          botaoVisivel: await botao.isVisible().catch(() => false),
          disponivelInicial,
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
