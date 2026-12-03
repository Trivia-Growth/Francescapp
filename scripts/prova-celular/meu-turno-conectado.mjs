import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const laboratorio = new URL(
  '../../docs/auditoria-visual-2026-12/evidencias-fatia-1/autorizacao-integrada/prova-conectada.mjs',
  import.meta.url,
).href;
const roteiro = new URL('../e2e-conectado/meu-turno.mjs', import.meta.url).href;
const rotas = new URL('./meu-turno-rotas-laboratorio.mjs', import.meta.url).href;
const adaptacoes = [
  ["  [3, 'profissional'],", "  [3, 'profissional'],\n  [4, 'profissional'],"],
  [
    'semente.push(\n  "update identidade.configuracao_sistema',
    `const { semearTurno, provarTurno } = await import(${JSON.stringify(roteiro)});
await semearTurno({ semente, usuario, caso, literal, envelope, operacao, email, cifra });
semente.push(\n  "update identidade.configuracao_sistema`,
  ],
  [
    "    if (modo === 'http') await provarHttp();\n    else await provarChromium();",
    `    if (process.env.FFCM_PROVA_TURNO_MANUAL === '1') {
      const { demonstrarTurno } = await import(${JSON.stringify(roteiro)});
      await demonstrarTurno({ origem, sql, email, senha, caso });
    } else {
      await provarTurno({ chromium, expect, origem, fase, emitir, sql, literal, caso, usuario, loginHttp, abrir, revogar });
    }`,
  ],
  [
    'viewport: { width: 1440, height: 900 },',
    "viewport: { width: 1440, height: 900 },\n    timezoneId: 'America/Sao_Paulo',",
  ],
  [
    "['--experimental-transform-types', 'scripts/local/servidor-local.ts']",
    `['--experimental-transform-types', '--import', ${JSON.stringify(rotas)}, 'scripts/local/servidor-local.ts']`,
  ],
];

const gancho = registerHooks({
  load(url, contexto, carregar) {
    const resultado = carregar(url, contexto);
    if (url !== laboratorio) return resultado;
    let fonte = Buffer.from(resultado.source).toString('utf8');
    for (const [original, alteracao] of adaptacoes) {
      assert.equal(fonte.split(original).length, 2, 'O roteiro compartilhado mudou.');
      fonte = fonte.replace(original, alteracao);
    }
    return { ...resultado, source: fonte };
  },
});
try {
  await import(laboratorio);
} finally {
  gancho.deregister();
}
