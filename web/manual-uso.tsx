import { useLayoutEffect, useRef, useState } from 'react';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { SelecaoSimples } from './componentes/ui/selecao-simples.js';
import { Superficie } from './componentes/ui/superficie.js';
import { indexarManual, normalizarBuscaManual, PERFIS_MANUAL } from './manual-uso-catalogo.js';
import { CAPITULOS_MANUAL, ORIENTACAO_MANUAL, ROTEIROS_INICIAIS } from './manual-uso-conteudo.js';

const indice = indexarManual(CAPITULOS_MANUAL);
const tarefasPorId = new Map(indice.map(({ tarefa }) => [tarefa.id, tarefa]));
const subtitulo = 'm-0 text-controle font-semibold';

export function ManualDeUso() {
  const [expandido, definirExpandido] = useState(false);
  const [consulta, definirConsulta] = useState('');
  const [categoria, definirCategoria] = useState('');
  const [perfil, definirPerfil] = useState('');
  const [aberto, definirAberto] = useState<string | null>(null);
  const busca = useRef<HTMLInputElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const voltando = useRef(false);

  const artigo = aberto === null ? undefined : tarefasPorId.get(aberto);

  useLayoutEffect(() => {
    if (!expandido) return;
    if (artigo) {
      titulo.current?.focus();
      voltando.current = true;
    } else if (voltando.current) {
      busca.current?.focus();
      voltando.current = false;
    }
  }, [artigo, expandido]);

  const palavras = normalizarBuscaManual(consulta).split(' ').filter(Boolean);
  const resultados = indice.filter(
    ({ capitulo, tarefa, termos }) =>
      (!categoria || capitulo === categoria) &&
      (!perfil || tarefa.perfis.some((publico) => publico === perfil)) &&
      palavras.every((palavra) => termos.includes(palavra)),
  );

  function limparFiltros() {
    definirConsulta('');
    definirCategoria('');
    definirPerfil('');
    busca.current?.focus();
  }

  function abrirRoteiro(tarefa: string) {
    if (expandido && aberto === tarefa) {
      titulo.current?.focus();
      return;
    }
    definirAberto(tarefa);
    definirExpandido(true);
  }

  return (
    <Superficie>
      <section aria-labelledby="roteiros-iniciais" className="grid gap-2">
        <h3 id="roteiros-iniciais" className="m-0 font-serifada text-secao font-semibold">
          Comece pelo seu perfil
        </h3>
        <p className="m-0">{ORIENTACAO_MANUAL}</p>
        <nav aria-label="Orientação no aplicativo" className="flex flex-wrap gap-x-1">
          <Botao peso="discreto" tamanho="linha" aoAtivar={() => abrirRoteiro('navegar')}>
            Navegar pelas áreas
          </Botao>
          <Botao peso="discreto" tamanho="linha" aoAtivar={() => abrirRoteiro('perfis')}>
            Conferir acesso por perfil
          </Botao>
        </nav>
        <div className="divide-y divide-borda">
          {ROTEIROS_INICIAIS.map((roteiro) => (
            <section key={roteiro.tarefa} className="grid gap-2 py-3">
              <h4 className={subtitulo}>{roteiro.titulo}</h4>
              <ol className="m-0 grid list-decimal gap-2 ps-5">
                {roteiro.passos.map((passo) => (
                  <li key={passo}>{passo}</li>
                ))}
              </ol>
              <Botao
                peso="discreto"
                tamanho="linha"
                className="justify-self-start"
                aoAtivar={() => abrirRoteiro(roteiro.tarefa)}
              >
                {roteiro.acao}
              </Botao>
            </section>
          ))}
        </div>
      </section>
      <details
        className="border-t border-borda pt-3"
        open={expandido}
        onToggle={(evento) => definirExpandido(evento.currentTarget.open)}
      >
        <summary className="min-h-alvo-toque cursor-pointer rounded-cartao py-2 font-serifada text-secao font-semibold">
          Manual de uso
        </summary>
        {!expandido ? null : artigo ? (
          <article className="mt-3 grid max-w-[68ch] gap-4 break-words">
            <header className="grid gap-1">
              <h3 ref={titulo} tabIndex={-1} className="m-0 font-serifada text-secao font-semibold">
                {artigo.titulo}
              </h3>
              <p className="m-0 text-meta text-texto-suave">
                {artigo.perfis.map((publico) => PERFIS_MANUAL[publico]).join(', ')}
              </p>
              <p className="m-0">{artigo.resumo}</p>
            </header>
            <Botao
              peso="discreto"
              tamanho="linha"
              className="justify-self-start"
              aoAtivar={() => definirAberto(null)}
            >
              Voltar ao índice
            </Botao>
            <section className="grid gap-2 border-t border-borda pt-4">
              <h4 className={subtitulo}>Quando usar</h4>
              <p className="m-0">{artigo.quando}</p>
              <h4 className={subtitulo}>Caminho no app</h4>
              <p className="m-0">{artigo.caminho}</p>
            </section>
            <section className="grid gap-2">
              <h4 className={subtitulo}>Passo a passo</h4>
              <ol className="m-0 grid list-decimal gap-2 ps-5">
                {artigo.passos.map((passo) => (
                  <li key={passo}>{passo}</li>
                ))}
              </ol>
            </section>
            {artigo.configurar?.length ? (
              <section className="grid gap-2">
                <h4 className={subtitulo}>Configuração</h4>
                <ul className="m-0 grid list-disc gap-2 ps-5">
                  {artigo.configurar.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            <section className="grid gap-2">
              <h4 className={subtitulo}>Como conferir</h4>
              <ul className="m-0 grid list-disc gap-2 ps-5">
                {artigo.conferir.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
            {artigo.duvidas?.length ? (
              <section className="grid gap-2">
                <h4 className={subtitulo}>Dúvidas</h4>
                <dl className="m-0 grid gap-3">
                  {artigo.duvidas.map(({ pergunta, resposta }) => (
                    <div key={pergunta} className="grid gap-1">
                      <dt className="font-semibold">{pergunta}</dt>
                      <dd className="m-0">{resposta}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
            {artigo.relacionados?.length ? (
              <nav
                aria-label="Tarefas relacionadas"
                className="grid gap-2 border-t border-borda pt-4"
              >
                <h4 className={subtitulo}>Tarefas relacionadas</h4>
                <ul className="m-0 list-none p-0">
                  {artigo.relacionados.map((id) => (
                    <li key={id}>
                      <Botao
                        peso="discreto"
                        className="text-left"
                        aoAtivar={() => definirAberto(id)}
                      >
                        {tarefasPorId.get(id)?.titulo}
                      </Botao>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
          </article>
        ) : (
          <div className="mt-3 grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo
                id="manual-busca"
                ref={busca}
                tipo="search"
                rotulo="Buscar tarefa"
                autoComplete="off"
                placeholder="Ex.: registrar evolução"
                classeEnvelope="mb-0! sm:col-span-2"
                value={consulta}
                onChange={(evento) => definirConsulta(evento.currentTarget.value)}
              />
              <SelecaoSimples
                id="manual-categoria"
                rotulo="Categoria"
                classeEnvelope="mb-0!"
                value={categoria}
                onChange={(evento) => definirCategoria(evento.currentTarget.value)}
              >
                <option value="">Todas as categorias</option>
                {CAPITULOS_MANUAL.map((capitulo) => (
                  <option key={capitulo.id} value={capitulo.id}>
                    {capitulo.titulo}
                  </option>
                ))}
              </SelecaoSimples>
              <SelecaoSimples
                id="manual-perfil"
                rotulo="Quem usa"
                classeEnvelope="mb-0!"
                value={perfil}
                onChange={(evento) => definirPerfil(evento.currentTarget.value)}
              >
                <option value="">Todos os perfis</option>
                {Object.entries(PERFIS_MANUAL).map(([id, rotulo]) => (
                  <option key={id} value={id}>
                    {rotulo}
                  </option>
                ))}
              </SelecaoSimples>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <output className="text-meta text-texto-suave">
                {resultados.length === 0
                  ? 'Nenhuma tarefa encontrada. Experimente outro termo ou limpe os filtros.'
                  : resultados.length === 1
                    ? '1 tarefa encontrada'
                    : `${resultados.length} tarefas encontradas`}
              </output>
              {consulta || categoria || perfil ? (
                <Botao peso="discreto" aoAtivar={limparFiltros}>
                  Limpar filtros
                </Botao>
              ) : null}
            </div>
            {CAPITULOS_MANUAL.map((capitulo) => {
              const tarefas = resultados.filter((resultado) => resultado.capitulo === capitulo.id);
              if (tarefas.length === 0) return null;
              return (
                <section key={capitulo.id} className="min-w-0">
                  <h3 className="m-0 border-b border-borda pb-2 font-serifada text-secao font-semibold">
                    {capitulo.titulo}
                  </h3>
                  <ul className="m-0 list-none divide-y divide-borda p-0">
                    {tarefas.map(({ tarefa }) => (
                      <li
                        key={tarefa.id}
                        className="relative grid min-h-alvo-toque gap-0.5 rounded-sistema-controle px-2 py-2 hover:bg-sistema-hoje focus-within:outline-2 focus-within:outline-sistema-foco"
                      >
                        <button
                          className="w-fit cursor-pointer text-left text-item font-semibold text-sistema-acao after:absolute after:inset-0"
                          type="button"
                          aria-describedby={`manual-resumo-${tarefa.id} manual-publico-${tarefa.id}`}
                          onClick={() => definirAberto(tarefa.id)}
                        >
                          {tarefa.titulo}
                        </button>
                        <p id={`manual-resumo-${tarefa.id}`} className="m-0 text-corpo">
                          {tarefa.resumo}
                        </p>
                        <p
                          id={`manual-publico-${tarefa.id}`}
                          className="m-0 text-meta text-texto-suave"
                        >
                          {tarefa.perfis.map((publico) => PERFIS_MANUAL[publico]).join(', ')}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </details>
    </Superficie>
  );
}
