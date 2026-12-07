import { z } from 'zod';
import {
  rotaAvisoAparelhoSchema,
  tipoAvisoAparelhoSchema,
} from '../../../../packages/contracts/src/avisos-aparelho.ts';
import type { ClienteCofrePostgres, ConexaoCofrePostgres } from '../cofre-vault-postgres.ts';
import {
  type ChaveVapid,
  cabecalhoVapid,
  cifrarConteudo,
  endpointDePushAceito,
  enviarPush,
} from './web-push.ts';

const entregaSchema = z
  .object({
    inscricao_id: z.uuid(),
    endpoint: z.string().refine(endpointDePushAceito),
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    segredo: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    tipo: tipoAvisoAparelhoSchema,
    rota: rotaAvisoAparelhoSchema,
  })
  .strict();
export const entregasSchema = z.array(entregaSchema).max(5000);
export type Entrega = z.infer<typeof entregaSchema>;

export type FilaAvisos = Readonly<{
  reservar(limite: number): Promise<readonly Entrega[]>;
  vencidas(inscricoes: readonly string[]): Promise<void>;
}>;

export type Resumo = Readonly<{ entregues: number; vencidas: number; falhas: number }>;

/** Esvazia um lote da fila. O conteúdo é só `{t: tipo, r: rota}`: o texto da notificação vem do
 * próprio service worker, e a tela aberta pelo clique busca o detalhe autenticada. */
export async function despacharAvisos(
  fila: FilaAvisos,
  vapid: Readonly<{ chave: ChaveVapid; contato: string }>,
  buscar: typeof fetch = fetch,
  limite = 100,
): Promise<Resumo> {
  const entregas = await fila.reservar(limite);
  const vencidas: string[] = [];
  let entregues = 0;
  let falhas = 0;
  const codificador = new TextEncoder();
  // Até 10 envios simultâneos: cada um é um POST curto a um serviço de push diferente.
  for (let inicio = 0; inicio < entregas.length; inicio += 10) {
    const resultados = await Promise.all(
      entregas.slice(inicio, inicio + 10).map(async (entrega) => {
        try {
          const corpo = await cifrarConteudo(
            codificador.encode(JSON.stringify({ t: entrega.tipo, r: entrega.rota })),
            entrega,
          );
          const autorizacao = await cabecalhoVapid(entrega.endpoint, vapid.chave, vapid.contato);
          return {
            entrega,
            resultado: await enviarPush(entrega.endpoint, corpo, autorizacao, buscar),
          };
        } catch {
          return { entrega, resultado: 'falhou' as const };
        }
      }),
    );
    for (const { entrega, resultado } of resultados) {
      if (resultado === 'entregue') entregues++;
      else if (resultado === 'vencida') vencidas.push(entrega.inscricao_id);
      else falhas++;
    }
  }
  if (vencidas.length > 0) await fila.vencidas([...new Set(vencidas)]);
  return Object.freeze({ entregues, vencidas: vencidas.length, falhas });
}

/** Fila no banco pelo papel executor, uma transação curta por chamada. */
export function criarFilaPostgres(pool: ConexaoCofrePostgres): FilaAvisos {
  const executar = async <T>(sql: string, parametros: unknown[], ler: (linha: unknown) => T) => {
    let cliente: ClienteCofrePostgres | undefined;
    let destruir = true;
    try {
      cliente = await pool.connect();
      await cliente.query('BEGIN');
      await cliente.query("SET LOCAL statement_timeout = '10s'");
      await cliente.query('SET LOCAL ROLE ffcmapp_avisos_aparelho_executor');
      const resposta = await cliente.query(sql, parametros);
      if (resposta.rows.length !== 1) throw new Error();
      const valor = ler(resposta.rows[0].resultado);
      await cliente.query('COMMIT');
      destruir = false;
      return valor;
    } catch {
      throw new Error('Fila indisponível.');
    } finally {
      await cliente?.release(destruir);
    }
  };
  return Object.freeze({
    reservar: (limite) =>
      executar(
        'select operacao.avisos_aparelho_reservar($1::integer) as resultado',
        [limite],
        (linha) => entregasSchema.parse(linha),
      ),
    vencidas: (inscricoes) =>
      executar(
        'select operacao.avisos_aparelho_vencidas($1::uuid[]) as resultado',
        [inscricoes],
        () => undefined,
      ),
  });
}
