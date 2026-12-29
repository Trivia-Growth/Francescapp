import { useLayoutEffect, useRef, useState } from 'react';
import type { PaginaAnotacoes } from '../packages/contracts/src/anotacoes-ajustes.js';
import { formatarDataAnotacao } from './anotacoes-ajustes.js';
import { Botao } from './componentes/ui/botao.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { listarAnotacoes } from './servico-anotacoes-ajustes.js';

export function AnotacoesAdministracao({ sessao }: { sessao: string }) {
  const [aberto, abrir] = useState(false);
  const [pagina, definirPagina] = useState<PaginaAnotacoes | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [erro, definirErro] = useState(false);
  const pedido = useRef<AbortController | null>(null);

  useLayoutEffect(() => () => pedido.current?.abort(), []);

  function fechar() {
    pedido.current?.abort();
    pedido.current = null;
    definirPagina(null);
    definirErro(false);
    definirOcupado(false);
    abrir(false);
  }

  async function consultar() {
    if (pedido.current) return;
    const controle = new AbortController();
    pedido.current = controle;
    definirOcupado(true);
    definirErro(false);
    abrir(true);
    try {
      const resultado = await listarAnotacoes(
        sessao,
        controle.signal,
        pagina?.proxima ?? undefined,
      );
      if (!controle.signal.aborted)
        definirPagina({
          itens: [...(pagina?.itens ?? []), ...resultado.itens],
          proxima: resultado.proxima,
        });
    } catch {
      if (!controle.signal.aborted) definirErro(true);
    } finally {
      if (pedido.current === controle) {
        pedido.current = null;
        definirOcupado(false);
      }
    }
  }

  return (
    <>
      <Botao peso="discreto" aoAtivar={() => void consultar()}>
        Anotações da apresentação
      </Botao>
      <Dialogo
        aberto={aberto}
        aoFechar={fechar}
        titulo="Anotações da apresentação"
        descricao="Ajustes enviados à Administração, do mais recente ao mais antigo. Horário de Brasília."
        medida="conteudo"
        acoes={[{ rotulo: 'Fechar' }]}
      >
        <div className="grid min-w-0 gap-sistema-3">
          {pagina?.itens.length === 0 ? <p>Nenhuma anotação recebida.</p> : null}
          {pagina?.itens.map((nota) => (
            <article
              key={nota.ordem}
              className="min-w-0 wrap-anywhere border-b border-sistema-divisor pb-sistema-3"
            >
              <strong>{nota.tela}</strong>
              <p className="m-0 text-meta text-sistema-texto-secundario">
                {formatarDataAnotacao(nota.data)} · {nota.autor}
              </p>
              <p className="m-0 mt-sistema-2 whitespace-pre-wrap">{nota.texto}</p>
            </article>
          ))}
          {ocupado ? <output>Consultando anotações…</output> : null}
          {erro ? (
            <p role="alert">Não foi possível consultar as anotações da apresentação.</p>
          ) : null}
          {!ocupado && (erro || pagina?.proxima) ? (
            <Botao peso="secundario" aoAtivar={() => void consultar()}>
              {erro ? 'Tentar novamente' : 'Carregar mais'}
            </Botao>
          ) : null}
        </div>
      </Dialogo>
    </>
  );
}
