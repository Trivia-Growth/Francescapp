// Medição da D8 (design.md de migrar-interface-para-react). Rodar na raiz depois de `pnpm run build:web`.
// Uso (na raiz de um worktree com build pronto): node --experimental-strip-types medir.mjs
// D8: gzip -9 do JS que o index.html carrega (inclusive modulepreload), em KiB.
// Carga a frio: vite preview, cache desligado, CPU 4x, rede 1,6 Mbps / 150 ms, mediana de 5.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
const raiz = process.cwd();
const { responder } = await import(join(raiz, 'web/fixtures/despachante.ts'));
const { pacientes, sessaoAdministrador } = await import(join(raiz, 'web/fixtures/sessao.ts'));
const html = readFileSync('web/dist/index.html', 'utf8');
const iniciais = [
  ...new Set([...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1])),
];
const kib =
  iniciais.reduce(
    (t, p) => t + gzipSync(readFileSync(join('web/dist', p)), { level: 9 }).length,
    0,
  ) / 1024;
console.log(
  `D8 inicial: ${kib.toFixed(1)} KiB em ${iniciais.length} arquivos; saldo ${(kib - 179.1).toFixed(1)} KiB`,
);
for (const p of iniciais)
  console.log(
    '  ',
    p,
    (gzipSync(readFileSync(join('web/dist', p)), { level: 9 }).length / 1024).toFixed(1),
  );
const servidor = await preview({ root: 'web', preview: { host: '127.0.0.1', port: 0 } });
const origem = `http://127.0.0.1:${servidor.httpServer.address().port}`;
const navegador = await chromium.launch();
async function medir(comSessao) {
  const contexto = await navegador.newContext({ serviceWorkers: 'block' });
  const pagina = await contexto.newPage();
  const cdp = await contexto.newCDPSession(pagina);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 200000,
    uploadThroughput: 93750,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  if (comSessao)
    await pagina.addInitScript((s) => {
      if (location.protocol === 'about:') return;
      sessionStorage.setItem('modo-acesso', 'tecnica');
      sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
      sessionStorage.setItem('sessao-tecnica', s);
    }, sessaoAdministrador.session_id);
  await pagina.route('**/api/**', (rota) => {
    const j = responder(rota.request().url());
    return j
      ? rota.fulfill({ json: j })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  const t0 = Date.now();
  await pagina.goto(`${origem}/${comSessao ? '#carteira' : ''}`, { waitUntil: 'commit' });
  if (comSessao)
    await pagina
      .getByText(pacientes.itens[0].nome, { exact: true })
      .first()
      .waitFor({ timeout: 120000 });
  else
    await pagina
      .getByRole('button', { name: 'Entrar com Google da organização' })
      .waitFor({ timeout: 120000 });
  const ms = Date.now() - t0;
  await contexto.close();
  return ms;
}
for (const comSessao of [false, true]) {
  const tempos = [];
  for (let i = 0; i < 5; i++) tempos.push(await medir(comSessao));
  tempos.sort((a, b) => a - b);
  console.log(
    `${comSessao ? 'Carteira (com sessão)' : 'Acesso (sem sessão)'}: mediana ${tempos[2]} ms  [${tempos.join(', ')}]`,
  );
}
await navegador.close();
await servidor.close();
