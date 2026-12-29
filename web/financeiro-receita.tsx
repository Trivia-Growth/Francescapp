import { DicaContextual } from './componentes/ui/dica-contextual.js';
import type { DicaDeUso } from './dicas-de-uso.js';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Botao } from './componentes/ui/botao.js';
import { CampoData } from './componentes/ui/campo-data.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import type {
  AvulsoSugerido,
  CobrancaVersao,
  ContratoFamiliaVersao,
  ExtratoCaso,
  ExtratoReceita,
  ReceitaCaso,
  RecebimentoVersao,
} from '../packages/contracts/src/financeiro-receita.ts';
import { FORMAS_RECEBIMENTO } from '../packages/contracts/src/financeiro-receita.ts';
import {
  BotaoOcupavel,
  CLASSES_CARTAO,
  CLASSES_FORM,
  CLASSES_LINHA_META,
  CLASSES_LINHA_TEXTO,
  CLASSES_TITULO_CARTAO,
  CampoTexto,
  type Contexto,
  EscolhaPorNome,
  Linha,
  Recado,
  codigoDe,
  diaLegivel,
  formatarCentavos,
  lerCentavos,
  nomeNaEquipe,
  opcoesCasos,
  useCiclo,
} from './financeiro.js';
import type { ServicoReceita } from './servico-financeiro-http.js';

/** J12a (FR-110): o Financeiro responde "quanto cada família pagou", por mês e por família.
 *
 * Duas abas: "Cobranças do mês" (todas as famílias de uma competência: cobrado, recebido, em
 * aberto, mensalidade a lançar e turnos sem cobrança) e "Extrato da família" (contrato,
 * cobranças, recebimentos e o extrato mês a mês de um caso, com registro e correção). Nada
 * clínico aparece aqui, e a família não vê esta área: o banco nega família, CM e profissional.
 *
 * Correção nunca apaga: grava versão nova com motivo, e a anterior continua no histórico. */

export const FORMAS: Record<(typeof FORMAS_RECEBIMENTO)[number], string> = {
  pix: 'Pix',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  cartao: 'Cartão',
  dinheiro: 'Dinheiro',
  outro: 'Outra forma',
};

const formatadorMes = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const formatadorMesCurto = new Intl.DateTimeFormat('pt-BR', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "2026-11-01" → "nov. de 2026", para a tabela no celular. */
function mesCurto(competencia: string): string {
  const data = new Date(`${competencia}T00:00:00Z`);
  return Number.isNaN(data.getTime()) ? competencia : formatadorMesCurto.format(data);
}

/** "2026-11-01" → "novembro de 2026". */
export function mesLegivel(competencia: string): string {
  const data = new Date(`${competencia}T00:00:00Z`);
  return Number.isNaN(data.getTime()) ? competencia : formatadorMes.format(data);
}

/** Competência (1º dia do mês) da data civil de hoje no fuso da operação. */
export function competenciaDe(agora: Date): string {
  const [ano, mes] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  })
    .format(agora)
    .split('-');
  return `${ano}-${mes}-01`;
}

/** Do mês seguinte a doze meses para trás: o intervalo em que o Financeiro trabalha. */
export function competenciasRecentes(atual: string): string[] {
  const [ano = 0, mes = 1] = atual.split('-').map(Number);
  return Array.from({ length: 14 }, (_, i) => {
    const total = ano * 12 + (mes - 1) + 1 - i;
    return `${String(Math.floor(total / 12))}-${String((total % 12) + 1).padStart(2, '0')}-01`;
  });
}

/** Vencimento da mensalidade na competência, pelo dia do contrato (1 a 28, sempre existe). */
export function vencimentoNoMes(competencia: string, dia: number): string {
  return `${competencia.slice(0, 8)}${String(dia).padStart(2, '0')}`;
}

/** Versão corrente de cada lançamento (a de número maior). */
export function correntes<T extends { versao: number }>(
  linhas: T[],
  chave: (linha: T) => string,
): T[] {
  const mapa = new Map<string, T>();
  for (const linha of linhas) {
    const atual = mapa.get(chave(linha));
    if (!atual || linha.versao > atual.versao) mapa.set(chave(linha), linha);
  }
  return [...mapa.values()];
}

export type MesExtrato = { competencia: string; cobrado: number; recebido: number; saldo: number };

/** Extrato da família mês a mês: cobrado pela competência da cobrança, recebido pelo mês da
 * data de recebimento, só a versão corrente e sem os cancelados. Mais recente primeiro. */
export function extratoPorMes(receita: ReceitaCaso): MesExtrato[] {
  const meses = new Map<string, MesExtrato>();
  const mes = (competencia: string) => {
    let item = meses.get(competencia);
    if (!item) {
      item = { competencia, cobrado: 0, recebido: 0, saldo: 0 };
      meses.set(competencia, item);
    }
    return item;
  };
  for (const c of correntes(receita.cobrancas, (l) => l.cobranca_id))
    if (!c.cancelada) mes(c.competencia).cobrado += c.valor_centavos;
  for (const r of correntes(receita.recebimentos, (l) => l.recebimento_id))
    if (!r.cancelado) mes(`${r.data.slice(0, 7)}-01`).recebido += r.valor_centavos;
  return [...meses.values()]
    .map((item) => ({ ...item, saldo: item.cobrado - item.recebido }))
    .sort((a, b) => b.competencia.localeCompare(a.competencia));
}

/** Contrato que vale na competência (versão corrente), se houver. */
export function contratoVigente(
  contratos: ContratoFamiliaVersao[],
  competencia: string,
): ContratoFamiliaVersao | null {
  const fimDoMes = competenciasRecentes(competencia)[0] ?? competencia;
  return (
    correntes(contratos, (l) => l.contrato_id)
      .filter(
        (c) =>
          c.vigencia_inicio < fimDoMes &&
          (c.vigencia_fim === null || c.vigencia_fim >= competencia),
      )
      .sort((a, b) => b.vigencia_inicio.localeCompare(a.vigencia_inicio))[0] ?? null
  );
}

// --- Gravação -------------------------------------------------------------------------------

type Mensagens = { conflito: string; sucesso: string };

/** Falha depois de uma parte já gravada: a mensagem diz o que ficou e como concluir. */
class FalhaParcial extends Error {}

/** Uma gravação com identificador e chave de idempotência da TENTATIVA: enquanto o mesmo
 * lançamento não for confirmado, repetir reusa os dois e o banco reconhece a repetição em vez
 * de criar outro. Falha nunca vira sucesso e nunca repete sozinha. */
