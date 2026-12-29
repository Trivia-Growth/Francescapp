import { nomeExibicao, rotuloExibicao } from './rotulo-exibicao.js';
import { secaoInicialCadastroGuiado } from './cadastro-guiado.js';
import { ArrowRight, ClipboardList } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MeusCasos } from '../packages/contracts/src/meus-casos.js';
import type { MinhasTarefas } from '../packages/contracts/src/tarefa-atribuicao.js';
import type { RegistroTarefaCuidado } from '../packages/contracts/src/tarefa-cuidado.js';
import { exigeNovoAcesso, mensagemFalha } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { hashFicha } from './ficha-paciente.js';

/** Tarefas atribuídas à própria conta (06/12/2026), no Hoje do profissional. O servidor devolve
 * só as tarefas cuja atribuição vigente é desta conta, nos casos em que o vínculo segue vigente;
 * o conteúdo vem da leitura de tarefas de cada caso, que confere o vínculo de novo. Só pendentes
 * e em andamento, por prazo. Sem aviso fora do app (decisão 2). */

export type PropsMinhasTarefas = {
  conduzCadastro?: boolean;
  lerMinhas(sinal: AbortSignal): Promise<MinhasTarefas>;
  lerTarefas(pacienteId: string, sinal: AbortSignal): Promise<RegistroTarefaCuidado[]>;
  lerCasos(sinal: AbortSignal): Promise<MeusCasos>;
  acessoPerdido(erro: unknown): void;
};

type Item = { pacienteId: string; caso: string; registro: RegistroTarefaCuidado; titular: boolean };
type Leitura =
  | { estado: 'carregando' }
  | { estado: 'erro'; erro: unknown }
  | {
      estado: 'pronto';
      itens: Item[];
      parcial: boolean;
      pagina: number;
      temSeguinte: boolean;
    };

/** Casos com tarefa atribuída lidos por vez; a lista do servidor já vem limitada. */
const LIMITE_CASOS = 12;

