/** Driver de `scripts/medir-partida-frio-api-edge.sh` (design E11). Fala com o Edge Runtime do
 * Supabase LOCAL, assinando cada pedido como o rewrite da Netlify assina (chave da regra =
 * função + padrão, derivada de um segredo fictício gerado pelo roteiro).
 *
 * Uso: node --experimental-transform-types scripts/medir-partida-frio-api-edge.ts <cenario> <modo>
 *   cenario  sessao | visao | concorrencia
 *   modo     dominio (cada caminho na sua função de domínio, como hoje) | api (agregadora);
 *            na concorrência, fria | quente
 *
 * Imprime uma linha JSON por execução. Os pedidos não levam sessão: a medida é de partida e
 * import de módulo até a resposta da composição, não de banco. */

import { tabelaEncaminhamentoApi } from '../netlify/functions/_shared/encaminhamento-api.ts';
import { derivarSegredoDoPadrao } from '../supabase/functions/_shared/edge/assinatura-proxy.ts';
import { casarCaminho } from '../supabase/functions/_shared/edge/caminho-edge.ts';
import { jws } from './paridade-edge/sessao-ficticia.ts';

const base = process.env.FFCM_MEDIR_BASE ?? 'http://127.0.0.1:55481';
const mestra = process.env.FFCM_PROXY_ASSINATURA_MESTRA ?? '';
const origem = process.env.FFCM_APP_ORIGIN ?? 'http://localhost:5173';
const [cenario, modo] = process.argv.slice(2);
if (mestra.length < 32) throw new Error('FFCM_PROXY_ASSINATURA_MESTRA ausente.');
const modos = cenario === 'concorrencia' ? ['fria', 'quente'] : ['dominio', 'api'];
if (!modos.includes(modo ?? '')) throw new Error(`modo: ${modos.join(' | ')}`);

const caso = '00000011-0000-4000-8000-000000000001';
/** A cascata da Ficha/Visão medida no front (relatório de 03/12/2026, §1.3), por nível. */
const visao = [
  ['/api/sessao'],
  [
    '/api/financeiro/audiencia',
    '/api/cadastro/barreira',
    '/api/pacientes/edicao/disponibilidade',
    '/api/pacientes/substituicao-case-manager/disponibilidade',
    '/api/pacientes?limite=25',
    '/api/avisos',
  ],
  [
    `/api/casos/${caso}/etapa`,
    `/api/casos/${caso}/andamento`,
    `/api/pacientes/${caso}/pendencias`,
    `/api/pacientes/${caso}/linha-tempo?limite=5`,
    `/api/pacientes/${caso}/plano?limite=20`,
    `/api/pacientes/${caso}/rede-cuidado`,
    `/api/pacientes/${caso}/documentos`,
    `/api/pacientes/${caso}/anamnese`,
    `/api/pacientes/${caso}`,
    '/api/admin/concessoes-equipe?limite=25',
  ],
];

type Medida = { caminho: string; funcao: string; status: number; codigo?: string; ms: number };

async function pedir(
  caminhoComConsulta: string,
): Promise<Medida | { caminho: string; fora: true }> {
  const caminho = caminhoComConsulta.split('?')[0] ?? '';
  const regra = casarCaminho(
    tabelaEncaminhamentoApi.map((rota) => rota.padrao),
    caminho,
  );
  const rota = tabelaEncaminhamentoApi.find((linha) => linha.padrao === regra?.padrao);
  // Caminho sem linha na tabela desta base (ex.: lote 5 ainda fora da main): fica de fora.
  if (!regra || !rota) return { caminho, fora: true };
  const funcao = modo === 'api' ? 'api' : rota.funcao;
  const chave = await derivarSegredoDoPadrao(mestra, funcao, regra.padrao);
  const assinatura = jws(
    {
      iss: 'netlify',
      exp: Math.floor(Date.now() / 1000) + 60,
      deploy_context: 'production',
      site_url: origem,
    },
    chave,
  );
  const inicio = performance.now();
  const resposta = await fetch(`${base}/functions/v1/${funcao}${caminhoComConsulta}`, {
    headers: { 'x-nf-sign': assinatura },
  });
  const texto = await resposta.text();
  const ms = Number((performance.now() - inicio).toFixed(1));
  let codigo: string | undefined;
  try {
    codigo = (JSON.parse(texto) as { erro?: { codigo?: string } }).erro?.codigo;
  } catch {
    codigo = texto.slice(0, 40);
  }
  return {
    caminho,
    funcao: rota.funcao,
    status: resposta.status,
    ...(codigo ? { codigo } : {}),
    ms,
  };
}

if (cenario === 'sessao') {
  console.log(JSON.stringify({ cenario, modo, ...(await pedir('/api/sessao')) }));
} else if (cenario === 'visao') {
  const inicio = performance.now();
  const niveis = [];
  for (const nivel of visao) {
    const comeco = performance.now();
    const medidas = await Promise.all(nivel.map(pedir));
    niveis.push({
      ms: Number((performance.now() - comeco).toFixed(1)),
      pedidos: medidas,
    });
  }
  const medidas = niveis.flatMap((nivel) => nivel.pedidos);
  console.log(
    JSON.stringify({
      cenario,
      modo,
      total_ms: Number((performance.now() - inicio).toFixed(1)),
      niveis_ms: niveis.map((nivel) => nivel.ms),
      funcoes_acordadas: new Set(
        medidas.flatMap((m) => ('fora' in m ? [] : [modo === 'api' ? 'api' : m.funcao])),
      ).size,
      fora_da_base: medidas.flatMap((m) => ('fora' in m ? [m.caminho] : [])),
      respostas: medidas.flatMap((m) =>
        'fora' in m ? [] : [`${m.status}${m.codigo ? `:${m.codigo}` : ''} ${m.ms} ${m.caminho}`],
      ),
    }),
  );
} else if (cenario === 'concorrencia') {
  // Função de medição sem import nenhum (`edge-partida-frio.ts`): 10 pedidos simultâneos que
  // seguram a resposta 300 ms, como uma ida ao banco. Mesmo `isolate` com `em_voo` > 1 = um
  // worker atendeu pedidos em paralelo; isolates distintos = o runtime subiu workers novos.
  // `modo` aqui é `fria` (nenhum worker vivo) ou `quente` (um pedido antes, worker vivo).
  const sonda = `${base}/functions/v1/medir-partida-frio?espera_ms=300`;
  const aquecimento =
    modo === 'quente' ? ((await (await fetch(sonda)).json()) as { isolate: string }) : undefined;
  const respostas = await Promise.all(
    Array.from({ length: 10 }, async () => {
      const inicio = performance.now();
      const corpo = (await (await fetch(sonda)).json()) as {
        isolate: string;
        em_voo_na_chegada: number;
      };
      return { ...corpo, ms: Number((performance.now() - inicio).toFixed(1)) };
    }),
  );
  console.log(
    JSON.stringify({
      cenario,
      modo,
      isolates: new Set(respostas.map((r) => r.isolate)).size,
      no_isolate_aquecido: aquecimento
        ? respostas.filter((r) => r.isolate === aquecimento.isolate).length
        : undefined,
      max_em_voo: Math.max(...respostas.map((r) => r.em_voo_na_chegada)),
      ms: respostas.map((r) => r.ms).sort((a, b) => a - b),
    }),
  );
} else {
  throw new Error('cenario: sessao | visao | concorrencia');
}
