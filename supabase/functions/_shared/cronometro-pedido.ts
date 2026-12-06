import { AsyncLocalStorage } from 'node:async_hooks';

/** Cronômetro por etapa de um pedido (plano de arquitetura de 06/12/2026, etapa a).
 *
 * Cada pedido que passa pela borda Edge (`criarFuncaoEdge`) ganha um medidor no contexto
 * assíncrono. Os pontos únicos de passagem acumulam tempo e contagem por etapa: o `fetch` do
 * cliente Supabase (GoTrue, RPC de sessão, demais RPCs), o cofre, a leitura de configuração e
 * a assinatura da regra. Fora de um pedido medido, `medirEtapa` só executa a operação.
 *
 * Só nomes de etapa, contagens e milissegundos: nenhum caminho concreto, ID, usuário, corpo
 * ou mensagem de erro entra no cabeçalho nem no registro. */

export const etapasDoPedido = ['borda', 'auth', 'sessao', 'cofre', 'config', 'rpc'] as const;
export type EtapaDoPedido = (typeof etapasDoPedido)[number];

type Acumulado = { n: number; ms: number };
export type MedidorDoPedido = Readonly<{
  inicio: number;
  etapas: Map<EtapaDoPedido, Acumulado>;
}>;

const armazem = new AsyncLocalStorage<MedidorDoPedido>();

export function novoMedidor(): MedidorDoPedido {
  return { inicio: performance.now(), etapas: new Map() };
}

/** Executa `operacao` com `medidor` como medidor do pedido corrente. */
export function comMedidor<T>(medidor: MedidorDoPedido, operacao: () => Promise<T>): Promise<T> {
  return armazem.run(medidor, operacao);
}

function acumular(etapa: EtapaDoPedido, ms: number) {
  const medidor = armazem.getStore();
  if (!medidor) return;
  const atual = medidor.etapas.get(etapa) ?? { n: 0, ms: 0 };
  atual.n += 1;
  atual.ms += ms;
  medidor.etapas.set(etapa, atual);
}

/** Mede `operacao` na etapa indicada. Chamadas paralelas da mesma etapa somam o tempo de cada
 * uma (o total do pedido continua sendo o relógio de parede). */
export function medirEtapa<T>(etapa: EtapaDoPedido, operacao: () => Promise<T>): Promise<T> {
  // Fora de um pedido medido (cronômetro desligado): a promessa original, sem embrulho.
  if (!armazem.getStore()) return operacao();
  const inicio = performance.now();
  return operacao().finally(() => acumular(etapa, performance.now() - inicio));
}

/** RPCs que só leem ou admitem sessão: contam como `sessao`, não como dado do domínio. */
const rpcsDeSessao = /^(consultar_sessao(_pedido)?_nativa|admitir_sessao(_\w+)?_nativa)$/;

/** Etapa de um pedido HTTP do cliente Supabase, pela rota (nunca pelo conteúdo). */
export function etapaDaUrl(url: string): EtapaDoPedido | null {
  let caminho: string;
  try {
    caminho = new URL(url).pathname;
  } catch {
    return null;
  }
  if (caminho.startsWith('/auth/v1/')) return 'auth';
  const rpc = /^\/rest\/v1\/rpc\/([a-z0-9_]+)$/.exec(caminho);
  if (rpc?.[1] && rpcsDeSessao.test(rpc[1])) return 'sessao';
  if (caminho.startsWith('/rest/v1/') || caminho.startsWith('/storage/v1/')) return 'rpc';
  return null;
}

/** Envolve um `fetch` para medir cada chamada na etapa da sua rota. */
export function fetchMedido(base: typeof fetch): typeof fetch {
  return (input, init) => {
    if (!armazem.getStore()) return base(input, init);
    const url = input instanceof Request ? input.url : String(input);
    const etapa = etapaDaUrl(url);
    return etapa === null ? base(input, init) : medirEtapa(etapa, () => base(input, init));
  };
}

const metodosRegistrados = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

const arredondar = (ms: number) => Math.round(ms * 10) / 10;

/** `Server-Timing`: uma métrica por etapa medida (`dur` = soma em ms, `desc` = contagem) e o
 * total do pedido. */
export function cabecalhoServerTiming(
  medidor: MedidorDoPedido,
  agora = performance.now(),
  comEtapas = true,
) {
  // Antes da assinatura válida, só o total: rota desconhecida e assinatura inválida respondem
  // no mesmo formato, como a borda pretende.
  const partes = (comEtapas ? etapasDoPedido : []).flatMap((etapa) => {
    const acumulado = medidor.etapas.get(etapa);
    return acumulado ? [`${etapa};dur=${arredondar(acumulado.ms)};desc="${acumulado.n}"`] : [];
  });
  partes.push(`total;dur=${arredondar(agora - medidor.inicio)}`);
  return partes.join(', ');
}

/** Linha de registro agregável (`scripts/local/agregar-server-timing.mjs`). `padrao` é o padrão
 * de rota casado (ex.: `/api/pacientes/:paciente_id/plano`), nunca o caminho concreto. */
export function registroServerTiming(
  medidor: MedidorDoPedido,
  padrao: string,
  metodo: string,
  status: number,
  agora = performance.now(),
) {
  const etapas: Record<string, [number, number]> = {};
  for (const etapa of etapasDoPedido) {
    const acumulado = medidor.etapas.get(etapa);
    if (acumulado) etapas[etapa] = [acumulado.n, arredondar(acumulado.ms)];
  }
  return JSON.stringify({
    server_timing: {
      // Método de extensão pode carregar texto livre: só os métodos esperados passam.
      metodo: metodosRegistrados.has(metodo) ? metodo : 'OUTRO',
      padrao,
      status,
      total: arredondar(agora - medidor.inicio),
      etapas,
    },
  });
}

/** `FFCM_SERVER_TIMING`: vazio desliga; `cabecalho`, `registro` ou os dois separados por vírgula. */
export function modoServerTiming(valor: string | undefined) {
  const partes = new Set((valor ?? '').split(',').map((parte) => parte.trim()));
  return { cabecalho: partes.has('cabecalho'), registro: partes.has('registro') };
}
