import { rotuloExibicao } from './rotulo-exibicao.js';
import { BookOpen } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { ModeloPlano, ObjetivoSugerido } from '../packages/contracts/src/modelos-plano.js';
import { type ClienteFFCM, mensagemFalha } from './api.js';
import { confirmarDescarte } from './confirmacao.js';
import { Botao } from './componentes/ui/botao.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';

type ComporTarefa = (
  descricao: string,
  tarefaId: string,
  confirmada: () => void,
  cancelar: () => void,
) => Promise<ReactElement>;

export function AplicarModeloPlano({
  api,
  pacienteId,
  abrirObjetivo,
  comporTarefa,
  objetivoAberto,
  aoAlterarTarefa,
}: {
  api: ClienteFFCM;
  pacienteId: string;
  abrirObjetivo: (objetivo: ObjetivoSugerido, confirmada: () => void) => boolean;
  comporTarefa: ComporTarefa;
  objetivoAberto: boolean;
  aoAlterarTarefa: (aberta: boolean) => void;
}) {
  const titulo = useId();
  const [aberta, abrir] = useState(false);
  const [modelos, definirModelos] = useState<ModeloPlano[]>();
  const [modelo, definirModelo] = useState<ModeloPlano>();
  const [aviso, avisar] = useState('');
  const [enviando, definirEnviando] = useState(false);
  const [editor, definirEditor] = useState<ReactNode>();
  const [importados, definirImportados] = useState<Set<string>>(() => new Set());
  const requisicao = useRef<AbortController | null>(null);
  const ativo = useRef(true);
  const painel = useRef<HTMLHeadingElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const tarefaEmEdicao = useRef(false);
  const tarefasDoRascunho = useRef(new Map<string, string>());

  useEffect(() => {
    ativo.current = true;
    return () => {
      ativo.current = false;
      requisicao.current?.abort();
    };
  }, []);

  async function consultar(selecionado?: ModeloPlano) {
    if (requisicao.current) return;
    const controle = new AbortController();
    requisicao.current = controle;
    definirEnviando(true);
    avisar('');
    try {
      if (selecionado) {
        const { id, versao } = selecionado;
        const rascunho = await api.rascunharModeloPlano(
          pacienteId,
          { id, versao },
          controle.signal,
        );
        if (controle.signal.aborted) return;
        definirModelo(rascunho);
        definirImportados(new Set());
        tarefasDoRascunho.current.clear();
      } else {
        const dados = await api.listarModelosPlano(controle.signal);
        if (controle.signal.aborted) return;
        definirModelos(dados.filter((item) => item.revisado && !item.arquivado));
      }
      requestAnimationFrame(() => painel.current?.focus());
    } catch (erro) {
      if (!controle.signal.aborted) avisar(mensagemFalha(erro));
    } finally {
      requisicao.current = null;
      if (!controle.signal.aborted) definirEnviando(false);
    }
  }

  function finalizar(chave: string) {
    if (!ativo.current) return;
    definirImportados((anteriores) => new Set([...anteriores, chave]));
    definirEditor(undefined);
    tarefaEmEdicao.current = false;
    aoAlterarTarefa(false);
    avisar('Item salvo no caso.');
    requestAnimationFrame(() => painel.current?.focus());
  }

  async function abrirTarefa(descricao: string, chave: string) {
    if (tarefaEmEdicao.current) return;
    tarefaEmEdicao.current = true;
    aoAlterarTarefa(true);
    definirEnviando(true);
    avisar('');
    try {
      const tarefaId = tarefasDoRascunho.current.get(chave) ?? crypto.randomUUID();
      tarefasDoRascunho.current.set(chave, tarefaId);
      const formulario = await comporTarefa(
        descricao,
        tarefaId,
        () => finalizar(chave),
        () => {
          tarefaEmEdicao.current = false;
          aoAlterarTarefa(false);
          definirEditor(undefined);
          requestAnimationFrame(() => painel.current?.focus());
        },
      );
      if (ativo.current) {
        definirEditor(formulario);
        requestAnimationFrame(() => painel.current?.focus());
      }
    } catch {
      tarefaEmEdicao.current = false;
      aoAlterarTarefa(false);
      if (ativo.current) avisar('Não foi possível abrir o formulário de tarefa. Tente novamente.');
    } finally {
      if (ativo.current) definirEnviando(false);
    }
  }

  async function fechar() {
    if (modelo && !(await confirmarDescarte('as sugestões ainda não salvas deste rascunho')))
      return;
    definirModelo(undefined);
    definirModelos(undefined);
    abrir(false);
    avisar('');
    requestAnimationFrame(() => botao.current?.focus());
  }

  return (
    <section className="francescato-painel grid min-w-0 gap-sistema-3 [--francescato-recuo:var(--espaco-4)] lateral:[--francescato-recuo:var(--espaco-5)]">
      <header className="flex flex-wrap items-center justify-between gap-sistema-3">
        <h3
          id={titulo}
          ref={painel}
          tabIndex={-1}
          className="m-0 flex items-center gap-sistema-2 text-secao"
        >
          <BookOpen size={20} aria-hidden="true" />{' '}
          {modelo ? 'Rascunho do modelo' : 'Modelos de plano'}
        </h3>
        {aberta ? (
          <Botao
            peso="discreto"
            disabled={enviando || objetivoAberto || !!editor}
            aoAtivar={() => void fechar()}
          >
            {modelo ? 'Fechar rascunho' : 'Fechar modelos'}
          </Botao>
        ) : (
          <Botao
            ref={botao}
            peso="secundario"
            aoAtivar={() => {
              abrir(true);
              void consultar();
            }}
          >
            Aplicar modelo
          </Botao>
        )}
      </header>
      <output className="empty:hidden">{enviando ? 'Consultando modelos…' : aviso}</output>
      {aberta && !modelo && !enviando ? (
        <>
          {modelos?.length ? (
            <ul className="m-0 grid list-none divide-y divide-sistema-divisor p-0">
              {modelos.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-sistema-2 py-sistema-3"
                >
                  <div>
                    <p className="m-0 font-semibold">{rotuloExibicao(item.nome)}</p>
                    <p className="m-0 text-meta text-sistema-texto-secundario">
                      {item.objetivos.length}{' '}
                      {item.objetivos.length === 1 ? 'objetivo' : 'objetivos'} e{' '}
                      {item.tarefas.length} {item.tarefas.length === 1 ? 'tarefa' : 'tarefas'}
                    </p>
                  </div>
                  <Botao
                    peso="secundario"
                    aria-label={`Rascunhar ${rotuloExibicao(item.nome)}`}
                    aoAtivar={() => void consultar(item)}
                  >
                    Rascunhar
                  </Botao>
                </li>
              ))}
            </ul>
          ) : modelos ? (
            <p className="m-0">Ainda não há modelos revisados disponíveis.</p>
          ) : null}
          {aviso ? (
            <Botao peso="discreto" aoAtivar={() => void consultar()}>
              Atualizar modelos
            </Botao>
          ) : null}
        </>
      ) : null}
      {modelo ? (
        <>
          <div className="grid gap-sistema-1">
            <p className="m-0 font-semibold">{rotuloExibicao(modelo.nome)}</p>
            <p className="m-0 text-corpo text-sistema-texto-secundario">
              Edite e salve cada sugestão que quiser acrescentar ao caso.
            </p>
          </div>
          <div className="grid min-w-0 gap-sistema-4 md:grid-cols-2">
            <div className="min-w-0">
              <h4 className="m-0 text-controle">Objetivos sugeridos</h4>
              <ul className="m-0 list-none divide-y divide-sistema-divisor p-0">
                {modelo.objetivos.map((item, indice) => {
                  const chave = `objetivo-${indice}`;
                  return (
                    <li key={chave} className="grid justify-items-start gap-sistema-2 py-sistema-3">
                      <p className="m-0 break-words">{rotuloExibicao(item.descricao)}</p>
                      {item.indicador ? (
                        <p className="m-0 text-meta text-sistema-texto-secundario">
                          {rotuloExibicao(item.indicador)}
                        </p>
                      ) : null}
                      {importados.has(chave) ? (
                        <MarcaEstado>Salvo no caso</MarcaEstado>
                      ) : (
                        <Botao
                          peso="secundario"
                          disabled={enviando || objetivoAberto || !!editor}
                          aoAtivar={() => {
                            avisar(
                              abrirObjetivo(item, () => finalizar(chave))
                                ? ''
                                : 'Conclua a conferência de gravação na seção Plano de cuidado.',
                            );
                          }}
                        >
                          Editar objetivo
                        </Botao>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="min-w-0">
              <h4 className="m-0 text-controle">Tarefas sugeridas</h4>
              <ul className="m-0 list-none divide-y divide-sistema-divisor p-0">
                {modelo.tarefas.map(({ descricao }, indice) => {
                  const chave = `tarefa-${indice}`;
                  return (
                    <li key={chave} className="grid justify-items-start gap-sistema-2 py-sistema-3">
                      <p className="m-0 break-words">{rotuloExibicao(descricao)}</p>
                      {importados.has(chave) ? (
                        <MarcaEstado>Salva no caso</MarcaEstado>
                      ) : (
                        <Botao
                          peso="secundario"
                          disabled={enviando || objetivoAberto || !!editor}
                          aoAtivar={() => void abrirTarefa(descricao, chave)}
                        >
                          Editar tarefa
                        </Botao>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </>
      ) : null}
      {editor}
    </section>
  );
}
