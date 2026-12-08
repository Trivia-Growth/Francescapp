/** FR-126 · Roteiro "Fechar o mês" do Financeiro: cálculo dos passos a partir das leituras
 *  existentes. Nada aqui é regra de negócio nova: "falta" só aparece onde o dado já diz o que
 *  falta (mensalidade com contrato e não lançada, saldo do mês, turno sem cobrança, pendência
 *  da apuração). Despesas e notas não têm falta definida: ficam "para conferir" até a pessoa
 *  abrir o passo. Nenhum número parcial vira número do mês: fonte com falha fica em erro. */

import type { ApuracaoRepasse, DespesaVersao } from '../packages/contracts/src/financeiro.ts';
import type { ExtratoReceita } from '../packages/contracts/src/financeiro-receita.ts';
import type { NotaFiscal } from '../packages/contracts/src/financeiro-notas-fiscais.ts';

export type IdPasso =
  | 'cobrancas'
  | 'recebimentos'
  | 'turnos'
  | 'despesas'
  | 'apuracao'
  | 'notas'
  | 'resumo';

export const PASSOS: readonly { id: IdPasso; titulo: string }[] = [
  { id: 'cobrancas', titulo: 'Conferir as cobranças do mês' },
  { id: 'recebimentos', titulo: 'Registrar os recebimentos' },
  { id: 'turnos', titulo: 'Decidir a cobrança dos turnos' },
  { id: 'despesas', titulo: 'Conferir as despesas do mês' },
  { id: 'apuracao', titulo: 'Conferir a apuração dos profissionais' },
  { id: 'notas', titulo: 'Conferir as notas fiscais' },
  { id: 'resumo', titulo: 'Resumo do mês' },
];

