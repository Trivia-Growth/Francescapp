/** Conta quantas vezes o paciente da execução aparece na carteira da pessoa N, lida nas DUAS
 * plataformas (Netlify em processo, Edge por HTTP assinado como o rewrite). Imprime
 * `<netlify> <edge>`. É a prova de conteúdo de 6.3: com o acesso, 1 1; logo após a revogação, 0 0.
 * Uso: node --experimental-strip-types scripts/paridade-edge/lote4-carteira.ts <n> */

import { origem, pacienteDaExecucao } from './lote4-comum.ts';
import { cookiesDaSessao, jws, jwtDaPessoa } from './sessao-ficticia.ts';
import { sessao } from './tipos.ts';

const n = Number(process.argv[2]);
const url = process.env.FFCM_SUPABASE_URL ?? '';
const token = jwtDaPessoa(url, process.env.FFCM_PROVA_JWT_SECRET ?? '', n);
const cookies = await cookiesDaSessao(url, process.env.FFCM_SUPABASE_ANON_KEY ?? '', token);
const cabecalhos = {
  cookie: [...cookies].map(([nome, valor]) => `${nome}=${valor}`).join('; '),
  'x-sessao': sessao(n),
};
const paciente = (await pacienteDaExecucao()) ?? '';
const contar = async (resposta: Response) => {
  if (resposta.status !== 200) return `status${resposta.status}`;
  const corpo = (await resposta.json()) as { dados: { itens: { id: string }[] } };
  return corpo.dados.itens.filter((item) => item.id === paciente).length;
};
const { default: antiga } = (await import('../../netlify/functions/pacientes.ts')) as {
  default: (request: Request) => Promise<Response>;
};
const velha = await contar(
  await antiga(new Request(`${origem}/api/pacientes`, { headers: cabecalhos })),
);
const assinatura = jws(
  { iss: 'netlify', exp: Math.floor(Date.now() / 1000) + 60, deploy_context: 'production' },
  process.env.FFCM_PROXY_ASSINATURA ?? '',
);
const nova = await contar(
  await fetch(`${process.env.FFCM_PROVA_EDGE_BASE}/pacientes/api/pacientes`, {
    headers: { ...cabecalhos, 'x-nf-sign': assinatura },
  }),
);
console.log(`${velha} ${nova}`);
process.exit(0);
