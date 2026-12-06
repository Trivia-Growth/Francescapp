/**
 * Renovação em segundo plano do token de acesso (item 32).
 *
 * A aba nunca vê token: chama `POST /api/auth/renovar`, que gira o refresh guardado no
 * cookie HttpOnly e responde só `expira_em`. Este controlador decide QUANDO chamar, com
 * travas contra laço:
 * - uma renovação por vez (pedidos simultâneos compartilham a mesma promessa);
 * - depois de renovar, uma recusa nos 10 s seguintes não renova de novo: o 401 não era de
 *   token vencido, e repetir não ajudaria;
 * - próxima tentativa agendada 150 s antes do `expira_em` (o servidor trata menos de 120 s
 *   como vencido e gira com menos de 180 s), nunca antes de 30 s;
 * - falha de serviço espera 30 s, 60 s, 120 s… até 5 min; nunca repete na hora;
 * - sessão recusada (401/403) para tudo até a próxima entrada.
 */

export type ResultadoRenovacao = 'renovada' | 'vigente' | 'encerrada' | 'indisponivel';

export type RespostaRenovacao = Readonly<{ expira_em: number; renovado: boolean }>;

type Relogio = Readonly<{
  agora: () => number;
  agendar: (tarefa: () => void, ms: number) => unknown;
  cancelar: (alca: unknown) => void;
}>;

const relogioPadrao: Relogio = {
  agora: () => Date.now(),
  agendar: (tarefa, ms) => setTimeout(tarefa, ms),
  cancelar: (alca) => clearTimeout(alca as ReturnType<typeof setTimeout>),
};

export const MARGEM_ANTES_DO_EXP_MS = 150_000;
export const ESPERA_MINIMA_MS = 30_000;
export const ESPERA_MAXIMA_FALHA_MS = 300_000;
export const JANELA_SEM_REPETIR_MS = 10_000;
export const ATRASO_INICIAL_MS = 15_000;
/** Antes de uma escrita: renova se o token vence em menos de 60 s além da margem de 120 s
 * em que o servidor já o trata como vencido (decisão de 06/12/2026: ninguém perde o que
 * digitou). */
export const FOLGA_ANTES_DE_ESCREVER_MS = 180_000;

export class RenovadorSessao {
  readonly #pedir: () => Promise<RespostaRenovacao>;
  readonly #recusada: (erro: unknown) => boolean;
  readonly #relogio: Relogio;
  #emCurso: Promise<ResultadoRenovacao> | null = null;
  #alca: unknown = null;
  #falhas = 0;
  /** Depois de uma falha de serviço, nenhuma renovação sai antes deste instante: nem o
   * agendamento, nem a de antes da escrita, nem a da recuperação de um 401 (R3-5). */
  #esperaAteMs = Number.NEGATIVE_INFINITY;
  #ultimaRenovadaMs = Number.NEGATIVE_INFINITY;
  #expiraEmMs: number | null = null;
  #geracao = 0;
  #ativo = false;

  constructor(
    pedir: () => Promise<RespostaRenovacao>,
    recusada: (erro: unknown) => boolean,
    relogio: Relogio = relogioPadrao,
  ) {
    this.#pedir = pedir;
    this.#recusada = recusada;
    this.#relogio = relogio;
  }

  /** Começa a acompanhar uma sessão recém-confirmada. Reinicia contadores. */
  iniciar(atrasoMs = ATRASO_INICIAL_MS): void {
    this.parar();
    this.#ativo = true;
    this.#agendar(atrasoMs);
  }

  /** Esquece a sessão (saída, troca de conta). Resultados atrasados são descartados. */
  parar(): void {
    this.#geracao += 1;
    this.#ativo = false;
    this.#emCurso = null;
    this.#falhas = 0;
    this.#esperaAteMs = Number.NEGATIVE_INFINITY;
    this.#ultimaRenovadaMs = Number.NEGATIVE_INFINITY;
    this.#expiraEmMs = null;
    if (this.#alca !== null) this.#relogio.cancelar(this.#alca);
    this.#alca = null;
  }

  get ativo(): boolean {
    return this.#ativo;
  }

  /** Antes de uma escrita: se o `exp` conhecido está perto, espera uma renovação (a em curso
   * ou uma nova). Sem `exp` conhecido ou com falha, segue: a recusa da escrita é tratada
   * depois. Nunca lança. */
  async garantirAntesDeEscrever(): Promise<void> {
    if (!this.#ativo || this.#expiraEmMs === null) return;
    if (this.#expiraEmMs - this.#relogio.agora() >= FOLGA_ANTES_DE_ESCREVER_MS) return;
    if (!this.#emCurso && this.#relogio.agora() < this.#esperaAteMs) return;
    await (this.#emCurso ?? this.#renovar());
  }

  /** Chamado por um pedido recusado com 401, com o instante em que ele saiu. Só
   * `'renovada'` autoriza repetir o pedido, e o chamador repete no máximo uma vez. Pedido
   * que saiu antes de uma renovação já concluída repete sem nova renovação. */
  renovarAoRecusar(enviadoEm = Number.POSITIVE_INFINITY): Promise<ResultadoRenovacao> {
    if (!this.#ativo) return Promise.resolve('encerrada');
    if (this.#ultimaRenovadaMs >= enviadoEm) return Promise.resolve('renovada');
    if (this.#emCurso) return this.#emCurso;
    if (this.#relogio.agora() < this.#esperaAteMs) return Promise.resolve('indisponivel');
    if (this.#relogio.agora() - this.#ultimaRenovadaMs < JANELA_SEM_REPETIR_MS)
      return Promise.resolve('vigente');
    return this.#renovar();
  }

  #agendar(ms: number): void {
    if (this.#alca !== null) this.#relogio.cancelar(this.#alca);
    const geracao = this.#geracao;
    this.#alca = this.#relogio.agendar(() => {
      this.#alca = null;
      if (geracao === this.#geracao && this.#ativo && !this.#emCurso) void this.#renovar();
    }, ms);
  }

  #renovar(): Promise<ResultadoRenovacao> {
    const geracao = this.#geracao;
    const tarefa = (async (): Promise<ResultadoRenovacao> => {
      let resposta: RespostaRenovacao;
      try {
        resposta = await this.#pedir();
      } catch (erro) {
        if (geracao !== this.#geracao) return 'encerrada';
        if (this.#recusada(erro)) {
          this.parar();
          return 'encerrada';
        }
        this.#falhas += 1;
        const espera = Math.min(ESPERA_MINIMA_MS * 2 ** (this.#falhas - 1), ESPERA_MAXIMA_FALHA_MS);
        this.#esperaAteMs = this.#relogio.agora() + espera;
        this.#agendar(espera);
        return 'indisponivel';
      }
      if (geracao !== this.#geracao) return 'encerrada';
      this.#falhas = 0;
      this.#esperaAteMs = Number.NEGATIVE_INFINITY;
      this.#expiraEmMs = resposta.expira_em * 1000;
      if (resposta.renovado) this.#ultimaRenovadaMs = this.#relogio.agora();
      this.#agendar(
        Math.max(
          ESPERA_MINIMA_MS,
          resposta.expira_em * 1000 - this.#relogio.agora() - MARGEM_ANTES_DO_EXP_MS,
        ),
      );
      return resposta.renovado ? 'renovada' : 'vigente';
    })();
    this.#emCurso = tarefa;
    void tarefa.finally(() => {
      if (this.#emCurso === tarefa) this.#emCurso = null;
    });
    return tarefa;
  }
}
