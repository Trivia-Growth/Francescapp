import { randomUUID } from 'node:crypto';
/** Apoio dos casos do lote 4 (paciente, vínculos e concessões), só na pilha local.
 *
 * Os comandos do lote 4 são idempotentes por `x-chave-idempotencia` e passam por reserva
 * (barreira). A prova de 6.2 é cruzada: o harness manda cada comando primeiro à função Netlify e
 * depois, idêntico, à Edge Function — é a "resposta perdida" na plataforma antiga seguida da
 * repetição na nova. Os identificadores de uma execução derivam de `LOTE4_SEMENTE` (8 dígitos
 * hex), para que as fases rodadas em processos diferentes falem da mesma reserva e do mesmo
 * paciente. Tudo fictício. */

import pg from 'pg';
import { cookiesDaSessao, jwtDaPessoa } from './sessao-ficticia.ts';
import { sessao } from './tipos.ts';

const semente = process.env.LOTE4_SEMENTE ?? '';
if (!/^[0-9a-f]{8}$/.test(semente)) {
  console.error('LOTE4_SEMENTE (8 dígitos hex) é obrigatória.');
  process.exit(2);
}

/** Identificador da execução: `<semente>-0000-4000-8000-<n>`. */
export const id = (n: number) => `${semente}-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const chave = (nome: string) => `lote4_${semente}_${nome}`;
export const origem = 'http://localhost:5173';

/** Cabeçalhos de comando: sessão, origem e JSON; chave de idempotência quando houver. */
export const comando = (n: number, nomeChave?: string): Record<string, string> => ({
  'x-sessao': sessao(n),
  origin: origem,
  'content-type': 'application/json',
  ...(nomeChave ? { 'x-chave-idempotencia': chave(nomeChave) } : {}),
});

const banco = new pg.Pool({
  connectionString:
    process.env.LOTE4_PG_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55422/postgres',
  max: 1,
});

/** Primeira coluna da primeira linha, ou `null`. Só leitura de preparação e conferência. */
export async function valor(sql: string, parametros: unknown[] = []): Promise<string | null> {
  const resultado = await banco.query(sql, parametros);
  const linha = resultado.rows[0] as Record<string, unknown> | undefined;
  const primeiro = linha ? Object.values(linha)[0] : null;
  return primeiro === null || primeiro === undefined ? null : String(primeiro);
}

export const encerrarBanco = () => banco.end();

/** Paciente criado pela fase `cadastro` desta execução (reserva `id(1)`). */
export const pacienteDaExecucao = () =>
  valor('select paciente_id from operacao.reserva_cadastro where id = $1', [id(1)]);

/** Chama uma rota Netlify de OUTRO lote como preparação (nunca como prova de paridade). */
export async function preparar(
  modulo: string,
  caminho: string,
  pessoaN: number,
  corpo?: unknown,
): Promise<{ status: number; corpo: unknown }> {
  const supabaseUrl = process.env.FFCM_SUPABASE_URL ?? '';
  const token = jwtDaPessoa(supabaseUrl, process.env.FFCM_PROVA_JWT_SECRET ?? '', pessoaN);
  const cookies = await cookiesDaSessao(
    supabaseUrl,
    process.env.FFCM_SUPABASE_ANON_KEY ?? '',
    token,
  );
  const cabecalhos = {
    ...comando(pessoaN),
    cookie: [...cookies].map(([nome, v]) => `${nome}=${v}`).join('; '),
  };
  const { default: rota } = (await import(new URL(`../../${modulo}`, import.meta.url).href)) as {
    default: (request: Request) => Promise<Response>;
  };
  const resposta = await rota(
    new Request(`${origem}${caminho}`, {
      method: corpo === undefined ? 'GET' : 'POST',
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }),
  );
  return { status: resposta.status, corpo: await resposta.json() };
}

type ConsultaBarreira = {
  epoca: number;
  reserva: { id: string; estado: string } | null;
  resultado_pendente: { recibo_id: string } | null;
};

const barreiras = {
  acesso: { modulo: 'netlify/functions/barreira-acesso.ts', base: '/api/acessos/barreira' },
  contato: { modulo: 'netlify/functions/barreira-contato.ts', base: '/api/contatos/barreira' },
} as const;

/** Reserva numa barreira do lote 2 (`barreira-acesso`, `barreira-contato`) como o cliente faz:
 * consulta, reconhece resultado pendente da execução anterior e reserva. Devolve a época usada,
 * que é a `geracao_reserva` do comando seguinte. Falha alto: preparação errada invalidaria a
 * prova. */
export async function reservarNaBarreira(
  barreira: keyof typeof barreiras,
  pessoaN: number,
  reserva: Record<string, unknown>,
): Promise<number> {
  const { modulo, base } = barreiras[barreira];
  const consultar = async () => {
    const r = await preparar(modulo, base, pessoaN);
    if (r.status !== 200) throw new Error(`consulta da barreira ${barreira}: ${r.status}`);
    return (r.corpo as { dados: ConsultaBarreira }).dados;
  };
  let consulta = await consultar();
  if (consulta.resultado_pendente) {
    const r = await preparar(modulo, `${base}/reconhecer`, pessoaN, {
      comando_id: consulta.resultado_pendente.recibo_id,
    });
    if (r.status !== 200) throw new Error(`reconhecer na barreira ${barreira}: ${r.status}`);
    consulta = await consultar();
  }
  // Reserva confirmada/cancelada de um comando anterior: encerrar e reconhecer, como o cliente.
  if (consulta.reserva) {
    const r = await preparar(modulo, `${base}/encerrar`, pessoaN, {
      epoca: consulta.epoca,
      reserva_id: consulta.reserva.id,
      comando_id: randomUUID(),
    });
    if (r.status !== 200) throw new Error(`encerrar na barreira ${barreira}: ${r.status}`);
    consulta = await consultar();
    if (consulta.resultado_pendente) {
      const reconhecer = await preparar(modulo, `${base}/reconhecer`, pessoaN, {
        comando_id: consulta.resultado_pendente.recibo_id,
      });
      if (reconhecer.status !== 200) throw new Error(`reconhecer na barreira ${barreira}`);
      consulta = await consultar();
    }
    if (consulta.reserva) throw new Error(`barreira ${barreira} não encerrou a reserva anterior`);
  }
  const r = await preparar(modulo, `${base}/reservar`, pessoaN, {
    ...reserva,
    epoca: consulta.epoca,
  });
  if (r.status !== 200 || (r.corpo as { dados: { estado: string } }).dados.estado !== 'aberta')
    throw new Error(`reservar na barreira ${barreira}: ${r.status} ${JSON.stringify(r.corpo)}`);
  return consulta.epoca;
}

/** Fase pedida ao harness (`node ... <lote> <fase>`): preparação só roda na fase que a usa. */
export const fase = process.argv[3] ?? 'vigente';
