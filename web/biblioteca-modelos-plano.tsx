import { BookOpen } from 'lucide-react';
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import type { ComandoModeloPlano, ModeloPlano } from '../packages/contracts/src/modelos-plano.js';
import { type ClienteFFCM, mensagemFalha, resultadoIncerto } from './api.js';
import { confirmar, confirmarDescarte } from './confirmacao.js';
import { Botao } from './componentes/ui/botao.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';

type Edicao = { id: string; atual?: ModeloPlano };

export function BibliotecaModelosPlano({
  api,
  aoAlterar,
}: {
  api: ClienteFFCM;
  aoAlterar?: (pendente: boolean) => void;
}) {
  const titulo = useId();
  const [modelos, definirModelos] = useState<ModeloPlano[]>();
  const [edicao, editar] = useState<Edicao>();
  const [aviso, avisar] = useState('');
  const [consultada, consultar] = useState(false);
  const [ocupada, ocupar] = useState(false);
  const [incerto, definirIncerto] = useState(false);
  const bloqueio = useRef(false);
  const montada = useRef(true);
  useEffect(() => {
    montada.current = true;
    return () => {
      montada.current = false;
    };
  }, []);

  async function ler(descartarEdicao = false) {
    if (bloqueio.current || !montada.current) return;
    bloqueio.current = true;
    consultar(true);
    ocupar(true);
    avisar('');
    try {
      const lidos = await api.listarModelosPlano();
      if (!montada.current) return;
      definirModelos(lidos);
      if (descartarEdicao) {
        editar(undefined);
        aoAlterar?.(false);
      }
      definirIncerto(false);
    } catch (erro) {
      avisar(mensagemFalha(erro));
    } finally {
      ocupar(false);
      bloqueio.current = false;
    }
  }

  async function gravar(comando: ComandoModeloPlano) {
    if (bloqueio.current || incerto || !montada.current) return;
    bloqueio.current = true;
    ocupar(true);
    avisar('');
    try {
      const modelo = await api.gravarModeloPlano(comando);
      if (!montada.current) return;
      definirModelos((atuais) =>
        [...(atuais?.filter(({ id }) => id !== modelo.id) ?? []), modelo].sort((a, b) =>
          a.nome.localeCompare(b.nome, 'pt-BR'),
        ),
      );
      editar(undefined);
      aoAlterar?.(false);
      avisar(comando.acao === 'arquivar' ? 'Modelo arquivado.' : 'Modelo salvo.');
    } catch (erro) {
      definirIncerto(resultadoIncerto(erro));
      avisar(mensagemFalha(erro));
    } finally {
      ocupar(false);
      bloqueio.current = false;
    }
  }

  async function arquivar(modelo: ModeloPlano) {
    if (
      !(await confirmar({
        titulo: 'Arquivar este modelo de plano?',
        detalhe: 'O modelo sai da seleção do Case Manager. Os planos dos casos são preservados.',
        acao: 'Arquivar modelo',
        cancelar: 'Voltar',
      }))
    )
      return;
    await gravar({ acao: 'arquivar', id: modelo.id, versao: modelo.versao });
  }

  return (
    <section
      className="francescato-painel grid min-w-0 gap-sistema-4"
      aria-labelledby={titulo}
      aria-busy={ocupada}
    >
      <header className="flex flex-wrap items-center justify-between gap-sistema-3">
        <h3 id={titulo} className="m-0 flex items-center gap-sistema-2 text-secao">
          <BookOpen size={20} aria-hidden="true" /> Modelos de plano
        </h3>
        {!consultada ? (
          <Botao peso="secundario" aoAtivar={() => void ler()}>
            Abrir biblioteca
          </Botao>
        ) : null}
        {modelos && !edicao ? (
          <Botao
            peso="principal"
            disabled={ocupada || incerto}
            aoAtivar={() => editar({ id: crypto.randomUUID() })}
          >
            Novo modelo
          </Botao>
        ) : null}
      </header>
      <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
        Sugestões de objetivos e tarefas por programa. Cadastre apenas conteúdo geral e revise cada
        modelo antes de liberar seu uso no Plano.
      </p>
      <output className="empty:hidden">{ocupada ? 'Aguarde…' : aviso}</output>
      {consultada && !ocupada && (!modelos || incerto || aviso) ? (
        <Botao
          className="justify-self-start"
          peso="discreto"
          aoAtivar={() => {
            void (async () => {
              if (edicao && !(await confirmarDescarte('as alterações não salvas deste modelo')))
                return;
              await ler(true);
            })();
          }}
        >
          Atualizar biblioteca
        </Botao>
      ) : null}
      {modelos?.length ? (
        <ul className="m-0 list-none divide-y divide-sistema-divisor p-0">
          {modelos.map((modelo) => (
            <li
              key={modelo.id}
              className="flex flex-wrap items-center justify-between gap-sistema-3 py-sistema-3"
            >
              <div className="grid min-w-0 justify-items-start gap-sistema-1">
                <p className="m-0 wrap-anywhere font-semibold">{modelo.nome}</p>
                <MarcaEstado tom="contorno">
                  {modelo.arquivado
                    ? 'Arquivado'
                    : modelo.revisado
                      ? 'Revisado'
                      : 'Para revisão da Edilaine'}
                </MarcaEstado>
              </div>
              {modelo.arquivado ? null : (
                <div className="flex flex-wrap gap-sistema-2">
                  <Botao
                    disabled={ocupada || !!edicao || incerto}
                    peso="secundario"
                    aria-label={`Editar ${modelo.nome}`}
                    aoAtivar={() => editar({ id: modelo.id, atual: modelo })}
                  >
                    Editar
                  </Botao>
                  <Botao
                    disabled={ocupada || !!edicao || incerto}
                    peso="discreto"
                    aria-label={`Arquivar ${modelo.nome}`}
                    aoAtivar={() => void arquivar(modelo)}
                  >
                    Arquivar
                  </Botao>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : modelos ? (
        <p className="m-0">Nenhum modelo cadastrado.</p>
      ) : null}
      {edicao ? (
        <Suspense fallback={<output>Carregando formulário…</output>}>
          <Editor
            key={edicao.id}
            edicao={edicao}
            travado={ocupada || incerto}
            cancelar={() => {
              editar(undefined);
              aoAlterar?.(false);
            }}
            aoAlterar={() => aoAlterar?.(true)}
            gravar={gravar}
          />
        </Suspense>
      ) : null}
    </section>
  );
}

const Editor = lazy(() => import('./editar-modelo-plano.js'));
export type { Edicao };
