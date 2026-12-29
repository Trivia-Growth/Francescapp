import { useEffect, useState, type ComponentProps } from 'react';
import type { Anamnese } from '../packages/contracts/src/anamnese.js';
import type { RegistroTarefaCuidado } from '../packages/contracts/src/tarefa-cuidado.js';
import type { ResponsaveisTarefas } from '../packages/contracts/src/tarefa-atribuicao.js';
import type { ClienteFFCM } from './api.js';
import { exigeNovoAcesso } from './api.js';
import { TelaPlanoCuidado, type ServicoPlanoCuidado } from './plano-cuidado.js';
import { ComporMensagem } from './mensagens-do-caso.js';
import { rotuloExibicao, nomeConta } from './rotulo-exibicao.js';
import { hashFicha } from './ficha-paciente.js';
import { Botao } from './componentes/ui/botao.js';

type Props = ComponentProps<typeof TelaPlanoCuidado> & {
  cliente: ClienteFFCM;
  lerTarefas: (id: string, sinal?: AbortSignal) => Promise<readonly RegistroTarefaCuidado[]>;
  iniciarObjetivo: (necessidade: string) => void;
};
export async function opcoesObjetivos(
  servico: ServicoPlanoCuidado,
  id: string,
  sinal: AbortSignal,
) {
  const lista: { id: string; descricao: string }[] = [];
  const vistos = new Set<string>();
  let cursor: string | undefined;
  do {
    const pagina = await servico.consultarObjetivos(id, cursor, sinal);
    for (const item of pagina.itens) {
      if (vistos.has(item.objetivo_id)) throw new Error('Lista de objetivos alterada.');
      vistos.add(item.objetivo_id);
      lista.push({ id: item.objetivo_id, descricao: rotuloExibicao(item.objetivo.descricao) });
    }
    cursor = pagina.proximo_cursor ?? undefined;
    if (cursor && (!pagina.itens.length || sinal.aborted)) throw new Error('Leitura interrompida.');
  } while (cursor);
  return lista;
}
function Contexto({ cliente, pacienteId, acessoPerdido, iniciarObjetivo }: Props) {
  const [ficha, mostrar] = useState<Anamnese | null | 'erro'>();
  useEffect(() => {
    const c = new AbortController();
    cliente.consultarAnamnese(pacienteId, c.signal).then(
      (dados) => {
        if (!c.signal.aborted) mostrar(dados);
      },
      (erro) => {
        if (c.signal.aborted) return;
        if (exigeNovoAcesso(erro)) acessoPerdido(erro);
        else mostrar('erro');
      },
    );
    return () => c.abort();
  }, [cliente, pacienteId, acessoPerdido]);
  const respostas =
    ficha && ficha !== 'erro'
      ? ficha.secoes.flatMap((secao) => {
          const nome = rotuloExibicao(secao.id);
          const rotulos: Record<string, string[]> = {
            'Identificação e contexto': ['Demanda'],
            'Motivo e expectativa': ['O que trouxe a família'],
            'Síntese e prioridades': [
              'Necessidades',
              'Necessidades prioritárias',
              'Prioridades',
              'Objetivos',
            ],
            'Síntese do case manager': ['Resumo'],
          };
          return secao.respostas.flatMap((r) =>
            r.estado === 'informado' && rotulos[nome]?.includes(r.campo) && r.valor.trim()
              ? [r]
              : [],
          );
        })
      : [];
  return (
    <article className="publicacao-plano">
      <header>
        <h4>O que a entrevista trouxe para o plano?</h4>
        <a href={hashFicha(pacienteId, 'anamnese')}>Abrir Anamnese</a>
      </header>
      {respostas.length ? (
        respostas.map((r) => (
          <div className="publicacao-meta" key={r.campo}>
            <strong>{r.campo}</strong>
            <p className="whitespace-pre-wrap">{rotuloExibicao(r.valor)}</p>
            <small>
              {rotuloExibicao(r.fonte)} · {r.data.split('-').reverse().join('/')}
            </small>
            <div>
              <Botao
                tamanho="linha"
                peso="discreto"
                aoAtivar={() => iniciarObjetivo(rotuloExibicao(r.valor))}
              >
                Usar como ponto de partida
              </Botao>
            </div>
          </div>
        ))
      ) : (
        <p>
          {ficha === undefined
            ? 'Consultando a entrevista…'
            : ficha === 'erro'
              ? 'Não foi possível consultar a síntese da entrevista.'
              : 'Registre a demanda e as prioridades na Anamnese para consultá-las aqui.'}
        </p>
      )}
      {respostas.length > 0 && (
        <p>
          O texto abre em um rascunho interno. Revise o conteúdo e retire informações reservadas
          antes de compartilhar a meta.
        </p>
      )}
    </article>
  );
}
const estados = {
  pendente: 'Pendente',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};