/** Competência (1º dia) do mês anterior ao de `agora`, no fuso da operação. */
export function competenciaAnterior(agora: Date): string {
  const [ano = 0, mes = 1] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  })
    .format(agora)
    .split('-')
    .map(Number);
  const total = ano * 12 + (mes - 1) - 1;
  return `${String(Math.floor(total / 12))}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

/** Primeiro e último dia civil da competência. */
export function periodoDaCompetencia(competencia: string): { inicio: string; fim: string } {
  const ano = Number(competencia.slice(0, 4));
  const mes = Number(competencia.slice(5, 7));
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return {
    inicio: competencia,
    fim: `${competencia.slice(0, 8)}${String(ultimo).padStart(2, '0')}`,
  };
}

/** Mapeia com no máximo `limite` chamadas em voo. A primeira falha rejeita tudo: o chamador
 *  não recebe lista parcial. */
export async function emLotes<T, R>(
  itens: readonly T[],
  limite: number,
  fazer: (item: T) => Promise<R>,
  /** Falso quando a leitura ficou velha (outro mês, painel fechado): para de pedir. */
  vigente: () => boolean = () => true,
): Promise<R[]> {
  const saida = new Array<R>(itens.length);
  let proximo = 0;
  let falhou = false;
  const trabalhador = async () => {
    while (!falhou && vigente() && proximo < itens.length) {
      const indice = proximo++;
      try {
        saida[indice] = await fazer(itens[indice] as T);
      } catch (erro) {
        falhou = true;
        throw erro;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
  return saida;
}

export type DespesaDoMes = {
  paciente_id: string;
  despesa_id: string;
  descricao: string;
  valor_centavos: number;
  data: string;
};

/** Versão corrente de cada despesa do caso com data dentro da competência. */
export function despesasDoMes(
  pacienteId: string,
  versoes: readonly DespesaVersao[],
  competencia: string,
): DespesaDoMes[] {
  const correntes = new Map<string, DespesaVersao>();
  for (const versao of versoes) {
    const atual = correntes.get(versao.despesa_id);
    if (!atual || versao.versao > atual.versao) correntes.set(versao.despesa_id, versao);
  }
  const prefixo = competencia.slice(0, 7);
  return [...correntes.values()]
    .filter((d) => d.data.slice(0, 7) === prefixo)
    .map((d) => ({
      paciente_id: pacienteId,
      despesa_id: d.despesa_id,
      descricao: d.descricao,
      valor_centavos: d.valor_centavos,
      data: d.data,
    }))
    .sort((a, b) => a.data.localeCompare(b.data));
}

export type ApuracaoDoProfissional = {
  profissional_usuario_id: string;
  turnos: number;
  total_centavos: number;
  pendentes: number;
};

export function resumirApuracao(apuracao: ApuracaoRepasse): ApuracaoDoProfissional {
  return {
    profissional_usuario_id: apuracao.profissional_usuario_id,
    turnos: apuracao.linhas.length,
    total_centavos: apuracao.total_centavos,
    pendentes: apuracao.pendentes,
  };
}

/** Mesmo formato do ciclo de leitura da área (`useCiclo`): ocioso conta como carregando. */
export type Fonte<T> =
  | { fase: 'ocioso' }
  | { fase: 'carregando' }
  | { fase: 'erro'; codigo: string }
  | { fase: 'ok'; dados: T };

export type DadosFechamento = {
  extrato: Fonte<ExtratoReceita>;
  despesas: Fonte<DespesaDoMes[]>;
  apuracao: Fonte<ApuracaoDoProfissional[]>;
  notas: Fonte<NotaFiscal[]>;
};

export type Situacao =
  | { tipo: 'carregando' }
  | { tipo: 'erro' }
  | { tipo: 'pronto'; texto: string }
  | { tipo: 'falta'; texto: string }
  | { tipo: 'conferir'; texto: string }
  | { tipo: 'conferido'; texto: string };

const plural = (n: number, um: string, varios: string) => `${String(n)} ${n === 1 ? um : varios}`;

export function falta(extrato: ExtratoReceita) {
  const mensalidades = extrato.casos.filter((c) => c.contrato && !c.mensalidade_lancada);
  const aReceber = extrato.casos.filter((c) => c.cobrado_centavos > c.recebido_centavos);
  const turnos = extrato.casos.reduce((total, c) => total + c.turnos_sem_cobranca, 0);
  return { mensalidades, aReceber, turnos };
}

/** Situação de cada passo. `vistos` são os passos de conferência que a pessoa já abriu. */
export function situacoes(
  dados: DadosFechamento,
  vistos: ReadonlySet<IdPasso>,
  formatar: (centavos: number) => string,
): Record<IdPasso, Situacao> {
  const de = <T>(fonte: Fonte<T>, calcular: (dados: T) => Situacao): Situacao =>
    fonte.fase === 'ok'
      ? calcular(fonte.dados)
      : { tipo: fonte.fase === 'erro' ? 'erro' : 'carregando' };
  const conferencia = (id: IdPasso, texto: string): Situacao =>
    vistos.has(id) ? { tipo: 'conferido', texto } : { tipo: 'conferir', texto };
  const parcial: Omit<Record<IdPasso, Situacao>, 'resumo'> = {
    cobrancas: de(dados.extrato, (e) => {
      const n = falta(e).mensalidades.length;
      // Caderno v2, FIN-02: mês sem contrato dizia "Mensalidades lançadas" junto de "Nenhuma
      // família com contrato".
      return n
        ? { tipo: 'falta', texto: `Falta lançar ${plural(n, 'mensalidade', 'mensalidades')}` }
        : {
            tipo: 'pronto',
            texto: e.casos.some((c) => c.contrato)
              ? 'Mensalidades lançadas'
              : 'Nenhuma mensalidade a lançar',
          };
    }),
    recebimentos: de(dados.extrato, (e) => {
      const pendentes = falta(e).aReceber;
      const valor = pendentes.reduce((t, c) => t + c.cobrado_centavos - c.recebido_centavos, 0);
      return pendentes.length
        ? {
            tipo: 'falta',
            texto: `Falta receber ${formatar(valor)} de ${plural(pendentes.length, 'família', 'famílias')}`,
          }
        : { tipo: 'pronto', texto: 'Nada a receber no mês' };
    }),
    turnos: de(dados.extrato, (e) => {
      const n = falta(e).turnos;
      return n
        ? { tipo: 'falta', texto: `${plural(n, 'turno', 'turnos')} com cobrança a decidir` }
        : { tipo: 'pronto', texto: 'Nenhum turno a decidir' };
    }),
    despesas: de(dados.despesas, (lista) =>
      conferencia(
        'despesas',
        lista.length
          ? `${plural(lista.length, 'despesa', 'despesas')} · ${formatar(lista.reduce((t, d) => t + d.valor_centavos, 0))}`
          : 'Nenhuma despesa no mês',
      ),
    ),
    apuracao: de(dados.apuracao, (lista) => {
      const pendentes = lista.reduce((t, p) => t + p.pendentes, 0);
      return pendentes
        ? {
            tipo: 'falta',
            texto: `${plural(pendentes, 'turno pendente', 'turnos pendentes')} na apuração`,
          }
        : {
            tipo: 'pronto',
            texto: lista.length
              ? `${formatar(lista.reduce((t, p) => t + p.total_centavos, 0))} a pagar`
              : 'Nenhum turno no mês',
          };
    }),
    notas: de(dados.notas, (lista) =>
      conferencia(
        'notas',
        lista.length
          ? `${lista.length > 50 ? 'Mais de 50' : String(lista.length)} ${lista.length === 1 ? 'nota ou recibo' : 'notas ou recibos'}`
          : 'Nenhuma nota no mês',
      ),
    ),
  };
  const valores = Object.values(parcial);
  const abertos = valores.filter((s) => s.tipo === 'falta' || s.tipo === 'conferir').length;
  const resumo: Situacao = valores.some((s) => s.tipo === 'carregando')
    ? { tipo: 'carregando' }
    : valores.some((s) => s.tipo === 'erro')
      ? { tipo: 'erro' }
      : abertos
        ? {
            tipo: 'falta',
            texto: `${abertos === 1 ? 'Falta' : 'Faltam'} ${plural(abertos, 'passo', 'passos')}`,
          }
        : { tipo: 'pronto', texto: 'Mês conferido' };
  return { ...parcial, resumo };
}
