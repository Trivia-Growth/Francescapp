import type {
  EstadoAvisosAparelho,
  PedidoAvisosAparelho,
} from '../packages/contracts/src/avisos-aparelho.js';
import { PREFERENCIA_CONVITE_AVISOS } from './casca-offline.js';

/** Item 36: avisos no aparelho por Web Push. Sem configurações no app: a pessoa só aceita o
 * convite (pedido de permissão do navegador) ou sai do aparelho. Quem quiser silenciar usa o
 * próprio celular. No iPhone, só existe com o app instalado na tela inicial (iOS 16.4+): fora
 * disso o navegador não oferece `PushManager`, e o convite simplesmente não aparece. */

export type ServicoAvisosAparelho = (
  pedido: PedidoAvisosAparelho,
  sinal?: AbortSignal,
) => Promise<EstadoAvisosAparelho>;

export type AmbienteAvisos = Readonly<{
  notificacao:
    | {
        readonly permission: NotificationPermission;
        requestPermission(): Promise<NotificationPermission>;
      }
    | undefined;
  /** Registro do worker. `esperar` aguarda a ativação por no máximo 5 s; sem ele, só devolve o
   * que já existe. Nunca fica pendente para sempre (o `ready` fica, sem worker ativo). */
  registro: (esperar: boolean) => Promise<ServiceWorkerRegistration | undefined>;
  armazenamento: Pick<Storage, 'getItem' | 'setItem'> | undefined;
}>;

function ambientePadrao(): AmbienteAvisos {
  const janela = globalThis as typeof globalThis & { Notification?: typeof Notification };
  const container = (navigator as Partial<Navigator>).serviceWorker;
  let armazenamento: Storage | undefined;
  try {
    armazenamento = janela.localStorage;
  } catch {
    armazenamento = undefined;
  }
  return {
    notificacao:
      janela.Notification && 'PushManager' in janela && container ? janela.Notification : undefined,
    registro: async (esperar) => {
      if (!container) return undefined;
      if (!esperar) return (await container.getRegistration()) ?? undefined;
      return Promise.race([
        container.ready,
        new Promise<undefined>((resolver) => setTimeout(() => resolver(undefined), 5_000)),
      ]);
    },
    armazenamento,
  };
}

export type SituacaoConvite = 'indisponivel' | 'convidar' | 'ligado' | 'dispensado';

function lerDispensa(ambiente: AmbienteAvisos): boolean {
  try {
    return ambiente.armazenamento?.getItem(PREFERENCIA_CONVITE_AVISOS) === '1';
  } catch {
    return false;
  }
}

/** Situação deste aparelho. Permissão recusada no navegador conta como dispensa: o convite
 * nunca insiste. */
export async function situacaoConvite(
  servico: ServicoAvisosAparelho,
  sinal?: AbortSignal,
  ambiente: AmbienteAvisos = ambientePadrao(),
): Promise<SituacaoConvite> {
  const notificacao = ambiente.notificacao;
  if (!notificacao) return 'indisponivel';
  if (notificacao.permission === 'denied') return 'dispensado';
  const registro = await ambiente.registro(true).catch(() => undefined);
  if (!registro?.pushManager) return 'indisponivel';
  const inscricao = await registro.pushManager.getSubscription().catch(() => null);
  const estado = await servico(
    inscricao ? { acao: 'consultar', endpoint: inscricao.endpoint } : { acao: 'consultar' },
    sinal,
  );
  if (!estado.ativo || !estado.chave_publica) return 'indisponivel';
  if (inscricao && estado.inscrito && notificacao.permission === 'granted') {
    // Par VAPID trocado no servidor: a inscrição antiga não recebe mais. É a mesma conta, já
    // inscrita e com permissão dada, então reinscreve sem perguntar de novo.
    const anterior = inscricao.options?.applicationServerKey;
    if (!anterior || mesmosBytes(new Uint8Array(anterior), chaveDoServidor(estado.chave_publica)))
      return 'ligado';
    try {
      await inscrever(servico, estado.chave_publica, registro, sinal);
      return 'ligado';
    } catch {
      return 'convidar';
    }
  }
  // Permissão dada antes (talvez por outra conta neste navegador) não inscreve ninguém sozinha:
  // cada conta aceita o convite.
  return lerDispensa(ambiente) ? 'dispensado' : 'convidar';
}

function chaveDoServidor(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binario, (letra) => letra.charCodeAt(0));
}

function mesmosBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

