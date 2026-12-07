import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { ChevronRight, FileText, Send, Sparkles } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type ComandoRelatorioMensal,
  type LembreteRelatorioMensal,
  LIMITE_TEXTO_RELATORIO,
  type ListaRelatorioMensal,
  type RelatorioMensalEquipe as Relatorio,
  type RelatorioMensalFamilia as RelatorioPublicado,
} from '../packages/contracts/src/relatorio-mensal.js';
import { FalhaApi } from './api.js';
import { hashFicha } from './ficha-paciente.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { EstadoErro } from './componentes/ui/estado-erro.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import './estilos/relatorio-mensal.css';

/** J11 · FR-109. A equipe vê rascunho, revisão e publicação; a família, só o publicado. */

export type ServicoRelatorioMensal = {
  listar(pacienteId: string, sinal: AbortSignal): Promise<ListaRelatorioMensal>;
  gravar(pacienteId: string, comando: ComandoRelatorioMensal, sinal: AbortSignal): Promise<unknown>;
};

export type ServicoRelatorioMensalFamilia = {
  listar(pacienteId: string, sinal: AbortSignal): Promise<RelatorioPublicado[]>;
};

const meses = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const dataHora = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export function nomeDoMes(competencia: string): string {
  return `${meses[Number(competencia.slice(5, 7)) - 1]} de ${competencia.slice(0, 4)}`;
}

function mesesRecentes(atual: string, quantidade = 6): string[] {
  const ano = Number(atual.slice(0, 4));
  const mes = Number(atual.slice(5, 7)) - 1;
  return Array.from({ length: quantidade }, (_, i) => {
    const data = new Date(Date.UTC(ano, mes - i, 1));
    return data.toISOString().slice(0, 10);
  });
}

const rotulosEstado: Record<Relatorio['estado'], string> = {
  rascunho: 'Rascunho',
  revisado: 'Revisado, ainda não publicado',
  publicado: 'Publicado no Portal',
};

function origemDoTexto(relatorio: Relatorio): string {
  const itens = relatorio.itens ?? 0;
  const base = `${itens} ${itens === 1 ? 'item publicado' : 'itens publicados'} à família no mês`;
  return relatorio.origem === 'ia'
    ? `Rascunho escrito por IA a partir de ${base}.`
    : `Rascunho compilado a partir de ${base}.`;
}

function tipoDeFalha(erro: unknown): 'acesso' | 'desligado' | 'erro' {
  if (erro instanceof FalhaApi && erro.status === 404) return 'desligado';
  return erro instanceof FalhaApi && [401, 403].includes(erro.status) ? 'acesso' : 'erro';
}