function useGravacao(aoGravar?: (gravando: boolean) => void) {
  const [aviso, definirAviso] = useState('');
  const [gravando, definirGravando] = useState(false);
  const tentativa = useRef({ id: crypto.randomUUID(), chave: crypto.randomUUID() });
  const emCurso = useRef(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  // Marca a tela como gravando só enquanto ESTA gravação corre; montar não limpa a de outra.
  useEffect(() => {
    if (!gravando) return;
    aoGravar?.(true);
    return () => aoGravar?.(false);
  }, [gravando, aoGravar]);
  const gravar = async (
    executar: (id: string, chave: string) => Promise<unknown>,
    mensagens: Mensagens,
    depois?: (mensagem: string) => void,
  ) => {
    if (emCurso.current) return;
    emCurso.current = true;
    definirGravando(true);
    definirAviso('Gravando…');
    try {
      await executar(tentativa.current.id, tentativa.current.chave);
      if (!vivo.current) return;
      tentativa.current = { id: crypto.randomUUID(), chave: crypto.randomUUID() };
      definirAviso(mensagens.sucesso);
      depois?.(mensagens.sucesso);
    } catch (erro) {
      if (!vivo.current) return;
      if (erro instanceof FalhaParcial) {
        definirAviso(erro.message);
        return;
      }
      const codigo = codigoDe(erro);
      definirAviso(
        codigo === 'conflito'
          ? mensagens.conflito
          : codigo === 'conflito_idempotencia'
            ? 'Este lançamento já foi recebido antes com conteúdo diferente. Confira a lista antes de lançar de novo.'
            : codigo === 'sem_permissao'
              ? 'Sua conta não pode registrar no financeiro.'
              : codigo === 'entrada_invalida'
                ? 'Confira os campos: algum valor não foi aceito.'
                : 'Não foi salvo. Nada foi registrado como concluído; se quiser, tente de novo: o mesmo lançamento é reaproveitado.',
      );
    } finally {
      emCurso.current = false;
      if (vivo.current) definirGravando(false);
    }
  };
  return { aviso, definirAviso, gravando, gravar };
}

// --- Peças ----------------------------------------------------------------------------------

function Escolha({
  rotulo,
  valor,
  aoMudar,
  opcoes,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (valor: string) => void;
  opcoes: readonly { valor: string; rotulo: string }[];
}) {
  return (
    <SelecaoSimples
      id={useId()}
      rotulo={rotulo}
      value={valor}
      classeEnvelope="mb-0 min-w-0"
      onChange={(evento) => aoMudar(evento.currentTarget.value)}
    >
      {opcoes.map((opcao) => (
        <option key={opcao.valor} value={opcao.valor}>
          {opcao.rotulo}
        </option>
      ))}
    </SelecaoSimples>
  );
}

function Data({
  rotulo,
  valor,
  aoMudar,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (iso: string) => void;
}) {
  return (
    <CampoData
      id={useId()}
      rotulo={rotulo}
      placeholder="ex.: dd/mm/aaaa"
      required
      value={valor}
      aoAlterar={aoMudar}
      classeEnvelope="mb-0 min-w-0"
    />
  );
}

function Dinheiro({
  rotulo,
  valor,
  aoMudar,
  opcional = false,
}: {
  rotulo: string;
  valor: string;
  aoMudar: (texto: string) => void;
  opcional?: boolean;
}) {
  return (
    <CampoTexto
      rotulo={rotulo}
      type="text"
      required={!opcional}
      inputMode="decimal"
      autoComplete="off"
      placeholder="ex.: 150,00"
      value={valor}
      onChange={(evento) => aoMudar(evento.currentTarget.value)}
    />
  );
}

const reais = (centavos: number | null) =>
  centavos === null ? '' : (centavos / 100).toFixed(2).replace('.', ',');

/** Totais em destaque: número na fonte editorial, rótulo discreto. */
export function Totais({
  itens,
}: { itens: { rotulo: string; valor: string; destaque?: boolean; dica?: DicaDeUso }[] }) {
  return (
    <dl
      data-financeiro="totais"
      className="m-0 grid min-w-0 grid-cols-2 gap-sistema-3 intermediaria:grid-cols-4"
    >
      {itens.map((item) => (
        <div
          key={item.rotulo}
          className={`grid min-w-0 gap-sistema-1 rounded-campo border p-sistema-3 ${
            item.destaque
              ? 'border-transparent bg-francescato-oliva text-francescato-claro'
              : 'border-borda bg-superficie-2 text-sistema-texto'
          }`}
        >
          <dt
            className={`m-0 flex flex-wrap items-center text-meta ${item.destaque ? 'text-francescato-claro/80' : 'text-sistema-texto-secundario'}`}
          >
            {item.rotulo}
            {item.dica ? <DicaContextual dica={item.dica} rotulo={item.rotulo} /> : null}
          </dt>
          <dd className="m-0 font-serifada text-(length:--texto-4) font-semibold leading-[1.2] wrap-anywhere">
            {item.valor}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Pares({ pares }: { pares: [string, ReactNode][] }) {
  return (
    <dl
      className="financeiro-pares"
      style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(8.5rem, 100%), 1fr))' }}
    >
      {pares.map(([termo, valor]) => (
        <div key={termo}>
          <dt>{termo}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

const formatadorHora = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
/** Instante em dd/mm/aaaa às hh:mm, no fuso da operação. */
function quando(iso: string): string {
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime())
    ? iso
    : formatadorHora.format(instante).replace(', ', ' às ');
}

/** Dia seguinte a uma data civil. */
function diaSeguinte(iso: string): string {
  const data = new Date(`${iso}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + 1);
  return data.toISOString().slice(0, 10);
}

/** Data civil (aaaa-mm-dd) de um instante, no fuso da operação. */
function diaCivil(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
}

function autoria(contexto: Contexto, linha: { autor_usuario_id: string; registrado_em: string }) {
  const nome = nomeNaEquipe(contexto.catalogo, linha.autor_usuario_id) ?? 'Pessoa da equipe';
  return `${nome} · ${quando(linha.registrado_em)}`;
}

/** Versões anteriores de um lançamento corrigido, com autor e motivo de cada correção. */
function Historico({
  versoes,
  contexto,
  resumo,
}: {
  versoes: {
    versao: number;
    autor_usuario_id: string;
    registrado_em: string;
    motivo_retificacao: string | null;
  }[];
  contexto: Contexto;
  resumo: (indice: number) => string;
}) {
  if (versoes.length < 2) return null;
  return (
    <details className="text-meta text-sistema-texto-secundario">
      <summary className="cursor-pointer text-controle text-sistema-acao">
        Histórico ({versoes.length} versões)
      </summary>
      <ol className="m-0 mt-sistema-2 grid gap-sistema-2 pl-sistema-4">
        {versoes.map((v, indice) => (
          <li key={v.versao}>
            Versão {v.versao}: {resumo(indice)} — {autoria(contexto, v)}
            {v.motivo_retificacao ? `. Motivo: ${v.motivo_retificacao}` : ''}
          </li>
        ))}
      </ol>
    </details>
  );
}

// --- Cobranças do mês -----------------------------------------------------------------------

export function PainelMensal({
  receita,
  contexto,
  competenciaInicial,
  abrirFamilia,
  aoGravar,
  mesFixo = false,
}: {
  receita: ServicoReceita;
  contexto: Contexto;
  competenciaInicial: string;
  abrirFamilia: (pacienteId: string, competencia: string) => void;
  aoGravar: (gravando: boolean) => void;
  /** Roteiro "Fechar o mês" (FR-126): o mês vem do roteiro, sem seletor nem "Consultar". */
  mesFixo?: boolean;
}) {
  const atual = competenciaDe(new Date());
  const [competencia, definirCompetencia] = useState(competenciaInicial);
  const [filtro, definirFiltro] = useState('todos');
  const [emGravacao, contarGravacoes] = useState(0);
  const gravacaoDaLinha = useCallback(
    (ocupada: boolean) => {
      contarGravacoes((n) => n + (ocupada ? 1 : -1));
      aoGravar(ocupada);
    },
    [aoGravar],
  );
  const ciclo = useCiclo<ExtratoReceita>();
  // Depois de um lançamento a lista é relida sem sumir da tela (o aviso fica no painel).
  const [recarga, definirRecarga] = useState({ ativa: false, aviso: '' });
  const anterior = useRef<ExtratoReceita | null>(null);
  const consultar = (aviso?: string) => {
    definirRecarga({ ativa: aviso !== undefined, aviso: aviso ?? '' });
    if (!mesFixo) contexto.lembrar?.({ mensal: { competencia } });
    return ciclo.executar(() => receita.consultarExtrato(competencia));
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: abre já consultado, uma vez.
  useEffect(() => {
    void consultar();
  }, []);
  const nomes = new Map(opcoesCasos(contexto.catalogo).map((o) => [o.valor, o.rotulo]));
  const estado = ciclo.estado;
  if (estado.fase === 'ok') anterior.current = estado.dados;
  const dados =
    estado.fase === 'ok'
      ? estado.dados
      : estado.fase === 'carregando' && recarga.ativa
        ? anterior.current
        : null;
  const ocupado = estado.fase === 'carregando' && !dados;
  const casos = dados
    ? [...dados.casos].sort((a, b) =>
        (nomes.get(a.paciente_id) ?? '').localeCompare(nomes.get(b.paciente_id) ?? '', 'pt-BR'),
      )
    : [];
  const filtros = [
    { valor: 'todos', rotulo: 'Todas', inclui: () => true },
    {
      valor: 'mensalidade',
      rotulo: 'Mensalidade a lançar',
      inclui: (caso: ExtratoCaso) => caso.contrato && !caso.mensalidade_lancada,
    },
    {
      valor: 'receber',
      rotulo: 'A receber',
      inclui: (caso: ExtratoCaso) => caso.cobrado_centavos > caso.recebido_centavos,
    },
    {
      valor: 'turnos',
      rotulo: 'Turnos a decidir',
      inclui: (caso: ExtratoCaso) => caso.turnos_sem_cobranca > 0,
    },
  ];
  const visiveis = new Set(
    casos.filter(filtros.find((item) => item.valor === filtro)?.inclui ?? (() => true)),
  );
  const soma = (campo: 'cobrado_centavos' | 'recebido_centavos') =>
    casos.reduce((total, caso) => total + caso[campo], 0);
  const status =
    estado.fase === 'carregando'
      ? 'Consultando as cobranças do mês…'
      : estado.fase === 'erro'
        ? estado.codigo === 'sem_permissao'
          ? 'Sua conta não tem acesso ao financeiro.'
          : 'Não foi possível consultar as cobranças do mês. Tente consultar de novo.'
        : dados && casos.length === 0
          ? 'Nenhuma família com contrato, cobrança, recebimento ou turno neste mês.'
          : recarga.aviso
            ? recarga.aviso
            : dados
              ? 'Consulta concluída.'
              : '';
  return (
    <section className={CLASSES_CARTAO} aria-labelledby="financeiro-mensal-titulo">
      <h3 id="financeiro-mensal-titulo" className={CLASSES_TITULO_CARTAO}>
        Cobranças do mês
      </h3>
      {mesFixo ? null : (
        <div className="flex min-w-0 flex-wrap items-end gap-sistema-3">
          <div className="min-w-0 flex-[1_1_14rem]">
            <Escolha
              rotulo="Mês"
              valor={competencia}
              aoMudar={definirCompetencia}
              opcoes={competenciasRecentes(atual).map((c) => ({
                valor: c,
                rotulo: mesLegivel(c),
              }))}
            />
          </div>
          <BotaoOcupavel
            ocupado={estado.fase === 'carregando'}
            peso="secundario"
            aoAtivar={() => void consultar()}
          >
            Consultar o mês
          </BotaoOcupavel>
        </div>
      )}
      <Recado texto={status} somenteLeitor={Boolean(dados && casos.length === 0)} />
      <Esqueleto ocupado={ocupado}>
        {dados ? (
          casos.length === 0 ? (
            <p
              data-financeiro="vazio"
              className="m-0 rounded-campo bg-superficie-2 p-sistema-4 text-corpo text-sistema-texto-secundario"
            >
              Nenhuma família com contrato, cobrança, recebimento ou turno em{' '}
              {mesLegivel(dados.competencia)}.
            </p>
          ) : (
            <>
              <p className="financeiro-competencia">Totais de {mesLegivel(dados.competencia)}</p>
              <Totais
                itens={[
                  { rotulo: 'Cobrado', valor: formatarCentavos(soma('cobrado_centavos')) },
                  { rotulo: 'Recebido', valor: formatarCentavos(soma('recebido_centavos')) },
                  {
                    rotulo: 'Saldo do mês',
                    dica: 'saldoMes',
                    valor: formatarCentavos(soma('cobrado_centavos') - soma('recebido_centavos')),
                    destaque: true,
                  },
                  { rotulo: 'Famílias', valor: String(casos.length) },
                ]}
              />
              <fieldset
                className="financeiro-filtros m-0 min-w-0 border-0 p-0"
                aria-label="Filtrar famílias"
                disabled={emGravacao > 0}
              >
                {filtros.map((item) => (
                  <Botao
                    key={item.valor}
                    peso="discreto"
                    className="m-0"
                    aria-pressed={filtro === item.valor}
                    aoAtivar={() => definirFiltro(item.valor)}
                  >
                    {item.rotulo}
                    <span>{casos.filter(item.inclui).length}</span>
                  </Botao>
                ))}
              </fieldset>
              <output className={CLASSES_LINHA_META}>
                {visiveis.size === 0
                  ? 'Nenhuma família neste filtro.'
                  : `Exibindo ${visiveis.size} de ${casos.length} · Totais de todas as famílias`}
              </output>
              <ul className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
                {casos.map((caso) => (
                  <LinhaMes
                    key={`${caso.paciente_id}-${dados.competencia}`}
                    oculto={!visiveis.has(caso)}
                    caso={caso}
                    nome={nomes.get(caso.paciente_id) ?? 'Caso sem nome na lista'}
                    competencia={dados.competencia}
                    receita={receita}
                    aoGravar={gravacaoDaLinha}
                    aoLancar={(mensagem) => void consultar(mensagem ?? '')}
                    abrirFamilia={() => abrirFamilia(caso.paciente_id, dados.competencia)}
                  />
                ))}
              </ul>
            </>
          )
        ) : null}
      </Esqueleto>
    </section>
  );
}

function LinhaMes({
  oculto,
  caso,
  nome,
  competencia,
  receita,
  aoGravar,
  aoLancar,
  abrirFamilia,
}: {
  oculto: boolean;
  caso: ExtratoCaso;
  nome: string;
  competencia: string;
  receita: ServicoReceita;
  aoGravar: (gravando: boolean) => void;
  aoLancar: (mensagem?: string) => void;
  abrirFamilia: () => void;
}) {
  const gravacao = useGravacao(aoGravar);
  const saldo = caso.cobrado_centavos - caso.recebido_centavos;
  const marca =
    caso.cobrado_centavos === 0 ? (
      <MarcaEstado tom="suave">Sem cobrança</MarcaEstado>
    ) : saldo <= 0 ? (
      <MarcaEstado>Recebido no mês</MarcaEstado>
    ) : (
      <MarcaEstado tom="contorno">Saldo a receber</MarcaEstado>
    );
  const contrato = caso.contrato;
  return (
    <Linha oculto={oculto} destaque={nome} marca={marca}>
      <Pares
        pares={[
          [
            'Mensalidade',
            contrato ? formatarCentavos(contrato.valor_mensal_centavos) : 'Sem contrato vigente',
          ],
          ['Cobrado', formatarCentavos(caso.cobrado_centavos)],
          ['Recebido', formatarCentavos(caso.recebido_centavos)],
          ['Saldo do mês', formatarCentavos(saldo)],
        ]}
      />
      {caso.turnos_sem_cobranca > 0 ? (
        <div className="flex flex-wrap items-center">
          <p className={CLASSES_LINHA_META}>
            {caso.turnos_sem_cobranca === 1
              ? '1 turno encerrado com cobrança a decidir.'
              : `${String(caso.turnos_sem_cobranca)} turnos encerrados com cobrança a decidir.`}
          </p>
          <DicaContextual dica="semDecisaoCobranca" rotulo="Turnos com cobrança a decidir" />
        </div>
      ) : null}
      <div className="mt-sistema-2 flex min-w-0 flex-wrap items-center gap-sistema-3">
        {contrato && !caso.mensalidade_lancada ? (
          <BotaoOcupavel
            ocupado={gravacao.gravando}
            peso="principal"
            aoAtivar={() =>
              void gravacao.gravar(
                (id, chave) =>
                  receita.registrarCobranca(
                    {
                      cobranca_id: id,
                      paciente_id: caso.paciente_id,
                      competencia,
                      tipo: 'mensalidade',
                      contrato_id: contrato.contrato_id,
                      origem: null,
                      descricao: null,
                      valor_centavos: contrato.valor_mensal_centavos,
                      vencimento: vencimentoNoMes(competencia, contrato.dia_vencimento),
                    },
                    chave,
                  ),
                {
                  sucesso: 'Mensalidade lançada.',
                  conflito:
                    'Esta família já tem mensalidade neste mês (uma por mês, mesmo com troca de contrato) ou o contrato não vale neste mês.',
                },
                aoLancar,
              )
            }
          >
            Lançar mensalidade
          </BotaoOcupavel>
        ) : null}
        <Botao peso="discreto" className="m-0" aoAtivar={abrirFamilia}>
          {caso.turnos_sem_cobranca > 0
            ? 'Ver cobranças extras e extrato'
            : 'Abrir extrato da família'}
        </Botao>
      </div>
      <Recado texto={gravacao.aviso} />
    </Linha>
  );
}

// --- Extrato da família ---------------------------------------------------------------------

type DadosFamilia = { receita: ReceitaCaso; sugestoes: AvulsoSugerido[] };

export function PainelFamilias({
  receita,
  contexto,
  casoInicial,
  competenciaInicial,
  consultarAoAbrir = false,
  aoGravar,
}: {
  receita: ServicoReceita;
  contexto: Contexto;
  casoInicial: string;
  competenciaInicial: string;
  /** Chegada pela linha do mês: consulta já. Retomada só repõe a escolha (ação explícita). */
  consultarAoAbrir?: boolean;
  aoGravar: (gravando: boolean) => void;
}) {
  const [caso, definirCaso] = useState(casoInicial);
  const [consultado, definirConsultado] = useState('');
  const [competencia, definirCompetencia] = useState(competenciaInicial);
  const ciclo = useCiclo<DadosFamilia>();
  const [recarga, definirRecarga] = useState({ ativa: false, aviso: '' });
  const anterior = useRef<DadosFamilia | null>(null);
  const consultar = (alvo = caso, mes = competencia, aviso?: string) => {
    if (!alvo) return;
    definirRecarga({ ativa: aviso !== undefined && alvo === consultado, aviso: aviso ?? '' });
    definirConsultado(alvo);
    contexto.lembrar?.({ familias: { caso: alvo } });
    return ciclo.executar(async () => {
      const [dados, sugestoes] = await Promise.all([
        receita.consultarCaso(alvo),
        receita.sugerirAvulsos(alvo, mes),
      ]);
      return { receita: dados, sugestoes };
    });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: chegada pela linha do mês consulta já.
  useEffect(() => {
    if (consultarAoAbrir && casoInicial) void consultar(casoInicial, competenciaInicial);
  }, []);
  const estado = ciclo.estado;
  if (estado.fase === 'ok') anterior.current = estado.dados;
  const dados =
    estado.fase === 'ok'
      ? estado.dados
      : estado.fase === 'carregando' && recarga.ativa
        ? anterior.current
        : null;
  const nome = opcoesCasos(contexto.catalogo).find((o) => o.valor === consultado)?.rotulo ?? '';
  const status =
    estado.fase === 'carregando'
      ? 'Consultando o extrato da família…'
      : estado.fase === 'erro'
        ? estado.codigo === 'sem_permissao'
          ? 'Sua conta não tem acesso ao financeiro.'
          : 'Não foi possível consultar o extrato. Tente consultar de novo.'
        : recarga.aviso
          ? recarga.aviso
          : dados
            ? 'Consulta concluída.'
            : '';
  const recarregar = (mensagem?: string) => void consultar(consultado, competencia, mensagem ?? '');
  const pronto = dados !== null;
  return (
    <>
      <div className="grid min-w-0 gap-sistema-4">
        <section className={CLASSES_CARTAO} aria-labelledby="financeiro-familia-titulo">
          <h3 id="financeiro-familia-titulo" className={CLASSES_TITULO_CARTAO}>
            Extrato da família
          </h3>
          <div className="flex min-w-0 flex-wrap items-end gap-sistema-3">
            <form
              noValidate
              className={`${CLASSES_FORM} flex-[1_1_16rem]`}
              onSubmit={(e) => e.preventDefault()}
            >
              <EscolhaPorNome
                rotulo="Caso"
                opcoes={opcoesCasos(contexto.catalogo)}
                valor={caso}
                aoMudar={definirCaso}
                catalogo={contexto.catalogo}
                vazio="Nenhum caso disponível para a sua conta."
              />
            </form>
            <BotaoOcupavel
              ocupado={estado.fase === 'carregando'}
              peso="secundario"
              aoAtivar={() => void consultar()}
            >
              Consultar a família
            </BotaoOcupavel>
          </div>
          <Recado texto={status} />
          <Esqueleto ocupado={estado.fase === 'carregando' && !dados}>
            {pronto && dados ? <ExtratoMesAMes receita={dados.receita} nome={nome} /> : null}
          </Esqueleto>
        </section>
        {pronto && dados ? (
          <>
            <Cobrancas
              dados={dados}
              carregando={estado.fase === 'carregando'}
              receita={receita}
              contexto={contexto}
              pacienteId={consultado}
              competencia={competencia}
              definirCompetencia={(mes) => {
                definirCompetencia(mes);
                void consultar(consultado, mes, '');
              }}
              aoGravar={aoGravar}
              aoMudar={recarregar}
            />
            <Recebimentos
              dados={dados.receita}
              receita={receita}
              contexto={contexto}
              aoGravar={aoGravar}
              aoMudar={recarregar}
            />
          </>
        ) : null}
      </div>
      <div className="grid min-w-0 gap-sistema-4">
        {pronto && dados ? (
          <>
            <ContratoFamilia
              key={`contrato-${consultado}-${String(dados.receita.contratos.length)}`}
              contratos={dados.receita.contratos}
              pacienteId={consultado}
              receita={receita}
              contexto={contexto}
              aoGravar={aoGravar}
              aoMudar={recarregar}
            />
            <NovoRecebimento
              key={`recebimento-${consultado}`}
              dados={dados.receita}
              pacienteId={consultado}
              receita={receita}
              aoGravar={aoGravar}
              aoMudar={recarregar}
            />
            <NovoAvulso
              key={`avulso-${consultado}`}
              pacienteId={consultado}
              competencia={competencia}
              receita={receita}
              aoGravar={aoGravar}
              aoMudar={recarregar}
            />
          </>
        ) : (
          <section className={CLASSES_CARTAO}>
            <h3 className={CLASSES_TITULO_CARTAO}>Lançamentos</h3>
            <p className={CLASSES_LINHA_META}>
              Escolha a família e consulte para registrar o contrato, cobranças e recebimentos.
            </p>
          </section>
        )}
      </div>
    </>
  );
}

function ExtratoMesAMes({ receita, nome }: { receita: ReceitaCaso; nome: string }) {
  const meses = extratoPorMes(receita);
  const total = meses.reduce(
    (soma, m) => ({ cobrado: soma.cobrado + m.cobrado, recebido: soma.recebido + m.recebido }),
    { cobrado: 0, recebido: 0 },
  );
  if (meses.length === 0)
    return (
      <p
        data-financeiro="vazio"
        className="m-0 rounded-campo bg-superficie-2 p-sistema-4 text-corpo text-sistema-texto-secundario"
      >
        Nenhuma cobrança nem recebimento registrados para esta família.
      </p>
    );
  return (
    <div className="grid min-w-0 gap-sistema-3">
      <Totais
        itens={[
          { rotulo: 'Total cobrado', valor: formatarCentavos(total.cobrado) },
          { rotulo: 'Total pago', valor: formatarCentavos(total.recebido) },
          {
            rotulo: 'Em aberto',
            valor: formatarCentavos(Math.max(0, total.cobrado - total.recebido)),
            destaque: true,
          },
          { rotulo: 'Meses', valor: String(meses.length) },
        ]}
      />
      <div className="min-w-0 overflow-x-auto">
        <table
          data-financeiro="extrato"
          className="w-full border-collapse text-meta intermediaria:text-corpo"
        >
          <caption className="sr-only">Quanto {nome || 'a família'} pagou, mês a mês</caption>
          <thead>
            <tr className="border-b border-borda text-left text-meta text-sistema-texto-secundario">
              <th scope="col" className="py-sistema-2 pr-sistema-3 font-medium">
                Mês
              </th>
              <th scope="col" className="py-sistema-2 pr-sistema-3 text-right font-medium">
                Cobrado
              </th>
              <th scope="col" className="py-sistema-2 pr-sistema-3 text-right font-medium">
                Pago
              </th>
              <th scope="col" className="py-sistema-2 text-right font-medium">
                Saldo
              </th>
            </tr>
          </thead>
          <tbody>
            {meses.map((m) => (
              <tr key={m.competencia} className="border-b border-borda last:border-b-0">
                <th
                  scope="row"
                  className="py-sistema-2 pr-sistema-3 text-left font-normal first-letter:uppercase"
                >
                  <span className="intermediaria:hidden">{mesCurto(m.competencia)}</span>
                  <span className="hidden intermediaria:inline">{mesLegivel(m.competencia)}</span>
                </th>
                <td className="py-sistema-2 pr-sistema-3 text-right tabular-nums">
                  {formatarCentavos(m.cobrado)}
                </td>
                <td className="py-sistema-2 pr-sistema-3 text-right tabular-nums">
                  {formatarCentavos(m.recebido)}
                </td>
                <td className="py-sistema-2 text-right tabular-nums">
                  {formatarCentavos(m.saldo)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Correção de um lançamento: versão nova com motivo; cancelar é corrigir com a marca. */
function Corrigir({
  rotuloData,
  valorInicial,
  dataInicial,
  canceladoInicial,
  rotuloCancelar,
  aoCorrigir,
  gravando,
}: {
  rotuloData: string;
  valorInicial: number;
  dataInicial: string;
  canceladoInicial: boolean;
  rotuloCancelar: string;
  aoCorrigir: (dados: { valor: number; data: string; cancelado: boolean; motivo: string }) => void;
  gravando: boolean;
}) {
  const [valor, definirValor] = useState(reais(valorInicial));
  const [data, definirData] = useState(dataInicial);
  const [cancelado, definirCancelado] = useState(canceladoInicial);
  const [motivo, definirMotivo] = useState('');
  const [erro, definirErro] = useState('');
  const idCancelar = useId();
  return (
    <details className="mt-sistema-2">
      <summary className="cursor-pointer text-controle text-sistema-acao">Corrigir</summary>
      <form
        noValidate
        className={`${CLASSES_FORM} mt-sistema-3`}
        onSubmit={(evento) => {
          evento.preventDefault();
          const centavos = lerCentavos(valor);
          if (centavos === null)
            return definirErro('Informe o valor em reais, com até dois decimais.');
          if (!data) return definirErro(`Informe ${rotuloData.toLowerCase()}.`);
          if (!motivo.trim()) return definirErro('Diga o motivo da correção.');
          definirErro('');
          aoCorrigir({ valor: centavos, data, cancelado, motivo: motivo.trim() });
        }}
      >
        <Dinheiro rotulo="Valor" valor={valor} aoMudar={definirValor} />
        <Data rotulo={rotuloData} valor={data} aoMudar={definirData} />
        <label htmlFor={idCancelar} className="flex items-center gap-sistema-2 text-corpo">
          <input
            id={idCancelar}
            type="checkbox"
            checked={cancelado}
            onChange={(evento) => definirCancelado(evento.currentTarget.checked)}
            className="size-4 accent-francescato-oliva"
          />
          {rotuloCancelar}
        </label>
        <CampoTexto
          rotulo="Motivo da correção"
          placeholder="A data do recebimento estava incorreta"
          type="text"
          required
          maxLength={2000}
          value={motivo}
          onChange={(evento) => definirMotivo(evento.currentTarget.value)}
        />
        <div>
          <BotaoOcupavel ocupado={gravando} tipo="submit" peso="secundario">
            Gravar correção
          </BotaoOcupavel>
        </div>
        <Recado texto={erro} />
      </form>
    </details>
  );
}

function Cobrancas({
  dados,
  receita,
  contexto,
  pacienteId,
  competencia,
  definirCompetencia,
  carregando,
  aoGravar,
  aoMudar,
}: {
  dados: DadosFamilia;
  /** Sugestões de outro mês a caminho: as do mês anterior não podem ser lançadas no novo. */
  carregando: boolean;
  receita: ServicoReceita;
  contexto: Contexto;
  pacienteId: string;
  competencia: string;
  definirCompetencia: (mes: string) => void;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const atuais = correntes(dados.receita.cobrancas, (l) => l.cobranca_id).sort(
    (a, b) =>
      b.competencia.localeCompare(a.competencia) || a.vencimento.localeCompare(b.vencimento),
  );
  const contrato = contratoVigente(dados.receita.contratos, competencia);
  const pendentes = dados.sugestoes.filter((s) => s.cobranca_id === null);
  return (
    <section className={CLASSES_CARTAO} aria-labelledby="financeiro-cobrancas-titulo">
      <h3 id="financeiro-cobrancas-titulo" className={CLASSES_TITULO_CARTAO}>
        Cobranças
      </h3>
      <div className="grid min-w-0 gap-sistema-3 rounded-campo bg-superficie-2 p-sistema-4">
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-sistema-3">
          <div className="flex flex-wrap items-center">
            <p className="m-0 text-controle text-sistema-texto">
              Cobranças extras sugeridas pelos turnos encerrados
            </p>
            <DicaContextual dica="avulsos" rotulo="Cobranças extras" />
          </div>
          <div className="min-w-0 flex-[0_1_14rem]">
            <Escolha
              rotulo="Mês dos turnos"
              valor={competencia}
              aoMudar={definirCompetencia}
              opcoes={competenciasRecentes(competenciaDe(new Date())).map((c) => ({
                valor: c,
                rotulo: mesLegivel(c),
              }))}
            />
          </div>
        </div>
        {carregando ? (
          <p className={CLASSES_LINHA_META}>Carregando os turnos de {mesLegivel(competencia)}…</p>
        ) : pendentes.length === 0 ? (
          <p className={CLASSES_LINHA_META}>
            Nenhum turno encerrado sem decisão de cobrança em {mesLegivel(competencia)}.
          </p>
        ) : (
          <ul className="m-0 grid min-w-0 list-none gap-sistema-2 p-0">
            {pendentes.map((turno) => (
              <AvulsoDoTurno
                key={turno.turno_id}
                turno={turno}
                pacienteId={pacienteId}
                competencia={competencia}
                valorSugerido={contrato?.valor_turno_avulso_centavos ?? null}
                receita={receita}
                aoGravar={aoGravar}
                aoMudar={aoMudar}
              />
            ))}
          </ul>
        )}
      </div>
      {atuais.length === 0 ? (
        <p className={CLASSES_LINHA_META}>Nenhuma cobrança registrada.</p>
      ) : (
        <ul className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
          {atuais.map((cobranca) => (
            <LinhaCobranca
              key={cobranca.cobranca_id}
              cobranca={cobranca}
              versoes={dados.receita.cobrancas
                .filter((l) => l.cobranca_id === cobranca.cobranca_id)
                .sort((a, b) => a.versao - b.versao)}
              receita={receita}
              contexto={contexto}
              aoGravar={aoGravar}
              aoMudar={aoMudar}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Motivo gravado na correção que marca o turno como não cobrado (FR-110, caderno v2 FIN-04). */
export const MOTIVO_TURNO_NAO_COBRADO = 'Turno não cobrado da família.';

function AvulsoDoTurno({
  turno,
  pacienteId,
  competencia,
  valorSugerido,
  receita,
  aoGravar,
  aoMudar,
}: {
  turno: AvulsoSugerido;
  pacienteId: string;
  competencia: string;
  valorSugerido: number | null;
  receita: ServicoReceita;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const gravacao = useGravacao(aoGravar);
  // "Não cobrar" tem tentativa própria: não reaproveita a chave de um "Lançar avulso" que falhou.
  const naoCobrar = useGravacao(aoGravar);
  const correcao = useRef({ id: crypto.randomUUID(), chave: crypto.randomUUID() });
  // Valor fixado na primeira tentativa: repetir com a mesma chave exige o mesmo conteúdo, mesmo
  // que o contrato mude no meio (revisão independente do PR #314).
  const valorNaoCobrado = useRef<number | null>(null);
  const [valor, definirValor] = useState(reais(valorSugerido));
  const periodo = `${quando(turno.aberto_em)} a ${quando(turno.encerrado_em)}`;
  const ocupado = gravacao.gravando || naoCobrar.gravando;
  const cobranca = (id: string) => ({
    cobranca_id: id,
    paciente_id: pacienteId,
    competencia,
    tipo: 'avulso' as const,
    contrato_id: null,
    origem: { tipo: 'turno' as const, id: turno.turno_id },
    vencimento: diaCivil(turno.encerrado_em),
  });
  // Não há marca própria de "não cobrado": a decisão reaproveita as rotas existentes. O avulso
  // nasce com a origem no turno (que deixa de ficar "a decidir") e é cancelado em seguida com
  // motivo; cancelado não soma no extrato. Repetir reaproveita as duas chaves.
  const marcarNaoCobrado = () =>
    void naoCobrar.gravar(
      async (id, chave) => {
        valorNaoCobrado.current ??= valorSugerido ?? 1;
        const valorFixo = valorNaoCobrado.current;
        await receita.registrarCobranca(
          {
            ...cobranca(id),
            descricao: 'Turno não cobrado',
            valor_centavos: valorFixo,
          },
          chave,
        );
        try {
          await receita.retificarCobranca(
            {
              cobranca_id: id,
              retificacao_id: correcao.current.id,
              descricao: 'Turno não cobrado',
              valor_centavos: valorFixo,
              vencimento: diaCivil(turno.encerrado_em),
              cancelada: true,
              motivo: MOTIVO_TURNO_NAO_COBRADO,
            },
            correcao.current.chave,
          );
        } catch {
          throw new FalhaParcial(
            'O turno ficou registrado, mas a marca de não cobrado não foi confirmada. Toque em "Não cobrar" de novo para concluir. Se este turno sumir da lista, abra o avulso "Turno não cobrado" em Cobranças › Corrigir e marque "Cancelar esta cobrança".',
          );
        }
        correcao.current = { id: crypto.randomUUID(), chave: crypto.randomUUID() };
        valorNaoCobrado.current = null;
      },
      {
        sucesso: 'Turno marcado como não cobrado.',
        conflito: 'Este turno já teve a cobrança decidida ou não pertence a esta família.',
      },
      aoMudar,
    );
  return (
    <li className="grid min-w-0 gap-sistema-2 rounded-campo border border-borda bg-superficie p-sistema-3">
      <p className={CLASSES_LINHA_TEXTO}>
        Turno {turno.periodo ? `${turno.periodo}, ` : ''}
        {periodo}
      </p>
      <form
        noValidate
        className={`${CLASSES_FORM} flex flex-wrap items-end`}
        onSubmit={(evento) => {
          evento.preventDefault();
          if (ocupado) return;
          const centavos = lerCentavos(valor);
          if (centavos === null) {
            gravacao.definirAviso('Informe o valor do avulso em reais.');
            return;
          }
          void gravacao.gravar(
            (id, chave) =>
              receita.registrarCobranca(
                { ...cobranca(id), descricao: null, valor_centavos: centavos },
                chave,
              ),
            {
              sucesso: 'Avulso lançado.',
              conflito: 'Este turno já virou cobrança ou não pertence a esta família.',
            },
            aoMudar,
          );
        }}
      >
        <div className="min-w-0 flex-[1_1_9rem]">
          <Dinheiro rotulo="Valor do avulso" valor={valor} aoMudar={definirValor} />
        </div>
        <BotaoOcupavel ocupado={gravacao.gravando} tipo="submit" peso="principal">
          Lançar avulso
        </BotaoOcupavel>
        <BotaoOcupavel
          ocupado={naoCobrar.gravando}
          peso="secundario"
          aoAtivar={() => {
            if (!ocupado) marcarNaoCobrado();
          }}
        >
          Não cobrar
        </BotaoOcupavel>
      </form>
      <Recado texto={naoCobrar.aviso || gravacao.aviso} />
    </li>
  );
}

function LinhaCobranca({
  cobranca,
  versoes,
  receita,
  contexto,
  aoGravar,
  aoMudar,
}: {
  cobranca: CobrancaVersao;
  versoes: CobrancaVersao[];
  receita: ServicoReceita;
  contexto: Contexto;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const gravacao = useGravacao(aoGravar);
  const titulo = `${cobranca.tipo === 'mensalidade' ? 'Mensalidade' : 'Avulso'} · ${mesLegivel(cobranca.competencia)}`;
  return (
    <Linha
      destaque={<span className="first-letter:uppercase">{titulo}</span>}
      marca={
        cobranca.cancelada ? (
          <MarcaEstado tom="suave">Cancelada</MarcaEstado>
        ) : cobranca.versao > 1 ? (
          <MarcaEstado tom="contorno">Corrigida</MarcaEstado>
        ) : undefined
      }
    >
      <Pares
        pares={[
          ['Valor', formatarCentavos(cobranca.valor_centavos)],
          ['Vencimento', diaLegivel(cobranca.vencimento)],
          [
            'Origem',
            cobranca.origem
              ? 'Turno encerrado'
              : cobranca.tipo === 'mensalidade'
                ? 'Contrato'
                : 'Lançamento manual',
          ],
        ]}
      />
      {cobranca.descricao ? <p className={CLASSES_LINHA_TEXTO}>{cobranca.descricao}</p> : null}
      <p className={CLASSES_LINHA_META}>Por {autoria(contexto, cobranca)}</p>
      <Historico
        versoes={versoes}
        contexto={contexto}
        resumo={(i) => {
          const v = versoes[i];
          return v
            ? `${formatarCentavos(v.valor_centavos)}${v.cancelada ? ', cancelada' : ''}`
            : '';
        }}
      />
      <Corrigir
        rotuloData="Vencimento"
        valorInicial={cobranca.valor_centavos}
        dataInicial={cobranca.vencimento}
        canceladoInicial={cobranca.cancelada}
        rotuloCancelar="Cancelar esta cobrança"
        gravando={gravacao.gravando}
        aoCorrigir={(d) =>
          void gravacao.gravar(
            (id, chave) =>
              receita.retificarCobranca(
                {
                  cobranca_id: cobranca.cobranca_id,
                  retificacao_id: id,
                  descricao: cobranca.descricao,
                  valor_centavos: d.valor,
                  vencimento: d.data,
                  cancelada: d.cancelado,
                  motivo: d.motivo,
                },
                chave,
              ),
            {
              sucesso: 'Correção gravada.',
              conflito: 'Esta cobrança mudou antes da correção. Consulte de novo.',
            },
            aoMudar,
          )
        }
      />
      <Recado texto={gravacao.aviso} />
    </Linha>
  );
}

function Recebimentos({
  dados,
  receita,
  contexto,
  aoGravar,
  aoMudar,
}: {
  dados: ReceitaCaso;
  receita: ServicoReceita;
  contexto: Contexto;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const atuais = correntes(dados.recebimentos, (l) => l.recebimento_id).sort((a, b) =>
    b.data.localeCompare(a.data),
  );
  return (
    <section className={CLASSES_CARTAO} aria-labelledby="financeiro-recebimentos-titulo">
      <h3 id="financeiro-recebimentos-titulo" className={CLASSES_TITULO_CARTAO}>
        Recebimentos
      </h3>
      {atuais.length === 0 ? (
        <p className={CLASSES_LINHA_META}>Nenhum recebimento registrado.</p>
      ) : (
        <ul className="m-0 grid min-w-0 list-none gap-sistema-3 p-0">
          {atuais.map((r) => (
            <LinhaRecebimento
              key={r.recebimento_id}
              recebimento={r}
              versoes={dados.recebimentos
                .filter((l) => l.recebimento_id === r.recebimento_id)
                .sort((a, b) => a.versao - b.versao)}
              receita={receita}
              contexto={contexto}
              aoGravar={aoGravar}
              aoMudar={aoMudar}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function LinhaRecebimento({
  recebimento,
  versoes,
  receita,
  contexto,
  aoGravar,
  aoMudar,
}: {
  recebimento: RecebimentoVersao;
  versoes: RecebimentoVersao[];
  receita: ServicoReceita;
  contexto: Contexto;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const gravacao = useGravacao(aoGravar);
  return (
    <Linha
      destaque={`${formatarCentavos(recebimento.valor_centavos)} · ${FORMAS[recebimento.forma]}`}
      marca={
        recebimento.cancelado ? (
          <MarcaEstado tom="suave">Cancelado</MarcaEstado>
        ) : recebimento.versao > 1 ? (
          <MarcaEstado tom="contorno">Corrigido</MarcaEstado>
        ) : undefined
      }
    >
      <Pares
        pares={[
          ['Data', diaLegivel(recebimento.data)],
          ['Referência', recebimento.referencia ?? 'Sem referência'],
        ]}
      />
      <p className={CLASSES_LINHA_META}>Por {autoria(contexto, recebimento)}</p>
      <Historico
        versoes={versoes}
        contexto={contexto}
        resumo={(i) => {
          const v = versoes[i];
          return v
            ? `${formatarCentavos(v.valor_centavos)} em ${diaLegivel(v.data)}${v.cancelado ? ', cancelado' : ''}`
            : '';
        }}
      />
      <Corrigir
        rotuloData="Data do recebimento"
        valorInicial={recebimento.valor_centavos}
        dataInicial={recebimento.data}
        canceladoInicial={recebimento.cancelado}
        rotuloCancelar="Cancelar este recebimento"
        gravando={gravacao.gravando}
        aoCorrigir={(d) =>
          void gravacao.gravar(
            (id, chave) =>
              receita.retificarRecebimento(
                {
                  recebimento_id: recebimento.recebimento_id,
                  retificacao_id: id,
                  cobranca_id: recebimento.cobranca_id,
                  valor_centavos: d.valor,
                  data: d.data,
                  forma: recebimento.forma,
                  referencia: recebimento.referencia,
                  cancelado: d.cancelado,
                  motivo: d.motivo,
                },
                chave,
              ),
            {
              sucesso: 'Correção gravada.',
              conflito: 'Este recebimento mudou antes da correção. Consulte de novo.',
            },
            aoMudar,
          )
        }
      />
      <Recado texto={gravacao.aviso} />
    </Linha>
  );
}

function ContratoFamilia({
  contratos,
  pacienteId,
  receita,
  contexto,
  aoGravar,
  aoMudar,
}: {
  contratos: ContratoFamiliaVersao[];
  pacienteId: string;
  receita: ServicoReceita;
  contexto: Contexto;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const atuais = correntes(contratos, (l) => l.contrato_id).sort((a, b) =>
    b.vigencia_inicio.localeCompare(a.vigencia_inicio),
  );
  const atual = atuais[0] ?? null;
  const gravacao = useGravacao(aoGravar);
  const [mensal, definirMensal] = useState(reais(atual?.valor_mensal_centavos ?? null));
  const [avulso, definirAvulso] = useState(reais(atual?.valor_turno_avulso_centavos ?? null));
  const [inicio, definirInicio] = useState(atual?.vigencia_inicio ?? '');
  const [fim, definirFim] = useState(atual?.vigencia_fim ?? '');
  const [dia, definirDia] = useState(String(atual?.dia_vencimento ?? 10));
  const [motivo, definirMotivo] = useState('');
  // Reajuste ou renovação é contrato novo: o atual é encerrado (fim da vigência) e o novo
  // começa depois. Corrigir é só para erro de lançamento do contrato atual.
  const [modo, definirModo] = useState<'corrigir' | 'novo'>(atual ? 'corrigir' : 'novo');
  const retificando = atual !== null && modo === 'corrigir';
  const trocarModo = (novo: string) => {
    const escolhido = novo === 'novo' ? 'novo' : 'corrigir';
    definirModo(escolhido);
    gravacao.definirAviso('');
    if (escolhido === 'novo') {
      definirMensal('');
      definirAvulso(reais(atual?.valor_turno_avulso_centavos ?? null));
      definirInicio(atual?.vigencia_fim ? diaSeguinte(atual.vigencia_fim) : '');
      definirFim('');
    } else if (atual) {
      definirMensal(reais(atual.valor_mensal_centavos));
      definirAvulso(reais(atual.valor_turno_avulso_centavos));
      definirInicio(atual.vigencia_inicio);
      definirFim(atual.vigencia_fim ?? '');
      definirDia(String(atual.dia_vencimento));
    }
  };
  return (
    <section className={CLASSES_CARTAO} aria-labelledby="financeiro-contrato-titulo">
      <h3 id="financeiro-contrato-titulo" className={CLASSES_TITULO_CARTAO}>
        Contrato
      </h3>
      {atual ? (
        <>
          <Pares
            pares={[
              ['Mensalidade', formatarCentavos(atual.valor_mensal_centavos)],
              [
                'Turno avulso',
                atual.valor_turno_avulso_centavos
                  ? formatarCentavos(atual.valor_turno_avulso_centavos)
                  : 'Sem valor combinado',
              ],
              [
                'Vigência',
                `${diaLegivel(atual.vigencia_inicio)} a ${atual.vigencia_fim ? diaLegivel(atual.vigencia_fim) : 'sem fim'}`,
              ],
              ['Vencimento', `Todo dia ${String(atual.dia_vencimento)}`],
            ]}
          />
          <p className={CLASSES_LINHA_META}>Por {autoria(contexto, atual)}</p>
          <Historico
            versoes={contratos
              .filter((l) => l.contrato_id === atual.contrato_id)
              .sort((a, b) => a.versao - b.versao)}
            contexto={contexto}
            resumo={(i) => {
              const v = contratos
                .filter((l) => l.contrato_id === atual.contrato_id)
                .sort((a, b) => a.versao - b.versao)[i];
              return v ? `${formatarCentavos(v.valor_mensal_centavos)} por mês` : '';
            }}
          />
        </>
      ) : (
        <p className={CLASSES_LINHA_META}>Nenhum contrato registrado para esta família.</p>
      )}
      <form
        noValidate
        className={CLASSES_FORM}
        onSubmit={(evento) => {
          evento.preventDefault();
          const valorMensal = lerCentavos(mensal);
          const valorAvulso = avulso.trim() ? lerCentavos(avulso) : null;
          const diaVencimento = Number(dia);
          if (valorMensal === null) return gravacao.definirAviso('Informe a mensalidade em reais.');
          if (avulso.trim() && valorAvulso === null)
            return gravacao.definirAviso(
              'Informe o valor do turno avulso em reais, ou deixe em branco.',
            );
          if (!inicio) return gravacao.definirAviso('Informe o início da vigência.');
          if (fim && fim < inicio)
            return gravacao.definirAviso('O fim da vigência não pode vir antes do início.');
          if (retificando && !motivo.trim())
            return gravacao.definirAviso('Diga o motivo da correção.');
          const campos = {
            valor_mensal_centavos: valorMensal,
            valor_turno_avulso_centavos: valorAvulso,
            vigencia_inicio: inicio,
            vigencia_fim: fim || null,
            dia_vencimento: diaVencimento,
          };
          void gravacao.gravar(
            (id, chave) =>
              atual && retificando
                ? receita.retificarContrato(
                    {
                      contrato_id: atual.contrato_id,
                      retificacao_id: id,
                      ...campos,
                      motivo: motivo.trim(),
                    },
                    chave,
                  )
                : receita.registrarContrato(
                    { contrato_id: id, paciente_id: pacienteId, ...campos },
                    chave,
                  ),
            {
              sucesso: retificando ? 'Contrato corrigido.' : 'Contrato registrado.',
              conflito: retificando
                ? 'A correção deixaria uma mensalidade já lançada fora da vigência, ou o período cruza outro contrato. Para reajustar, encerre este contrato e registre um novo.'
                : 'Já existe contrato desta família vigente nesse período. Encerre o atual (fim da vigência) antes.',
            },
            aoMudar,
          );
        }}
      >
        {atual ? (
          <Escolha
            rotulo="O que fazer"
            valor={modo}
            aoMudar={trocarModo}
            opcoes={[
              { valor: 'corrigir', rotulo: 'Corrigir o contrato atual' },
              { valor: 'novo', rotulo: 'Registrar novo contrato (reajuste ou renovação)' },
            ]}
          />
        ) : (
          <p className="m-0 text-controle text-sistema-texto">Registrar o contrato</p>
        )}
        <Dinheiro rotulo="Mensalidade" valor={mensal} aoMudar={definirMensal} />
        <Dinheiro
          rotulo="Valor do turno avulso (opcional)"
          valor={avulso}
          aoMudar={definirAvulso}
          opcional
        />
        <Data rotulo="Início da vigência" valor={inicio} aoMudar={definirInicio} />
        <CampoData
          id={useId()}
          rotulo="Fim da vigência (opcional)"
          placeholder="ex.: dd/mm/aaaa"
          value={fim}
          aoAlterar={definirFim}
          classeEnvelope="mb-0 min-w-0"
        />
        <Escolha
          rotulo="Dia do vencimento"
          valor={dia}
          aoMudar={definirDia}
          opcoes={Array.from({ length: 28 }, (_, i) => ({
            valor: String(i + 1),
            rotulo: `Dia ${String(i + 1)}`,
          }))}
        />
        {retificando ? (
          <CampoTexto
            rotulo="Motivo da correção"
            placeholder="O vencimento correto é dia 10"
            type="text"
            required
            maxLength={2000}
            value={motivo}
            onChange={(evento) => definirMotivo(evento.currentTarget.value)}
          />
        ) : null}
        <div>
          <BotaoOcupavel ocupado={gravacao.gravando} tipo="submit" peso="principal">
            {retificando ? 'Gravar correção do contrato' : 'Registrar contrato'}
          </BotaoOcupavel>
        </div>
        <Recado texto={gravacao.aviso} />
      </form>
    </section>
  );
}

function NovoRecebimento({
  dados,
  pacienteId,
  receita,
  aoGravar,
  aoMudar,
}: {
  dados: ReceitaCaso;
  pacienteId: string;
  receita: ServicoReceita;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const gravacao = useGravacao(aoGravar);
  const [valor, definirValor] = useState('');
  const [data, definirData] = useState('');
  const [forma, definirForma] = useState<(typeof FORMAS_RECEBIMENTO)[number]>('pix');
  const [referencia, definirReferencia] = useState('');
  const [cobranca, definirCobranca] = useState('');
  const abertas = correntes(dados.cobrancas, (l) => l.cobranca_id)
    .filter((c) => !c.cancelada)
    .sort((a, b) => b.competencia.localeCompare(a.competencia));
  return (
    <form
      noValidate
      className={`m-0 max-w-none ${CLASSES_CARTAO}`}
      onSubmit={(evento) => {
        evento.preventDefault();
        const centavos = lerCentavos(valor);
        if (centavos === null) return gravacao.definirAviso('Informe o valor recebido em reais.');
        if (!data) return gravacao.definirAviso('Informe a data do recebimento.');
        void gravacao.gravar(
          (id, chave) =>
            receita.registrarRecebimento(
              {
                recebimento_id: id,
                paciente_id: pacienteId,
                cobranca_id: cobranca || null,
                valor_centavos: centavos,
                data,
                forma,
                referencia: referencia.trim() || null,
              },
              chave,
            ),
          {
            sucesso: 'Recebimento registrado.',
            conflito: 'A cobrança escolhida não é desta família.',
          },
          (mensagem) => {
            definirValor('');
            definirReferencia('');
            aoMudar(mensagem);
          },
        );
      }}
    >
      <h3 className={CLASSES_TITULO_CARTAO}>Registrar recebimento</h3>
      <Dinheiro rotulo="Valor recebido" valor={valor} aoMudar={definirValor} />
      <Data rotulo="Data do recebimento" valor={data} aoMudar={definirData} />
      <Escolha
        rotulo="Forma"
        valor={forma}
        aoMudar={(v) => definirForma(v as (typeof FORMAS_RECEBIMENTO)[number])}
        opcoes={FORMAS_RECEBIMENTO.map((f) => ({ valor: f, rotulo: FORMAS[f] }))}
      />
      <Escolha
        rotulo="Cobrança paga (opcional)"
        valor={cobranca}
        aoMudar={definirCobranca}
        opcoes={[
          { valor: '', rotulo: 'Sem cobrança específica' },
          ...abertas.map((c) => ({
            valor: c.cobranca_id,
            rotulo: `${c.tipo === 'mensalidade' ? 'Mensalidade' : 'Avulso'} de ${mesLegivel(c.competencia)} · ${formatarCentavos(c.valor_centavos)}`,
          })),
        ]}
      />
      <CampoTexto
        rotulo="Referência (opcional)"
        placeholder="PIX de 05/12/2026"
        dica="Só o que identifica o pagamento. Nada de saúde ou do cuidado."
        type="text"
        maxLength={300}
        value={referencia}
        onChange={(evento) => definirReferencia(evento.currentTarget.value)}
      />
      <div>
        <BotaoOcupavel ocupado={gravacao.gravando} tipo="submit" peso="principal">
          Registrar recebimento
        </BotaoOcupavel>
      </div>
      <Recado texto={gravacao.aviso} />
    </form>
  );
}

function NovoAvulso({
  pacienteId,
  competencia,
  receita,
  aoGravar,
  aoMudar,
}: {
  pacienteId: string;
  competencia: string;
  receita: ServicoReceita;
  aoGravar: (gravando: boolean) => void;
  aoMudar: (mensagem?: string) => void;
}) {
  const gravacao = useGravacao(aoGravar);
  const [mes, definirMes] = useState(competencia);
  const [valor, definirValor] = useState('');
  const [vencimento, definirVencimento] = useState('');
  const [descricao, definirDescricao] = useState('');
  return (
    <form
      noValidate
      className={`m-0 max-w-none ${CLASSES_CARTAO}`}
      onSubmit={(evento) => {
        evento.preventDefault();
        const centavos = lerCentavos(valor);
        if (centavos === null) return gravacao.definirAviso('Informe o valor em reais.');
        if (!vencimento) return gravacao.definirAviso('Informe o vencimento.');
        if (!descricao.trim())
          return gravacao.definirAviso('Descreva o avulso (por exemplo, sessão extra).');
        void gravacao.gravar(
          (id, chave) =>
            receita.registrarCobranca(
              {
                cobranca_id: id,
                paciente_id: pacienteId,
                competencia: mes,
                tipo: 'avulso',
                contrato_id: null,
                origem: null,
                descricao: descricao.trim(),
                valor_centavos: centavos,
                vencimento,
              },
              chave,
            ),
          {
            sucesso: 'Avulso lançado.',
            conflito: 'Este avulso não pôde ser lançado. Consulte de novo.',
          },
          (mensagem) => {
            definirValor('');
            definirDescricao('');
            aoMudar(mensagem);
          },
        );
      }}
    >
      <h3 className={CLASSES_TITULO_CARTAO}>Cobrança avulsa</h3>
      <p className={CLASSES_LINHA_META}>Sessão extra ou outro avulso sem turno registrado.</p>
      <Escolha
        rotulo="Mês da cobrança"
        valor={mes}
        aoMudar={definirMes}
        opcoes={competenciasRecentes(competenciaDe(new Date())).map((c) => ({
          valor: c,
          rotulo: mesLegivel(c),
        }))}
      />
      <CampoTexto
        rotulo="Descrição"
        placeholder="Turno extra de sábado"
        dica="Por exemplo, sessão extra. Nada de saúde ou do cuidado."
        type="text"
        required
        maxLength={300}
        value={descricao}
        onChange={(evento) => definirDescricao(evento.currentTarget.value)}
      />
      <Dinheiro rotulo="Valor" valor={valor} aoMudar={definirValor} />
      <Data rotulo="Vencimento" valor={vencimento} aoMudar={definirVencimento} />
      <div>
        <BotaoOcupavel ocupado={gravacao.gravando} tipo="submit" peso="secundario">
          Lançar avulso
        </BotaoOcupavel>
      </div>
      <Recado texto={gravacao.aviso} />
    </form>
  );
}
