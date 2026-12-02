import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.ts';
import { id } from '../../web/fixtures/comum.ts';
import { sessaoAdministrador } from '../../web/fixtures/sessao.ts';
import {
  caminhoLista,
  caminhoSessao,
  casoNegado,
  cookieFixture,
  fluxoFixture,
  obterResposta,
  sondagens,
  transporteFixtureValido,
} from './francescato-fixture.mjs';

const [build, perfil = 'profissional', ...excedentes] = process.argv.slice(2);
assert.ok(
  build && ['profissional', 'administrador'].includes(perfil) && excedentes.length === 0,
  'Uso: francescato-manual.mjs BUILD [profissional|administrador]',
);

const entrada = '/_francescato';
const cookie = `${cookieFixture.name}=${cookieFixture.value}`;
const cenario = { administrador: perfil === 'administrador', extra: 'normal' };
const modo = cenario.administrador ? 'tecnica' : 'google';
const chaveFluxo = cenario.administrador ? 'fluxo-tecnico' : 'fluxo-google';
const entradasComSessao = [caminhoSessao, caminhoLista, sondagens[0]];
const csp = "connect-src 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'none'";

function responder(resposta, status, tipo, corpo) {
  resposta.writeHead(status, {
    'Content-Type': tipo,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  resposta.end(corpo);
}

function responderApi(resposta, fixture) {
  responder(
    resposta,
    fixture.status,
    'application/json; charset=utf-8',
    JSON.stringify(fixture.corpo),
  );
}

function erro(codigo) {
  return {
    status: statusErroHttp[codigo],
    corpo: criarErroPublicoSemCampos(codigo, id(99, 1)),
  };
}

const servidor = await preview({
  configFile: false,
  envDir: false,
  root: resolve('web'),
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0, cors: false },
  plugins: [
    {
      name: 'francescato-manual',
      configurePreviewServer(servidor) {
        servidor.middlewares.use((pedido, resposta, proximo) => {
          const endereco = servidor.httpServer.address();
          const host = `127.0.0.1:${endereco?.port}`;
          const origem = `http://${host}`;
          const url = URL.parse(pedido.url ?? '/', origem);
          if (pedido.headers.host !== host || url?.origin !== origem)
            return responder(
              resposta,
              403,
              'text/plain; charset=utf-8',
              'Use o endereço local impresso no terminal.',
            );

          // O build conserva sua própria CSP. Estas diretivas restringem também o
          // formulário externo e impedem cache do app por Service Worker na demonstração.
          resposta.setHeader('Content-Security-Policy', csp);

          if (pedido.method === 'GET' && url.pathname === entrada) {
            resposta.setHeader('Set-Cookie', `${cookie}; Path=/; HttpOnly; SameSite=Strict`);
            resposta.setHeader(
              'Content-Security-Policy',
              `default-src 'none'; script-src 'self'; ${csp}`,
            );
            return responder(
              resposta,
              200,
              'text/html; charset=utf-8',
              `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Francescato · sessão fictícia</title><script defer src="${entrada}/sessao.js"></script><p>Preparando sessão fictícia de ${perfil}…</p></html>`,
            );
          }
          if (pedido.method === 'GET' && url.pathname === `${entrada}/sessao.js`) {
            return responder(
              resposta,
              200,
              'text/javascript; charset=utf-8',
              `
sessionStorage.setItem('modo-acesso', ${JSON.stringify(modo)});
sessionStorage.setItem(${JSON.stringify(chaveFluxo)}, ${JSON.stringify(fluxoFixture)});
sessionStorage.setItem(${JSON.stringify(`sessao-${modo}`)}, ${JSON.stringify(sessaoAdministrador.session_id)});
location.replace('/#home');
`,
            );
          }
          if (url.pathname.startsWith('/api/')) {
            const cookies = pedido.headers.cookie?.split(';').map((item) => item.trim()) ?? [];
            if (
              !cookies.includes(cookie) ||
              (entradasComSessao.includes(url.pathname) &&
                !transporteFixtureValido(url.pathname, pedido.headers))
            )
              return responderApi(resposta, erro('nao_autenticado'));

            const fixture = obterResposta(url, pedido.method, cenario);
            return responderApi(resposta, fixture ?? erro('nao_encontrado'));
          }
          proximo();
        });
      },
    },
  ],
});

const endereco = servidor.httpServer.address();
assert.ok(endereco && typeof endereco !== 'string');
const origem = `http://127.0.0.1:${endereco.port}`;
console.log(`Sessão fictícia (${perfil}): ${origem}${entrada}`);
console.log(`Negativa na mesma aba: ${origem}/#paciente/${casoNegado}/visao`);
console.log('Ctrl+C encerra a demonstração.');
