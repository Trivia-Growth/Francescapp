import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { createServer, request as pedirHttp } from 'node:http';
import { request as pedirHttps } from 'node:https';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  funcaoPublicada,
  tabelaEncaminhamentoApi,
} from '../../netlify/functions/_shared/encaminhamento-api.ts';

const caminhosAgenda = [
  '/api/agenda/google/importacao',
  '/api/agenda/google/conectar',
  '/api/agenda/google/callback',
];

export function conferirTabelaChromium() {
  for (const [caminho, esperado] of [
    ['/api/sessao', 'api'],
    ...caminhosAgenda.map((p) => [p, 'agenda-google']),
  ]) {
    const rota = tabelaEncaminhamentoApi.find(({ padrao }) => padrao === caminho);
    assert.ok(
      rota && funcaoPublicada(rota) === esperado,
      `Destino da fixture diverge da tabela: ${caminho}`,
    );
  }
}

export async function servirDestinosChromium(
  apiDaPilha: string,
  ajustesD8: Readonly<Record<string, string>>,
) {
  conferirTabelaChromium();
  const api = new URL(apiDaPilha);
  const porta = Number(api.port);
  assert.equal(api.origin, `http://127.0.0.1:${porta}`);
  assert.ok([55421, 55441, 55461, 55481].includes(porta));
  const pilha = process.env.FFCM_PILHA_DIR;
  assert.ok(pilha);
  const env = {
    ...process.env,
    ...ajustesD8,
    FFCM_AUTH_ATIVADO: 'true',
    FFCM_PROVA_EDGE_FUNCAO: '',
  };
  const destinos = { api: porta + 5, 'agenda-google': porta + 8 };
  const fechar: (() => void | Promise<void>)[] = [];
  const encerrar = async () => {
    for (const limpar of fechar.reverse()) await limpar();
  };
  try {
    for (const [funcao, portaDeno] of Object.entries(destinos)) {
      // A mesma inicialização das provas Plano/Clínico troca só o bind do entrypoint real.
      const processo = spawn(
        process.env.DENO ?? join(homedir(), '.deno/bin/deno'),
        [
          'run',
          '--frozen',
          '--allow-net=127.0.0.1',
          '--allow-env',
          '--allow-read',
          '--config',
          'supabase/functions/deno.json',
          'scripts/paridade-edge/plano-servir.ts',
          funcao,
          String(portaDeno),
        ],
        { env, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      const log = join(pilha, `deno-${funcao}-${portaDeno}.log`);
      const saiu = new Promise<number | null>((resolve) => {
        processo.once('close', resolve);
        processo.once('error', () => resolve(null));
      });
      fechar.push(async () => {
        processo.kill();
        await saiu;
      });
      const esperado = `Listening on http://127.0.0.1:${portaDeno}/`;
      let prazo: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          new Promise<void>((resolve) => {
            let trecho = '';
            const ouvir = (texto: string) => {
              trecho = (trecho + texto).slice(-4096);
              if (trecho.includes(esperado)) resolve();
            };
            processo.stdout.setEncoding('utf8').on('data', ouvir);
            processo.stderr.setEncoding('utf8').on('data', ouvir);
          }),
          saiu.then((codigo) => {
            throw new Error(`${funcao} encerrou antes de escutar (código ${codigo}).`);
          }),
          new Promise<never>((_, reject) => {
            prazo = setTimeout(() => reject(new Error(`${funcao} não ficou pronta.`)), 20_000);
          }),
        ]);
        appendFileSync(log, `${funcao} ${esperado}\n`);
      } catch (erro) {
        appendFileSync(log, `${erro instanceof Error ? erro.message : 'Falha iniciando Edge.'}\n`);
        throw erro;
      } finally {
        clearTimeout(prazo);
      }
    }

    const portaProxy = porta + 9;
    const proxy = createServer((pedido, resposta) => {
      const caminho = pedido.url ?? '';
      const portaDeno = caminho.startsWith('/api/api/')
        ? destinos.api
        : caminho.startsWith('/agenda-google/api/')
          ? destinos['agenda-google']
          : undefined;
      if (portaDeno === undefined) {
        resposta.writeHead(404).end();
        return;
      }
      // Mantém caminho e assinatura que o proxy do repo atribuiu ao domínio.
      const destino = pedirHttp(
        {
          hostname: '127.0.0.1',
          port: portaDeno,
          path: caminho,
          method: pedido.method,
          headers: pedido.headers,
        },
        (recebida) => {
          resposta.writeHead(recebida.statusCode ?? 502, recebida.headers);
          recebida.pipe(resposta);
        },
      );
      destino.once('error', () => resposta.writeHead(502).end());
      pedido.pipe(destino);
    });
    fechar.push(() => {
      proxy.closeAllConnections();
      proxy.close();
    });
    proxy.listen(portaProxy, '127.0.0.1');
    await once(proxy, 'listening');
    return { url: `http://127.0.0.1:${portaProxy}`, encerrar };
  } catch (erro) {
    await encerrar();
    throw erro;
  }
}

export async function conferirDestinosChromium(origem: string, identidade: Record<string, string>) {
  const preflight = async (caminho: string, corpo?: object) => {
    const url = new URL(caminho, origem);
    assert.match(url.origin, /^https:\/\/localhost:554\d{2}$/);
    return new Promise<number>((resolve, reject) => {
      const pedido = pedirHttps(
        url,
        {
          rejectUnauthorized: false,
          method: corpo ? 'POST' : 'GET',
          headers: corpo
            ? { ...identidade, origin: origem, 'content-type': 'application/json' }
            : identidade,
        },
        (resposta) => {
          resposta.resume();
          resposta.once('end', () => resolve(resposta.statusCode ?? 0));
        },
      );
      pedido.setTimeout(5000, () => pedido.destroy(new Error('Preflight HTTPS local expirou.')));
      pedido.once('error', reject).end(corpo && JSON.stringify(corpo));
    });
  };
  const sessao = await preflight('/api/sessao');
  const lista = await preflight(caminhosAgenda[0] ?? '', {
    acao: 'listar',
    inicio: '2026-12-11T00:00:00Z',
    fim: '2026-12-12T00:00:00Z',
  });
  console.log('AGENDA_IMPORTACAO_CHROMIUM_PREFLIGHT', JSON.stringify({ sessao, lista }));
  assert.equal(sessao, 200, 'Preflight da agregadora inválido.');
  assert.equal(lista, 200, 'Preflight do domínio da Agenda inválido.');
}