function dataCivil(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

const calendarioOperacao = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' });

function TarefaDoDia({ item, hoje }: { item: Item; hoje: string }) {
  const { pacienteId, caso, registro, titular } = item;
  const { tarefa, tarefa_id } = registro;
  const cadastro = titular && tarefa_id === pacienteId;
  const prazo = tarefa.prazo < hoje ? 'Em atraso' : tarefa.prazo === hoje ? 'Vence hoje' : 'Prazo';
  return (
    <li>
      <a
        className="seu-dia-tarefa"
        href={hashFicha(pacienteId, cadastro ? secaoInicialCadastroGuiado : 'tarefas')}
        data-paciente-id={pacienteId}
        aria-labelledby={`descricao-${tarefa_id}`}
        aria-describedby={`contexto-${tarefa_id} prazo-${tarefa_id}`}
      >
        <span>
          <strong id={`descricao-${tarefa_id}`}>{rotuloExibicao(tarefa.descricao)}</strong>
          <small id={`contexto-${tarefa_id}`}>
            {caso} · {tarefa.estado === 'pendente' ? 'Pendente' : 'Em andamento'}
            {tarefa.prioridade === 'alta' ? ' · Prioridade alta' : null}
          </small>
        </span>
        <span id={`prazo-${tarefa_id}`} data-atraso={tarefa.prazo < hoje || undefined}>
          {prazo} <time dateTime={tarefa.prazo}>{dataCivil(tarefa.prazo)}</time>
        </span>
        <span className="francescato-link">
          {cadastro ? 'Abrir cadastro' : 'Abrir tarefas'}{' '}
          <ArrowRight size={16} aria-hidden="true" />
        </span>
      </a>
    </li>
  );
}

export function PainelMinhasTarefas({
  conduzCadastro,
  lerMinhas,
  lerTarefas,
  lerCasos,
  acessoPerdido,
}: PropsMinhasTarefas) {
  const [leitura, definirLeitura] = useState<Leitura>({ estado: 'carregando' });
  const [tentativa, definirTentativa] = useState(0);
  const [paginaPedida, definirPagina] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const portas = useRef({ lerMinhas, lerTarefas, lerCasos, acessoPerdido });
  portas.current = { lerMinhas, lerTarefas, lerCasos, acessoPerdido };

  function trocarPagina(pagina: number) {
    titulo.current?.focus();
    definirPagina(pagina);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` é o gatilho de recarga.
  useEffect(() => {
    const controle = new AbortController();
    const { signal } = controle;
    definirLeitura({ estado: 'carregando' });
    void (async () => {
      const minhas = await portas.current.lerMinhas(signal);
      const porCaso = new Map<string, Set<string>>();
      for (const { paciente_id, tarefa_id } of minhas.tarefas) {
        const ids = porCaso.get(paciente_id) ?? new Set<string>();
        ids.add(tarefa_id);
        porCaso.set(paciente_id, ids);
      }
      const todosOsCasos = [...porCaso.keys()];
      // O repasse tem ID de tarefa igual ao caso. Coloque esses casos antes do corte de leitura.
      if (conduzCadastro)
        todosOsCasos.sort(
          (a, b) => Number(porCaso.get(b)?.has(b)) - Number(porCaso.get(a)?.has(a)),
        );
      const ultimaPagina = Math.max(0, Math.ceil(todosOsCasos.length / LIMITE_CASOS) - 1);
      const pagina = Math.min(paginaPedida, ultimaPagina);
      const inicio = pagina * LIMITE_CASOS;
      const casos = todosOsCasos.slice(inicio, inicio + LIMITE_CASOS);
      const temSeguinte = pagina < ultimaPagina;
      if (!casos.length) return { itens: [], parcial: false, pagina, temSeguinte };
      const [nomes, ...leituras] = await Promise.all([
        portas.current.lerCasos(signal).then(
          (dados) => new Map(dados.casos.map((caso) => [caso.paciente_id, caso])),
          () => new Map<string, MeusCasos['casos'][number]>(),
        ),
        ...casos.map((id) =>
          portas.current.lerTarefas(id, signal).then(
            (registros) => ({ id, registros, falhou: false }),
            (erro: unknown) => {
              if (exigeNovoAcesso(erro)) throw erro;
              return { id, registros: [] as RegistroTarefaCuidado[], falhou: true };
            },
          ),
        ),
      ]);
      const itens: Item[] = [];
      for (const { id, registros } of leituras) {
        const atribuidas = porCaso.get(id);
        for (const registro of registros)
          if (
            atribuidas?.has(registro.tarefa_id) &&
            (registro.tarefa.estado === 'pendente' || registro.tarefa.estado === 'em_andamento')
          )
            itens.push({
              pacienteId: id,
              caso: nomeExibicao(nomes.get(id)?.paciente_nome ?? 'Caso'),
              titular: nomes.get(id)?.papel === 'titular',
              registro,
            });
      }
      itens.sort((a, b) => a.registro.tarefa.prazo.localeCompare(b.registro.tarefa.prazo));
      return {
        itens,
        parcial: leituras.some(({ falhou }) => falhou),
        pagina,
        temSeguinte,
      };
    })().then(
      (dados) => {
        if (!signal.aborted) definirLeitura({ estado: 'pronto', ...dados });
      },
      (erro: unknown) => {
        if (signal.aborted) return;
        if (exigeNovoAcesso(erro)) {
          portas.current.acessoPerdido(erro);
          return;
        }
        definirLeitura({ estado: 'erro', erro });
      },
    );
    return () => controle.abort();
  }, [conduzCadastro, paginaPedida, tentativa]);

  const hoje = calendarioOperacao.format(new Date());
  const destaque = conduzCadastro && leitura.estado === 'pronto' && leitura.itens.length > 0;
  // A página já vem ordenada por prazo. Mantenha visíveis todos os vencimentos até hoje.
  const visiveis = destaque
    ? Math.max(2, leitura.itens.filter((item) => item.registro.tarefa.prazo <= hoje).length)
    : 0;
  return (
    <section
      className={destaque ? 'francescato-painel seu-dia-tarefas' : 'grid min-w-0 gap-sistema-3'}
      aria-labelledby="minhas-tarefas-titulo"
    >
      <h3
        id="minhas-tarefas-titulo"
        ref={titulo}
        tabIndex={-1}
        className="m-0 flex items-center gap-sistema-2 text-item"
      >
        <ClipboardList size={18} aria-hidden="true" /> Minhas tarefas
      </h3>
      {leitura.estado === 'carregando' ? (
        <>
          <Esqueleto ocupado />
          {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>`, como nas demais seções. */}
          <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
            Carregando suas tarefas…
          </p>
        </>
      ) : leitura.estado === 'erro' ? (
        <div className="grid justify-items-start gap-sistema-2">
          {/* biome-ignore lint/a11y/useSemanticElements: idem. */}
          <p role="status" className="m-0 text-(length:--texto-1) text-texto-suave">
            {mensagemFalha(leitura.erro)}
          </p>
          <Botao peso="secundario" aoAtivar={() => definirTentativa((valor) => valor + 1)}>
            Tentar novamente
          </Botao>
          {paginaPedida > 0 ? (
            <Botao peso="discreto" aoAtivar={() => trocarPagina(0)}>
              Primeiras tarefas
            </Botao>
          ) : null}
        </div>
      ) : !leitura.itens.length ? (
        <p className="m-0 text-(length:--texto-1) text-texto-suave">
          {leitura.pagina > 0 || leitura.temSeguinte || leitura.parcial
            ? 'Nenhuma tarefa em aberto nesta página.'
            : 'Nenhuma tarefa em aberto atribuída a você.'}
        </p>
      ) : conduzCadastro ? (
        <>
          <ul>
            {leitura.itens.slice(0, visiveis).map((item) => (
              <TarefaDoDia key={item.registro.tarefa_id} item={item} hoje={hoje} />
            ))}
          </ul>
          {leitura.itens.length > visiveis ? (
            <details className="seu-dia-carteira" key={leitura.pagina}>
              <summary>Outras tarefas desta página ({leitura.itens.length - visiveis})</summary>
              <ul>
                {leitura.itens.slice(visiveis).map((item) => (
                  <TarefaDoDia key={item.registro.tarefa_id} item={item} hoje={hoje} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : (
        <ul className="m-0 grid list-none gap-sistema-2 p-0">
          {leitura.itens.map(({ pacienteId, caso, registro }) => (
            <li key={registro.tarefa_id} className="grid min-w-0 gap-1 wrap-anywhere">
              <a href={hashFicha(pacienteId, 'tarefas')} data-paciente-id={pacienteId}>
                <strong>{rotuloExibicao(registro.tarefa.descricao)}</strong>
              </a>
              <small className="text-texto-suave">
                {`${caso} · Prazo: ${dataCivil(registro.tarefa.prazo)} · ${
                  registro.tarefa.estado === 'pendente' ? 'Pendente' : 'Em andamento'
                }`}
              </small>
            </li>
          ))}
        </ul>
      )}
      {leitura.estado === 'pronto' && (leitura.pagina > 0 || leitura.temSeguinte) ? (
        <div className="flex flex-wrap gap-sistema-2">
          {leitura.pagina > 0 ? (
            <Botao peso="discreto" aoAtivar={() => trocarPagina(leitura.pagina - 1)}>
              Tarefas anteriores
            </Botao>
          ) : null}
          {leitura.temSeguinte ? (
            <Botao peso="secundario" aoAtivar={() => trocarPagina(leitura.pagina + 1)}>
              Mais tarefas
            </Botao>
          ) : null}
        </div>
      ) : null}
      {leitura.estado === 'pronto' && leitura.parcial ? (
        <p className="m-0 text-(length:--texto-1) text-texto-suave">
          Parte das suas tarefas não pôde ser mostrada agora. Veja a seção Tarefas de cada caso.
        </p>
      ) : null}
    </section>
  );
}
