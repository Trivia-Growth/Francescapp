import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { PrimeiroCompartilhamentoPlano } from '../packages/contracts/src/plano-http.js';
import type { ObjetivoAtual, ServicoPlanoCuidado } from './plano-cuidado.js';
import { Botao } from './componentes/ui/botao.js';
import { confirmar } from './confirmacao.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
import { semPermissao } from './api.js';
import './estilos/publicacao-plano.css';

type Props = {
  previa: (item: ObjetivoAtual) => ReactNode;
  pacienteId: string;
  itens: readonly ObjetivoAtual[];
  servico: ServicoPlanoCuidado;
  ocupado: boolean;
  aoOcupar: (valor: boolean) => void;
  aoAtualizar: (mensagem: string) => void;
  descartarAcesso: (erro: unknown) => boolean;
  primeiroPlano?: PrimeiroCompartilhamentoPlano;
  temMais?: boolean;
};
type Acao = 'aprovar' | 'publicar';
function aprovada(item: ObjetivoAtual) {
  return Boolean(
    item.registro_id && item.aprovacoes?.some((a) => a.registro_id === item.registro_id),
  );
}

export function PublicacaoPlano({
  previa,
  pacienteId,
  itens,
  servico,
  ocupado,
  aoOcupar,
  aoAtualizar,
  descartarAcesso,
  primeiroPlano,
  temMais,
}: Props) {
  const [escolha, selecionar] = useState<string[]>([]);
  const [andamento, informar] = useState('');
  const pedido = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pedido.current?.abort();
      pedido.current = null;
    },
    [],
  );
  const internas = itens.filter((i) => i.visibilidade === 'interna' && i.registro_id);
  const selecionadas = internas.filter((i) => i.registro_id && escolha.includes(i.registro_id));
  const pendentes = selecionadas.filter((i) => !aprovada(i));
  const prontas = selecionadas.filter(aprovada);
  const bloqueado = ocupado || Boolean(andamento);
  async function executar(acao: Acao) {
    const lote = acao === 'aprovar' ? pendentes : prontas;
    if (
      !lote.length ||
      bloqueado ||
      pedido.current ||
      (acao === 'publicar' && (!primeiroPlano?.pode_publicar || pendentes.length > 0))
    )
      return;
    const controle = new AbortController();
    const { signal } = controle;
    pedido.current = controle;
    aoOcupar(true);
    let feitos = 0;
    let resposta = '';
    try {
      const aprovar = acao === 'aprovar';
      const aceitou = await confirmar(
        {
          titulo: aprovar
            ? 'Aprovar as versões selecionadas?'
            : 'Publicar estas metas no Portal da família?',
          detalhe:
            (aprovar
              ? 'As metas continuam internas até a publicação. '
              : 'Todas as famílias vinculadas poderão ler o conteúdo destas metas. ') +
            lote.map((i) => `${rotuloExibicao(i.objetivo.descricao)} (v${i.versao})`).join(' · '),
          acao: aprovar ? 'Confirmar aprovação' : 'Publicar no portal',
        },
        signal,
      );
      if (!aceitou || signal.aborted) return;
      if (!aprovar && primeiroPlano?.estado === 'disponivel') {
        if (!servico.prepararPrimeiroCompartilhamento) throw new Error();
        informar('Preparando o primeiro compartilhamento…');
        const estado = await servico.prepararPrimeiroCompartilhamento(pacienteId, signal);
        if (!estado.pode_publicar || estado.estado !== 'preparando') throw new Error();
      }
      for (const item of lote) {
        if (signal.aborted) return;
        if (!item.registro_id) throw new Error();
        informar(`${(aprovar ? 'Aprovando ' : 'Publicando ') + (feitos + 1)} de ${lote.length}…`);
        if (aprovar && servico.aprovarObjetivo) {
          const carimbo = await servico.aprovarObjetivo(item.registro_id);
          if (carimbo.registro_id !== item.registro_id) throw new Error();
        } else if (!aprovar && servico.compartilharObjetivo) {
          await servico.compartilharObjetivo(
            pacienteId,
            item.objetivo_id,
            item.versao,
            item.registro_id,
            signal,
          );
        } else throw new Error();
        feitos++;
      }
      resposta = aprovar
        ? `${feitos === 1 ? 'Uma meta aprovada.' : `${feitos} metas aprovadas.`} Confira as metas antes de publicar.`
        : feitos === 1
          ? 'Uma meta publicada no Portal da família.'
          : `${feitos} metas publicadas no Portal da família.`;
    } catch (erro) {
      if (signal.aborted || (!semPermissao(erro) && descartarAcesso(erro))) return;
      resposta = `${
        (semPermissao(erro) ? 'Sem permissão para continuar. ' : 'Operação interrompida. ') + feitos
      } de ${lote.length} com confirmação. Confira a lista atualizada antes de repetir.`;
    } finally {
      if (pedido.current === controle) {
        pedido.current = null;
        informar('');
        aoOcupar(false);
        if (resposta && !signal.aborted) aoAtualizar(resposta);
      }
    }
  }
  if (!itens.length) return null;
  return (
    <section className="publicacao-plano" aria-label="Aprovação e publicação">
      <header>
        <h4>O que a família pode acompanhar?</h4>
        <span>
          {itens.filter((i) => i.visibilidade === 'publica').length} no portal ·{' '}
          {itens.filter((i) => i.visibilidade === 'interna').length} internas
          {temMais ? ' nesta página' : ''}
        </span>
      </header>
      {!itens.some((i) => i.visibilidade === 'interna') ? (
        <p>As metas desta página já estão visíveis no portal.</p>
      ) : (
        <>
          {!primeiroPlano?.pode_publicar ? (
            <p>
              {primeiroPlano
                ? 'A publicação cabe à Administração ou à coordenação habilitada do caso.'
                : 'A permissão de publicar ainda não foi confirmada.'}
            </p>
          ) : null}
          {internas.length === 0 ? (
            <p>Recarregue a página para conferir as versões internas.</p>
          ) : (
            <>
              <p>Aprove a versão revisada. Em seguida, escolha o que publicar para a família.</p>
              <fieldset disabled={bloqueado}>
                <legend className="sr-only">Metas internas</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={selecionadas.length === internas.length}
                    onChange={(e) =>
                      selecionar(
                        e.currentTarget.checked
                          ? internas.flatMap((i) => (i.registro_id ? [i.registro_id] : []))
                          : [],
                      )
                    }
                  />
                  Selecionar todas{temMais ? ' desta página' : ''}
                </label>
                {internas.map((item) => {
                  const id = item.registro_id ?? '';
                  const o = item.objetivo;
                  return (
                    <div className="publicacao-meta" key={id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={escolha.includes(id)}
                          onChange={(e) =>
                            selecionar(
                              e.currentTarget.checked
                                ? [...escolha, id]
                                : escolha.filter((s) => s !== id),
                            )
                          }
                        />
                        <span>{rotuloExibicao(o.descricao)}</span>
                        <small>
                          {aprovada(item) ? 'Aprovada' : 'Aguardando aprovação'} · v{item.versao}
                        </small>
                      </label>
                      <details>
                        <summary>Conferir conteúdo</summary>
                        {previa(item)}
                      </details>
                    </div>
                  );
                })}
              </fieldset>
              <div className="publicacao-acoes">
                <Botao
                  disabled={bloqueado || !servico.aprovarObjetivo || !pendentes.length}
                  aoAtivar={() => void executar('aprovar')}
                >
                  Aprovar selecionadas ({pendentes.length})
                </Botao>
                <Botao
                  peso="principal"
                  disabled={
                    bloqueado ||
                    !primeiroPlano?.pode_publicar ||
                    !servico.compartilharObjetivo ||
                    !prontas.length ||
                    pendentes.length > 0
                  }
                  aoAtivar={() => void executar('publicar')}
                >
                  Publicar para a família ({prontas.length})
                </Botao>
              </div>
              <output>{andamento}</output>
            </>
          )}
        </>
      )}
    </section>
  );
}
