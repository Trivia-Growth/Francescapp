/** Gera o bloco de rewrites de `/api/*` no `netlify.toml` a partir de
 * `tabelaEncaminhamentoApi` (tarefa 2.1). Sem argumento, só confere e sai com 1 se o arquivo
 * estiver divergente; com `--escrever`, reescreve o bloco entre os marcadores.
 *
 * Uso: `pnpm run encaminhamento:gerar [-- --escrever]`. */

import { readFileSync, writeFileSync } from 'node:fs';
import {
  aplicarBlocoNetlifyToml,
  gerarBlocoNetlifyToml,
} from '../netlify/functions/_shared/encaminhamento-api.ts';

const arquivo = new URL('../netlify.toml', import.meta.url);
const atual = readFileSync(arquivo, 'utf8');
const esperado = aplicarBlocoNetlifyToml(atual, gerarBlocoNetlifyToml());

if (process.argv.includes('--escrever')) {
  if (esperado !== atual) writeFileSync(arquivo, esperado);
  console.log(esperado === atual ? 'netlify.toml já estava em dia.' : 'netlify.toml atualizado.');
} else if (esperado !== atual) {
  console.error(
    'netlify.toml divergente da tabela: rode `pnpm run encaminhamento:gerar -- --escrever`.',
  );
  process.exit(1);
} else {
  console.log('netlify.toml em dia com a tabela de encaminhamento.');
}