export function RelatorioMensalEquipe({
  pacienteId,
  servico,
  alteracaoPendente,
}: {
  pacienteId: string;
  servico: ServicoRelatorioMensal;
  alteracaoPendente?: (pendente: boolean) => void;
}) {
  const titulo = useId();
  const campoMes = useId();
  const campoTexto = useId();
  const [lista, definirLista] = useState<ListaRelatorioMensal | undefined>();
  const [falha, definirFalha] = useState<'acesso' | 'desligado' | 'erro' | undefined>();
  const [mes, definirMes] = useState<string | undefined>();
  const [texto, definirTexto] = useState('');
  const [ocupada, definirOcupada] = useState<ComandoRelatorioMensal['acao'] | undefined>();
  const [aviso, avisar] = useState('');
  const [reler, definirReleitura] = useState(0);
  const operacao = useRef<AbortController | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A contagem aciona uma nova consulta.
  useEffect(() => {
    const controle = new AbortController();
    definirFalha(undefined);
    servico.listar(pacienteId, controle.signal).then(
      (dados) => {
        if (controle.signal.aborted) return;
        definirLista(dados);
        // A referência do servidor usa o mesmo fuso do lembrete.
        definirMes((atual) => atual ?? mesesRecentes(dados.competencia_atual, 2)[1]);
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        definirLista(undefined);
        definirFalha(tipoDeFalha(erro));
      },
    );
    return () => {
      controle.abort();
      operacao.current?.abort();
    };
  }, [servico, pacienteId, reler]);

  const atual = lista?.relatorios.find((r) => r.competencia === mes);
  // biome-ignore lint/correctness/useExhaustiveDependencies: O texto acompanha a versão vigente.
  useEffect(() => {
    definirTexto(atual?.texto ?? '');
  }, [atual?.relatorio_id, atual?.versao]);

  const alterado = Boolean(atual) && texto.trim() !== (atual?.texto ?? '').trim();
  useEffect(() => {
    alteracaoPendente?.(alterado);
  }, [alterado, alteracaoPendente]);

  const opcoesMes = useMemo(() => {
    if (!lista) return [];
    const recentes = mesesRecentes(lista.competencia_atual);
    const existentes = lista.relatorios.map((r) => r.competencia);
    return [...new Set([...recentes, ...existentes])].sort().reverse();
  }, [lista]);

  async function gravar(comando: ComandoRelatorioMensal) {
    if (operacao.current) return;
    const controle = new AbortController();
    operacao.current = controle;
    definirOcupada(comando.acao);
    avisar('');
    try {
      await servico.gravar(pacienteId, comando, controle.signal);
      if (controle.signal.aborted) return;
      avisar(
        comando.acao === 'gerar'
          ? 'Rascunho pronto. Revise o texto antes de publicar.'
          : comando.acao === 'revisar'
            ? 'Revisão salva. Agora você pode publicar.'
            : 'Relatório publicado. A família recebe o aviso no Portal.',
      );
    } catch (erro) {
      if (controle.signal.aborted) return;
      avisar(
        erro instanceof FalhaApi && [409].includes(erro.status)
          ? 'O relatório mudou em outra sessão. Confira a versão atual antes de continuar.'
          : 'Não foi possível confirmar a alteração. Confira o relatório antes de tentar de novo.',
      );
    } finally {
      operacao.current = null;
      if (!controle.signal.aborted) {
        definirOcupada(undefined);
        definirReleitura((valor) => valor + 1);
      }
    }
  }

  const pode = lista?.pode_gerar === true;
  const textoValido = texto.trim().length > 0 && texto.length <= LIMITE_TEXTO_RELATORIO;

  return (
    <section
      className="francescato-painel relatorio-mensal grid gap-sistema-4 [--francescato-recuo:var(--espaco-4)] lateral:[--francescato-recuo:var(--espaco-5)]"
      aria-labelledby={titulo}
      aria-busy={!lista && !falha}
    >
      <header className="francescato-painel-cabecalho grid gap-sistema-1">
        <h3 id={titulo}>
          <FileText size={18} aria-hidden="true" /> Relatório à família
        </h3>
        <p className="text-corpo text-sistema-texto-secundario">
          O rascunho resume só o que já foi publicado à família no mês. O case manager revisa, edita
          e publica; a família recebe um aviso no Portal.
        </p>
      </header>

      {!lista && !falha ? <output>Consultando relatórios…</output> : null}
      {falha === 'acesso' ? (
        <EstadoVazio
          titulo="Relatório disponível para o case manager do caso"
          texto="Só o case manager responsável, ou quem o substitui, prepara e publica o relatório à família."
        />
      ) : null}
      {falha === 'desligado' ? (
        <EstadoVazio
          titulo="O relatório à família ainda não está ativo"
          texto="A Administradora liga o recurso em Configuração quando ele for liberado."
        />
      ) : null}
      {falha === 'erro' ? (
        <EstadoErro
          titulo="Não foi possível consultar os relatórios."
          acao={<Botao aoAtivar={() => definirReleitura((v) => v + 1)}>Tentar novamente</Botao>}
        />
      ) : null}

      {lista && mes ? (
        <>
          <div className="flex flex-wrap items-end gap-sistema-3">
            <SelecaoSimples
              id={campoMes}
              rotulo="Mês do relatório"
              value={mes}
              classeEnvelope="mb-0"
              className="min-w-52"
              disabled={Boolean(ocupada) || alterado}
              onChange={(evento) => {
                definirMes(evento.currentTarget.value);
                avisar('');
              }}
            >
              {opcoesMes.map((opcao) => {
                const relatorio = lista.relatorios.find((r) => r.competencia === opcao);
                return (
                  <option key={opcao} value={opcao}>
                    {nomeDoMes(opcao)}
                    {relatorio ? ` · ${rotulosEstado[relatorio.estado].toLowerCase()}` : ''}
                  </option>
                );
              })}
            </SelecaoSimples>
            {pode && atual?.estado !== 'publicado' ? (
              <Botao
                peso={atual ? 'discreto' : 'principal'}
                salvando={ocupada === 'gerar'}
                aria-disabled={Boolean(ocupada) || alterado}
                aoAtivar={() =>
                  void gravar({ acao: 'gerar', competencia: mes, versao: atual?.versao ?? 0 })
                }
              >
                <Sparkles size={16} aria-hidden="true" />
                {atual ? 'Gerar novo rascunho' : 'Gerar rascunho'}
              </Botao>
            ) : null}
          </div>

          {mes === lista.competencia_atual ? (
            <p className="m-0 rounded-campo bg-superficie-2 p-sistema-3 text-corpo font-semibold">
              O mês de {nomeDoMes(mes)} ainda está em andamento. Você pode escolher o mês anterior.
            </p>
          ) : null}
          {atual?.itens === 0 && atual.estado !== 'publicado' ? (
            <p className="m-0 rounded-campo bg-superficie-2 p-sistema-3 text-corpo font-semibold">
              Nenhum registro foi compartilhado com a família neste mês. Confira o mês antes de
              publicar.
            </p>
          ) : null}
          {!atual ? (
            <EstadoVazio
              titulo={`Ainda não há relatório de ${nomeDoMes(mes)}`}
              texto={
                pode
                  ? 'Gere o rascunho: ele usa só evoluções, atendimentos e recados já publicados à família neste mês.'
                  : 'O case manager do caso ainda não preparou este relatório.'
              }
            />
          ) : (
            <article
              key={`${atual.relatorio_id}:${atual.versao}`}
              className="relatorio-mensal-cartao grid gap-sistema-3"
            >
              <div className="flex flex-wrap items-center gap-sistema-2">
                <MarcaEstado
                  tom="suave"
                  className={
                    atual.estado === 'publicado'
                      ? 'bg-sistema-fundo-sucesso text-sistema-sucesso'
                      : undefined
                  }
                >
                  {rotulosEstado[atual.estado]}
                </MarcaEstado>
                <p className="text-corpo text-sistema-texto-secundario">{origemDoTexto(atual)}</p>
              </div>
              {pode ? (
                <AreaTexto
                  id={campoTexto}
                  rotulo={`Texto do relatório de ${nomeDoMes(atual.competencia)}`}
                  placeholder="Neste mês, ela caminhou com mais autonomia."
                  dica={
                    atual.estado === 'publicado'
                      ? 'Publicado. Ao salvar uma edição, o relatório sai do Portal até ser publicado de novo.'
                      : `Confira cada frase com os registros do mês. Até ${LIMITE_TEXTO_RELATORIO} caracteres.`
                  }
                  linhas={12}
                  maxLength={LIMITE_TEXTO_RELATORIO}
                  value={texto}
                  disabled={Boolean(ocupada)}
                  onChange={(evento) => definirTexto(evento.currentTarget.value)}
                />
              ) : (
                <div className="relatorio-mensal-texto">{atual.texto}</div>
              )}
              {pode ? (
                <div className="flex flex-wrap items-center gap-sistema-2">
                  <Botao
                    peso={atual.estado === 'revisado' && !alterado ? 'discreto' : 'principal'}
                    salvando={ocupada === 'revisar'}
                    aria-disabled={
                      Boolean(ocupada) ||
                      !textoValido ||
                      (atual.estado === 'revisado' && !alterado) ||
                      (atual.estado === 'publicado' && !alterado)
                    }
                    aoAtivar={() =>
                      void gravar({
                        acao: 'revisar',
                        competencia: atual.competencia,
                        versao: atual.versao,
                        texto,
                      })
                    }
                  >
                    {atual.estado === 'rascunho' ? 'Marcar como revisado' : 'Salvar revisão'}
                  </Botao>
                  {atual.estado === 'rascunho' ? (
                    <DicaContextual dica="revisarRelatorio" rotulo="Marcar como revisado" />
                  ) : null}
                  {atual.estado === 'revisado' && !alterado ? (
                    <Botao
                      peso="principal"
                      salvando={ocupada === 'publicar'}
                      aria-disabled={Boolean(ocupada)}
                      aoAtivar={() =>
                        void gravar({
                          acao: 'publicar',
                          competencia: atual.competencia,
                          versao: atual.versao,
                        })
                      }
                    >
                      <Send size={16} aria-hidden="true" /> Publicar para a família
                    </Botao>
                  ) : null}
                  {atual.estado !== 'revisado' || alterado ? (
                    <p className="text-corpo text-sistema-texto-secundario">
                      {atual.estado === 'publicado' && !alterado
                        ? `Publicado em ${dataHora.format(new Date(atual.atualizado_em))}.`
                        : 'A publicação fica disponível depois da revisão.'}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </article>
          )}
        </>
      ) : null}
      {aviso ? <output className="relatorio-mensal-aviso">{aviso}</output> : null}
    </section>
  );
}

export function RelatorioMensalFamilia({
  pacienteId,
  servico,
  aoPerderAcesso,
}: {
  pacienteId: string;
  servico: ServicoRelatorioMensalFamilia;
  aoPerderAcesso?: (erro: unknown) => void;
}) {
  const titulo = useId();
  const [relatorios, definirRelatorios] = useState<RelatorioPublicado[] | undefined>();
  const [falhou, definirFalha] = useState(false);
  const [aberto, definirAberto] = useState<string | undefined>();
  const [reler, definirReleitura] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A contagem aciona uma nova consulta.
  useEffect(() => {
    const controle = new AbortController();
    definirFalha(false);
    servico.listar(pacienteId, controle.signal).then(
      (dados) => {
        if (controle.signal.aborted) return;
        definirRelatorios(dados);
        definirAberto((atual) => atual ?? dados[0]?.relatorio_id);
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        if (erro instanceof FalhaApi && erro.status === 404) {
          // Recurso desligado: para a família é o mesmo que ainda não haver relatório.
          definirRelatorios([]);
          return;
        }
        if (erro instanceof FalhaApi && [401, 403].includes(erro.status)) aoPerderAcesso?.(erro);
        definirRelatorios(undefined);
        definirFalha(true);
      },
    );
    return () => controle.abort();
  }, [servico, pacienteId, reler]);

  return (
    <section
      className="francescato-painel relatorio-mensal grid gap-sistema-4 [--francescato-recuo:var(--espaco-4)] lateral:[--francescato-recuo:var(--espaco-5)]"
      aria-labelledby={titulo}
      aria-busy={!relatorios && !falhou}
    >
      <header className="francescato-painel-cabecalho grid gap-sistema-1">
        <h3 id={titulo}>
          <FileText size={18} aria-hidden="true" /> Relatório do mês
        </h3>
        <p className="text-corpo text-sistema-texto-secundario">
          Um resumo do mês preparado e revisado pelo case manager que acompanha o seu familiar.
        </p>
      </header>
      {!relatorios && !falhou ? <output>Buscando relatórios…</output> : null}
      {falhou ? (
        <EstadoErro
          titulo="Não conseguimos abrir os relatórios agora."
          texto="Tente de novo em instantes."
          acao={<Botao aoAtivar={() => definirReleitura((v) => v + 1)}>Tentar novamente</Botao>}
        />
      ) : null}
      {relatorios && !relatorios.length ? (
        <EstadoVazio
          titulo="Ainda não há relatório publicado"
          texto="Quando a equipe publicar o relatório do mês, ele aparece aqui e você recebe um aviso no sino."
        />
      ) : null}
      {relatorios?.length ? (
        <ul className="m-0 grid list-none gap-sistema-3 p-0">
          {relatorios.map((relatorio) => {
            const expandido = aberto === relatorio.relatorio_id;
            const corpo = `${titulo}-${relatorio.relatorio_id}`;
            return (
              <li
                key={relatorio.relatorio_id}
                className="relatorio-mensal-cartao grid gap-sistema-2"
              >
                <h4 className="relatorio-mensal-titulo">
                  <button
                    type="button"
                    className="relatorio-mensal-alternar"
                    aria-expanded={expandido}
                    aria-controls={corpo}
                    onClick={() => definirAberto(expandido ? undefined : relatorio.relatorio_id)}
                  >
                    Relatório de {nomeDoMes(relatorio.competencia)}
                  </button>
                </h4>
                <p className="text-corpo text-sistema-texto-secundario">
                  Publicado em{' '}
                  <time dateTime={relatorio.publicado_em}>
                    {dataHora.format(new Date(relatorio.publicado_em))}
                  </time>
                </p>
                <div id={corpo} hidden={!expandido} className="relatorio-mensal-texto">
                  {relatorio.texto}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}

export type ServicoLembretesRelatorio = {
  lembretes(sinal: AbortSignal): Promise<LembreteRelatorioMensal[]>;
  gravar: ServicoRelatorioMensal['gravar'];
};

/** Seu dia e Meus casos do CM: no início do mês, o relatório do mês anterior de cada caso. Um
 * clique gera o rascunho e abre a Ficha para revisar; a família não vê nada até a publicação. */
export function LembretesRelatorioMensal({
  servico,
  navegar = (hash: string) => {
    window.location.hash = hash;
  },
}: {
  servico: ServicoLembretesRelatorio;
  navegar?: (hash: string) => void;
}) {
  const titulo = useId();
  const [itens, definirItens] = useState<LembreteRelatorioMensal[]>([]);
  const [falhou, definirFalha] = useState(false);
  const [gerando, definirGerando] = useState<string | undefined>();
  const [aviso, avisar] = useState('');
  const [tentativa, tentar] = useState(0);
  const geracao = useRef<AbortController | null>(null);

  useEffect(() => () => geracao.current?.abort(), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A contagem aciona uma nova consulta.
  useEffect(() => {
    const controle = new AbortController();
    definirFalha(false);
    servico.lembretes(controle.signal).then(
      (dados) => {
        if (!controle.signal.aborted) definirItens(dados);
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        definirItens([]);
        // Recurso desligado ou perfil sem casos: o painel some, sem erro.
        definirFalha(!(erro instanceof FalhaApi && [401, 403, 404].includes(erro.status)));
      },
    );
    return () => controle.abort();
  }, [servico, tentativa]);

  async function gerar(item: LembreteRelatorioMensal) {
    if (gerando) return;
    const controle = new AbortController();
    geracao.current = controle;
    definirGerando(item.paciente_id);
    avisar('');
    try {
      await servico.gravar(
        item.paciente_id,
        { acao: 'gerar', competencia: item.competencia, versao: 0 },
        controle.signal,
      );
      if (!controle.signal.aborted) navegar(hashFicha(item.paciente_id, 'relatorio-mensal'));
    } catch {
      if (controle.signal.aborted) return;
      avisar('Não foi possível gerar o rascunho. Abra a Ficha do caso para conferir.');
      tentar((v) => v + 1);
    } finally {
      if (!controle.signal.aborted) definirGerando(undefined);
    }
  }

  if (!itens.length && !falhou) return null;
  return (
    <section className="francescato-painel grid gap-sistema-2" aria-labelledby={titulo}>
      <header className="francescato-painel-cabecalho">
        <h3 id={titulo}>
          <FileText size={18} aria-hidden="true" /> Relatórios à família
        </h3>
      </header>
      {falhou ? (
        <div className="flex flex-wrap items-center gap-sistema-2">
          <output>Não foi possível consultar os relatórios à família.</output>
          <Botao aoAtivar={() => tentar((v) => v + 1)}>Tentar novamente</Botao>
        </div>
      ) : (
        <ul className="m-0 list-none divide-y divide-sistema-divisor p-0">
          {itens.map((item) => (
            <li
              key={item.paciente_id}
              className="relatorio-mensal-lembrete flex flex-wrap items-center justify-between gap-sistema-2 py-sistema-2"
            >
              <span className="grid gap-sistema-1">
                <strong>{item.nome}</strong>
                <span className="text-corpo text-sistema-texto-secundario">
                  Relatório de {nomeDoMes(item.competencia)}{' '}
                  {item.estado === null ? 'pronto para gerar' : 'aguardando publicação'}
                </span>
              </span>
              {item.estado === null ? (
                <Botao
                  peso="principal"
                  salvando={gerando === item.paciente_id}
                  aria-disabled={Boolean(gerando)}
                  aria-label={`Gerar o relatório de ${nomeDoMes(item.competencia)} de ${item.nome}`}
                  aoAtivar={() => void gerar(item)}
                >
                  <Sparkles size={16} aria-hidden="true" /> Gerar rascunho
                </Botao>
              ) : (
                <a
                  className="inline-flex min-h-alvo-toque items-center gap-sistema-1 font-semibold"
                  href={hashFicha(item.paciente_id, 'relatorio-mensal')}
                >
                  Revisar e publicar <ChevronRight size={16} aria-hidden="true" />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      {aviso ? <output>{aviso}</output> : null}
    </section>
  );
}
