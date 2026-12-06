import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { dominiosDaApi } from '../../../supabase/functions/api/dominios.ts';
import { casarCaminho } from '../../../supabase/functions/_shared/edge/caminho-edge.ts';
import { prefixoDaAssinatura } from '../../../supabase/functions/_shared/edge/assinatura-proxy.ts';
import {
  funcaoPublicada,
  type RotaEncaminhada,
  regrasNetlify,
  tabelaEncaminhamentoApi,
} from './encaminhamento-api.ts';

/** Simulador do roteamento de `/api/*` em produção, para cada padrão conhecido (tabela de
 * encaminhamento e `config.path` de toda função Netlify):
 *
 * 1. Na Netlify, o rewrite com `force` vence o `config.path` da função (medido no corte do lote 4,
 *    03/12/2026, #196), e entre regras vale a primeira que casa, na ordem da tabela.
 * 2. Sem regra que case, atende a função cujo `config.path` casa e cujo `excludedPath` não.
 * 3. A Edge Function que recebe o rewrite casa de novo, na ordem da tabela (a agregadora pelos
 *    domínios dela; a de domínio pelos próprios padrões). A chave que ela confere é a de
 *    função + prefixo do padrão casado, e precisa ser a da regra (`signed`); senão daria 404.
 *
 * Um caminho de exemplo de cada padrão precisa chegar a quem a tabela diz que o atende. */

const raiz = new URL('../../../', import.meta.url);

type Funcao = { nome: string; caminhos: string[]; excluidos: string[] };

function funcoesNetlify(): Funcao[] {
  const lista: Funcao[] = [];
  for (const arquivo of readdirSync(new URL('netlify/functions/', raiz))) {
    if (!arquivo.endsWith('.ts') || arquivo.endsWith('.test.ts')) continue;
    const fonte = readFileSync(new URL(`netlify/functions/${arquivo}`, raiz), 'utf8');
    const bloco = /export const config\s*=\s*\{[\s\S]*?\};/.exec(fonte)?.[0] ?? '';
    const lerLista = (chave: string) =>
      [
        ...(new RegExp(`\\b${chave}:\\s*(\\[[^\\]]*\\]|'[^']*')`).exec(bloco)?.[1] ?? '').matchAll(
          /'(\/api\/[^']*)'/g,
        ),
      ].map((m) => m[1] ?? '');
    lista.push({
      nome: arquivo.replace(/\.ts$/, ''),
      caminhos: lerLista('path'),
      excluidos: lerLista('excludedPath'),
    });
  }
  return lista;
}

/** Casamento da Netlify: `:x` é um segmento; `*` no fim alcança o resto. */
function casaNetlify(padrao: string, caminho: string): boolean {
  const p = padrao.split('/');
  const c = caminho.split('/');
  if (p.at(-1) === '*')
    return c.length >= p.length && p.slice(0, -1).every((s, i) => casa(s, c[i]));
  return p.length === c.length && p.every((s, i) => casa(s, c[i]));
}
const casa = (esperado: string, recebido: string | undefined) =>
  esperado === recebido || (esperado.startsWith(':') && recebido !== undefined && recebido !== '');

/** Um valor de parâmetro que não é literal de nenhum padrão. */
const exemplo = (padrao: string) =>
  padrao.replace(/:[a-z_]+/g, '00000000-0000-4000-8000-0000000000aa').replace(/\*$/, 'x');

type Destino = Readonly<{ via: string; funcao: string; padrao?: string }>;

function simular(
  caminho: string,
  funcoes: readonly Funcao[],
  tabela: readonly RotaEncaminhada[] = tabelaEncaminhamentoApi,
): Destino | string {
  const regra = regrasNetlify(tabela).find((candidata) => casaNetlify(candidata.de, caminho));
  if (regra) {
    const via = regra.funcao;
    const naEdge = tabela.filter((rota) =>
      via === 'api' ? Object.hasOwn(dominiosDaApi, rota.funcao) : rota.funcao === via,
    );
    const padrao = casarCaminho(
      naEdge.map((rota) => rota.padrao),
      caminho,
    )?.padrao;
    if (padrao === undefined) return `${via} não casou ${caminho} (regra ${regra.de})`;
    if (prefixoDaAssinatura(padrao) !== regra.prefixo)
      return `${via} casou ${padrao}, a regra assina ${regra.prefixo}`;
    const funcao = naEdge.find((rota) => rota.padrao === padrao)?.funcao ?? '';
    return { via, funcao, padrao };
  }
  const donos = funcoes.filter(
    (f) =>
      f.caminhos.some((p) => casaNetlify(p, caminho)) &&
      !f.excluidos.some((p) => casaNetlify(p, caminho)),
  );
  if (donos.length !== 1) return `donos na Netlify: [${donos.map((f) => f.nome).join(', ')}]`;
  return { via: 'netlify', funcao: donos[0]?.nome ?? '' };
}

it('cada padrão conhecido chega a quem a tabela diz que o atende (zero falhas)', () => {
  const funcoes = funcoesNetlify();
  const falhas: string[] = [];
  const vistos = new Set<string>();
  for (const rota of tabelaEncaminhamentoApi) {
    vistos.add(rota.padrao);
    const esperado: Destino =
      rota.destino === 'netlify'
        ? { via: 'netlify', funcao: rota.funcao }
        : { via: funcaoPublicada(rota), funcao: rota.funcao, padrao: rota.padrao };
    const obtido = simular(exemplo(rota.padrao), funcoes);
    if (JSON.stringify(obtido) !== JSON.stringify(esperado))
      falhas.push(
        `${rota.padrao}: esperado ${JSON.stringify(esperado)}, obtido ${JSON.stringify(obtido)}`,
      );
  }
  // Padrões que só a Netlify declara (wildcards e rotas fora da tabela) continuam com a função.
  for (const funcao of funcoes)
    for (const padrao of funcao.caminhos) {
      if (vistos.has(padrao)) continue;
      const obtido = simular(exemplo(padrao), funcoes);
      if (JSON.stringify(obtido) !== JSON.stringify({ via: 'netlify', funcao: funcao.nome }))
        falhas.push(`${padrao} (${funcao.nome}.ts): obtido ${JSON.stringify(obtido)}`);
    }
  expect(falhas).toEqual([]);
});

it('o simulador pega a captura do corte do lote 4 (rota por ID sem resumo e casos)', () => {
  // O estado que foi a produção e precisou ser revertido: só a rota por ID fora da Netlify.
  const tabela = tabelaEncaminhamentoApi.map((rota) =>
    rota.padrao === '/api/pacientes/:paciente_id'
      ? { ...rota, destino: 'edge' as const }
      : ['/api/pacientes/resumo', '/api/pacientes/casos'].includes(rota.padrao)
        ? { ...rota, destino: 'netlify' as const }
        : rota,
  );
  expect(simular('/api/pacientes/resumo', funcoesNetlify(), tabela)).toEqual({
    via: 'edicao-paciente',
    funcao: 'edicao-paciente',
    padrao: '/api/pacientes/:paciente_id',
  });
});

it('caminho fora da tabela sob um curinga chega à Edge e ela recusa (404), sem cair na Netlify', () => {
  const curingas = regrasNetlify().filter((regra) => regra.de.endsWith('/*'));
  expect(curingas.length).toBeGreaterThan(0);
  for (const regra of curingas) {
    const obtido = simular(`${regra.prefixo}/rota-inexistente/x`, funcoesNetlify());
    expect(obtido, regra.de).toBe(
      `${regra.funcao} não casou ${regra.prefixo}/rota-inexistente/x (regra ${regra.de})`,
    );
  }
});
