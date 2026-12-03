import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { preview } from 'vite';
import { criarErroPublicoSemCampos, statusErroHttp } from '../../packages/contracts/src/erros.ts';
import { id } from '../../web/fixtures/comum.ts';
import {
  acessoFixture,
  atrasoDaResposta,
  caminhoResumo,
  casoNegado,
  cookieFixture,
  exigeTransporteFixture,
  fluxoFixture,
  transporteFixtureValido,
} from './francescato-fixture.mjs';
import { aceitaPedidoDeConteudo, obterRespostaConteudo } from './home-conteudo-fixture.mjs';

const [build, perfil = 'profissional', extra = 'normal', ...excedentes] = process.argv.slice(2);
const cenarios = [
  'normal',
  'resumo-lento',
  'resumo-falha',
  'agenda-lenta',
  'familia-sem-vinculo',
  'agenda-sem-escrita',
  'administrador-sem-cadastro',
];
assert.ok(
  build &&
    ['profissional', 'administrador', 'familia'].includes(perfil) &&
    cenarios.includes(extra) &&
    (extra !== 'familia-sem-vinculo' || perfil === 'familia') &&
    (extra !== 'agenda-sem-escrita' || perfil === 'profissional') &&
    (extra !== 'administrador-sem-cadastro' || perfil === 'administrador') &&
    excedentes.length === 0,
  `Uso: francescato-manual.mjs BUILD [profissional|administrador|familia] [${cenarios.join('|')}]`,
);

const entrada = '/_francescato';
const cookie = `${cookieFixture.name}=${cookieFixture.value}`;
const cenario = { perfil, extra, atraso: 0 };
const { modo, chaveFluxo, sessao } = acessoFixture(perfil);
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
sessionStorage.setItem(${JSON.stringify(`sessao-${modo}`)}, ${JSON.stringify(sessao)});
location.replace('/#home');
`,
            );
          }
          if (url.pathname.startsWith('/api/')) {
            const cookies = pedido.headers.cookie?.split(';').map((item) => item.trim()) ?? [];
            if (
              !cookies.includes(cookie) ||
              (exigeTransporteFixture(url.pathname) &&
                !transporteFixtureValido(url.pathname, pedido.headers, perfil))
            )
              return responderApi(resposta, erro('nao_autenticado'));

            if (!aceitaPedidoDeConteudo(url.pathname, pedido.method))
              return responderApi(resposta, erro('sem_permissao'));
            const fixture =
              obterRespostaConteudo(url, pedido.method, cenario) ?? erro('nao_encontrado');
            const atraso = atrasoDaResposta(url, cenario);
            if (
              url.pathname === caminhoResumo &&
              extra === 'resumo-falha' &&
              fixture.status === 503
            )
              cenario.extra = 'normal';
            if (atraso) {
              const espera = setTimeout(() => responderApi(resposta, fixture), atraso);
              resposta.on('close', () => clearTimeout(espera));
              return;
            }
            return responderApi(resposta, fixture);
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
console.log(`Sessão fictícia (${perfil}, ${extra}): ${origem}${entrada}`);
const secao = perfil === 'familia' ? 'dados' : 'visao';
console.log(`Caso sem vínculo na mesma aba: ${origem}/#paciente/${casoNegado}/${secao}`);
console.log('Esta demonstração usa dados fictícios e permite abrir os editores, sem salvar.');
if (perfil === 'profissional')
  console.log('Digite revogar-vinculo para retirar o primeiro caso da página 2 da amostra.');
console.log('Digite expirar-sessao para simular 401. Ctrl+C encerra a demonstração.');

createInterface({ input: process.stdin, terminal: false }).on('line', (linha) => {
  const comando = linha.trim();
  if (comando === 'revogar-vinculo' && perfil === 'profissional') {
    cenario.vinculoRevogado = true;
    console.log('Vínculo fictício retirado. Volte à aba da ficha para revalidar.');
  }
  if (comando === 'expirar-sessao') {
    cenario.sessaoRevogada = true;
    console.log('Sessão fictícia expirada. Volte à aba da aplicação para revalidar.');
  }
});
