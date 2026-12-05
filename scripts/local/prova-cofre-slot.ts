/** Prova do cofre num slot da pilha local: GET /api/agenda (Agenda da operação, servida pela
 * agregadora `api` na Edge, que lê o banco pelo pooler do cofre) como a pessoa 1 da fixture
 * `sessao`, pelo servidor local de uma origem. Sai com 0 só com 200; imprime status e código de
 * erro, nunca o corpo nem credenciais. Roda por scripts/local/prova-cofre-slot.sh. */
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { sessao } from '../paridade-edge/tipos.ts';

const exigir = (nome: string) => {
  const valor = process.env[nome];
  if (!valor) throw new Error(`${nome} é obrigatória.`);
  return valor;
};
const supabaseUrl = exigir('FFCM_SUPABASE_URL');
const porta = Number(exigir('FFCM_SERVIDOR_LOCAL_PORTA'));
const origem = process.env.FFCM_APP_ORIGIN ?? `http://localhost:${porta}`;
const { cabecalhoCookie } = await criarSessaoFicticia(
  {
    supabaseUrl,
    anon: exigir('FFCM_SUPABASE_ANON_KEY'),
    segredoJwt: exigir('FFCM_PROVA_JWT_SECRET'),
  },
  1,
);
const inicio = new Date();
const fim = new Date(inicio.getTime() + 24 * 60 * 60 * 1000);
const consulta = new URLSearchParams({ inicio: inicio.toISOString(), fim: fim.toISOString() });
const resposta = await fetch(`http://localhost:${porta}/api/agenda?${consulta}`, {
  headers: { cookie: cabecalhoCookie, origin: origem, 'x-sessao': sessao(1) },
});
const corpo = (await resposta.json().catch(() => ({}))) as { erro?: { codigo?: string } };
console.log(
  `prova-cofre-slot: slot ${process.env.FFCM_PILHA_SLOT ?? 1}, GET /api/agenda → ${resposta.status}${corpo.erro?.codigo ? ` (${corpo.erro.codigo})` : ''}`,
);
process.exit(resposta.status === 200 ? 0 : 1);
