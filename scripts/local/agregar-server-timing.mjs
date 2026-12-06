#!/usr/bin/env node
// Uso: node scripts/local/agregar-server-timing.mjs [arquivo...]   (sem arquivo: lê a entrada padrão)
//
// Agrega as linhas de registro do cronômetro por etapa (FFCM_SERVER_TIMING=registro na Edge,
// supabase/functions/_shared/cronometro-pedido.ts). Ignora qualquer outra linha do log, então
// serve direto sobre a saída da Edge local (`scripts/local/pilha.sh servir api ...`).
// Por padrão de rota e método: pedidos, p50/p95 do total, e por etapa a média de chamadas e de
// milissegundos por pedido. Só lê nomes de etapa, padrões e números: não há dado pessoal na entrada.
import { readFileSync } from 'node:fs';

const fontes = process.argv.slice(2);
const texto = fontes.length
  ? fontes.map((arquivo) => readFileSync(arquivo, 'utf8')).join('\n')
  : readFileSync(0, 'utf8');

const grupos = new Map();
for (const linha of texto.split('\n')) {
  const inicio = linha.indexOf('{"server_timing"');
  if (inicio < 0) continue;
  let registro;
  try {
    registro = JSON.parse(linha.slice(inicio)).server_timing;
  } catch {
    continue;
  }
  const chave = `${registro.metodo} ${registro.padrao}`;
  const grupo = grupos.get(chave) ?? { totais: [], etapas: new Map(), status: new Map() };
  grupo.totais.push(registro.total);
  grupo.status.set(registro.status, (grupo.status.get(registro.status) ?? 0) + 1);
  for (const [etapa, [n, ms]] of Object.entries(registro.etapas ?? {})) {
    const atual = grupo.etapas.get(etapa) ?? { n: 0, ms: 0 };
    atual.n += n;
    atual.ms += ms;
    grupo.etapas.set(etapa, atual);
  }
  grupos.set(chave, grupo);
}

const quantil = (valores, q) => {
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.min(ordenados.length - 1, Math.ceil(q * ordenados.length) - 1)];
};
const ordem = ['borda', 'auth', 'sessao', 'cofre', 'config', 'rpc'];

if (grupos.size === 0) {
  console.error('agregar-server-timing: nenhuma linha {"server_timing": ...} na entrada.');
  process.exit(1);
}
console.log(
  '| Rota | Pedidos | Status | Total p50 | Total p95 | Etapas (chamadas · ms por pedido) |',
);
console.log('|---|---|---|---|---|---|');
for (const [chave, grupo] of [...grupos].sort(([a], [b]) => a.localeCompare(b))) {
  const n = grupo.totais.length;
  const etapas = ordem
    .filter((etapa) => grupo.etapas.has(etapa))
    .map((etapa) => {
      const { n: chamadas, ms } = grupo.etapas.get(etapa);
      return `${etapa} ${(chamadas / n).toFixed(1)} · ${(ms / n).toFixed(1)}`;
    })
    .join('; ');
  const status = [...grupo.status].map(([codigo, total]) => `${codigo}×${total}`).join(' ');
  console.log(
    `| ${chave} | ${n} | ${status} | ${quantil(grupo.totais, 0.5).toFixed(1)} | ${quantil(grupo.totais, 0.95).toFixed(1)} | ${etapas} |`,
  );
}