async function inscrever(
  servico: ServicoAvisosAparelho,
  chavePublica: string,
  registro: ServiceWorkerRegistration,
  sinal?: AbortSignal,
): Promise<void> {
  const chave = chaveDoServidor(chavePublica);
  let atual = await registro.pushManager.getSubscription();
  // Inscrição feita com outra chave do servidor (par VAPID trocado) não recebe mais nada.
  const anterior = atual?.options?.applicationServerKey;
  if (atual && anterior && !mesmosBytes(new Uint8Array(anterior), chave)) {
    await atual.unsubscribe().catch(() => false);
    atual = null;
  }
  const inscricao =
    atual ??
    (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave }));
  const json = inscricao.toJSON();
  const p256dh = json.keys?.p256dh;
  const segredo = json.keys?.auth;
  if (!json.endpoint || !p256dh || !segredo) throw new Error('Inscrição incompleta.');
  const estado = await servico(
    { acao: 'inscrever', inscricao: { endpoint: json.endpoint, p256dh, segredo } },
    sinal,
  );
  if (!estado.inscrito) throw new Error('Inscrição recusada.');
}

/** "Ativar": pede a permissão (precisa vir de um toque da pessoa) e inscreve este aparelho. */
export async function ativarAvisos(
  servico: ServicoAvisosAparelho,
  ambiente: AmbienteAvisos = ambientePadrao(),
): Promise<'ligado' | 'recusado' | 'falhou'> {
  const notificacao = ambiente.notificacao;
  if (!notificacao) return 'falhou';
  const permissao = await notificacao.requestPermission().catch(() => 'default' as const);
  if (permissao !== 'granted') {
    dispensarConvite(ambiente);
    return 'recusado';
  }
  try {
    const registro = await ambiente.registro(true);
    if (!registro?.pushManager) return 'falhou';
    const estado = await servico({ acao: 'consultar' });
    if (!estado.ativo || !estado.chave_publica) return 'falhou';
    await inscrever(servico, estado.chave_publica, registro);
    return 'ligado';
  } catch {
    return 'falhou';
  }
}

export function dispensarConvite(ambiente: AmbienteAvisos = ambientePadrao()): void {
  try {
    // Só a escolha neste navegador, sem vínculo com a conta: sobrevive à saída.
    ambiente.armazenamento?.setItem(PREFERENCIA_CONVITE_AVISOS, '1');
  } catch {
    // Vale enquanto a página estiver aberta.
  }
}

/** Sair do aparelho desliga os avisos nele: retira a inscrição no servidor enquanto a sessão
 * ainda vale (com prazo curto, para não atrasar a saída) e cancela a inscrição no navegador.
 * Se o servidor não responder, o cancelamento local faz o serviço de push responder 410 no
 * próximo envio, e a inscrição sai do banco ali. */
export async function sairDoAparelho(
  servico: ServicoAvisosAparelho,
  ambiente: AmbienteAvisos = ambientePadrao(),
): Promise<void> {
  if (!ambiente.notificacao) return;
  const desligar = async () => {
    const registro = await ambiente.registro(false).catch(() => undefined);
    const inscricao = await registro?.pushManager?.getSubscription().catch(() => null);
    if (!inscricao) return;
    await servico(
      { acao: 'remover', endpoint: inscricao.endpoint },
      AbortSignal.timeout(2_500),
    ).catch(() => undefined);
    await inscricao.unsubscribe().catch(() => false);
  };
  // A saída nunca espera o push além de 3 s: encerrar a sessão vem primeiro.
  await Promise.race([
    desligar().catch(() => undefined),
    new Promise<void>((resolver) => setTimeout(resolver, 3_000)),
  ]);
}

const ROTA_AVISO = /^#(home|paciente\/[0-9a-f-]{36}\/[a-z-]{1,24}(\/[0-9a-f-]{36})?)$/;

/** Quando o worker não consegue navegar a janela aberta (aba não controlada), ele pede aqui. Só
 * rotas internas do app são aceitas, e só do worker desta origem. */
export function escutarAberturaDeAviso(irPara: (rota: string) => void): void {
  const container = (navigator as Partial<Navigator>).serviceWorker;
  container?.addEventListener('message', (evento) => {
    const dados = evento.data as { tipo?: unknown; rota?: unknown } | null;
    if (
      evento.origin === window.location.origin &&
      dados?.tipo === 'ffcm-abrir-rota' &&
      typeof dados.rota === 'string' &&
      ROTA_AVISO.test(dados.rota)
    )
      irPara(dados.rota);
  });
}