function Execucao({ cliente, pacienteId, acessoPerdido, lerTarefas, servico }: Props) {
  const [resultado, mostrar] = useState<
    | {
        tarefas: readonly RegistroTarefaCuidado[];
        equipe: ResponsaveisTarefas | null;
        metas: Map<string, string>;
      }
    | 'erro'
  >();
  useEffect(() => {
    const c = new AbortController();
    void Promise.allSettled([
      lerTarefas(pacienteId, c.signal),
      cliente.consultarResponsaveisTarefas(pacienteId, c.signal),
      opcoesObjetivos(servico, pacienteId, c.signal),
    ]).then((resultados) => {
      if (c.signal.aborted) return;
      for (const r of resultados)
        if (r.status === 'rejected' && exigeNovoAcesso(r.reason)) {
          acessoPerdido(r.reason);
          return;
        }
      const [t, e, m] = resultados;
      if (t.status === 'rejected') {
        mostrar('erro');
        return;
      }
      mostrar({
        tarefas: t.value,
        equipe: e.status === 'fulfilled' ? e.value : null,
        metas: new Map(m.status === 'fulfilled' ? m.value.map((x) => [x.id, x.descricao]) : []),
      });
    });
    return () => c.abort();
  }, [cliente, pacienteId, acessoPerdido, lerTarefas, servico]);
  const tarefas =
    resultado && resultado !== 'erro'
      ? [...resultado.tarefas].sort((a, b) => a.tarefa.prazo.localeCompare(b.tarefa.prazo))
      : [];
  const concluidas = tarefas.filter((r) => r.tarefa.estado === 'concluida').length;
  const abertas = tarefas.filter(
    (r) => r.tarefa.estado === 'pendente' || r.tarefa.estado === 'em_andamento',
  ).length;
  const equipe = resultado && resultado !== 'erro' ? resultado.equipe : null;
  return (
    <section className="publicacao-plano">
      <header>
        <h4>Quem faz o quê e até quando?</h4>
        <a href={hashFicha(pacienteId, 'tarefas')}>Gerenciar tarefas</a>
      </header>
      {resultado && resultado !== 'erro' && tarefas.length ? (
        <>
          <p>
            {concluidas} {concluidas === 1 ? 'concluída' : 'concluídas'} · {abertas}{' '}
            {abertas === 1 ? 'aberta' : 'abertas'}
          </p>
          {tarefas.map(({ tarefa: t, tarefa_id: id }) => {
            const atribuicao = equipe?.atribuicoes.find((a) => a.tarefa_id === id);
            const conta = equipe?.contas.find((c) => c.id === atribuicao?.responsavel_usuario_id);
            const responsavel =
              conta && equipe
                ? nomeConta(conta, equipe.contas)
                : atribuicao
                  ? 'Conta da equipe'
                  : t.responsavel
                    ? rotuloExibicao(t.responsavel)
                    : equipe
                      ? 'Sem responsável'
                      : 'Responsável indisponível';
            return (
              <article className="publicacao-meta" key={id}>
                <header>
                  <strong>{rotuloExibicao(t.descricao)}</strong>
                  <span>{estados[t.estado]}</span>
                </header>
                <p>
                  {responsavel}
                  {atribuicao && !atribuicao.com_acesso ? ' (sem acesso ao caso)' : ''} · Prazo em{' '}
                  {t.prazo.split('-').reverse().join('/')}
                </p>
                <p>
                  {t.objetivo_id
                    ? `Meta · ${resultado.metas.get(t.objetivo_id) ?? 'Identificação indisponível'}`
                    : 'Tarefa do caso sem meta vinculada'}
                </p>
                {(t.acaoRealizada || t.justificativa) && (
                  <details>
                    <summary>Progresso e anotações</summary>
                    {t.acaoRealizada && <p>{rotuloExibicao(t.acaoRealizada)}</p>}
                    {t.justificativa && <p>{rotuloExibicao(t.justificativa)}</p>}
                  </details>
                )}
              </article>
            );
          })}
        </>
      ) : (
        <p>
          {!resultado
            ? 'Consultando tarefas…'
            : resultado === 'erro'
              ? 'Não foi possível consultar as tarefas.'
              : 'Ainda não há tarefas. Crie uma a partir de um objetivo do plano.'}
        </p>
      )}
    </section>
  );
}
export function PlanoEquipe(props: Props) {
  const [devolutiva, abrir] = useState(false);
  return (
    <>
      <TelaPlanoCuidado
        {...props}
        publicacaoGuiada
        contexto={<Contexto {...props} />}
        execucao={<Execucao {...props} />}
        prepararDevolutiva={() => abrir(true)}
      />
      {devolutiva && <ComporMensagem resumo aoFechar={() => abrir(false)} />}
    </>
  );
}
