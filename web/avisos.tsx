import { uuidSchema } from '../packages/contracts/src/comum.ts';
import { Bell } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { rotulosTipoAviso, type Aviso, type ListaAvisos } from '../packages/contracts/src/aviso.ts';
import { Botao } from './componentes/ui/botao.js';
import { hashFicha, marcarAberturaPeloClique } from './ficha-paciente.js';

/** Serviço dos avisos no aplicativo (FR-072). Implementado por `servico-avisos-http.ts`;
 * aqui só existe o contrato, para que a tela seja testável sem rede. */
export type ServicoAvisos = {
  listar(): Promise<ListaAvisos>;
  marcarLido(aviso: Pick<Aviso, 'paciente_id' | 'tipo' | 'chave_origem'>): Promise<ListaAvisos>;
};

function versaoDoRelato(chave: string) {
  if (!chave.startsWith('relato:')) return undefined;
  return uuidSchema.safeParse(chave.slice('relato:'.length)).data;
}

function formatarInstante(valor: string | null): string {
  if (!valor) return 'sem data registrada';
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return 'sem data registrada';
  return data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Chave de um aviso dentro da lista: não é identidade de registro no banco, só o bastante
 *  para rastrear qual botão de "Marcar como lido" está com a requisição em voo. */
function chaveAviso(item: Pick<Aviso, 'tipo' | 'chave_origem'>): string {
  return `${item.tipo}::${item.chave_origem}`;
}

/** Sino e lista de avisos.
 *
 * Quatro estados observáveis e distintos, porque confundi-los é o erro perigoso aqui:
 * vazio só aparece depois de uma consulta real bem-sucedida, e falha nunca é apresentada
 * como "nenhum aviso" nem reaproveita a contagem de uma consulta anterior — o indicador é
 * apagado enquanto não há resposta boa.
 *
 * O texto de cada item descreve a ORIGEM do aviso, nunca o seu teor: quem quer saber o que
 * aconteceu abre o caso, onde a autorização é verificada de novo.
 *
 * VIS-018: nenhuma frase mudou. A única diferença de comportamento é um detalhe que nunca
 * era observável — no evento de falha ao marcar como lido, a versão imperativa reabilitava
 * o botão antes de `falhar()` apagar a lista inteira (o nó era removido um instante depois
 * de voltar a ficar clicável). Aqui a lista inteira é esvaziada direto, com o mesmo
 * resultado final em tela. */
/* Desenho que `web/styles.css` (`.avisos-*`) e `web/estilos/casca.css` davam ao sino e ao
   painel, agora junto do componente. O sino muda com o lugar: pílula na barra superior e
   linha inteira da gaveta no celular (`in-[.casca-*]`). */
const classeSino = [
  'inline-flex min-h-alvo-toque min-w-alvo-toque cursor-pointer items-center gap-[0.35rem]',
  'rounded-[0.5rem] border border-(--line) bg-transparent px-[0.6rem] text-inherit',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current',
  'in-[.casca-topbar]:rounded-pilula',
  'in-[.casca-gaveta]:min-h-[56px] in-[.casca-gaveta]:w-full in-[.casca-gaveta]:justify-start',
  'in-[.casca-gaveta]:rounded-none in-[.casca-gaveta]:border-0',
  'in-[.casca-gaveta]:px-[calc(var(--spacing-sistema-4)+var(--espessura-barra-ativa))]',
].join(' ');

const classeIndicador =
  'min-w-[1.25rem] rounded-[999px] bg-(--alerta) px-[0.3rem] text-center text-(length:--texto-1) leading-[1.25rem] font-semibold text-(--white)';

const classePainel = [
  'absolute top-[calc(100%+0.4rem)] left-0 z-40 max-h-[min(60vh,28rem)] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto',
  'rounded-[0.6rem] border border-(--line) bg-(--superficie) p-[0.75rem] [box-shadow:0_10px_30px_rgb(0_0_0/12%)]',
  'in-[.casca-gaveta]:static in-[.casca-gaveta]:mx-sistema-4 in-[.casca-gaveta]:w-auto',
].join(' ');

export function TelaAvisos({
  servico,
  revisao,
  aoConcluir,
}: {
  servico: ServicoAvisos;
  revisao?: number;
  aoConcluir?: () => void;
}) {
  const [itens, definirItens] = useState<readonly Aviso[]>([]);
  const [naoLidos, definirNaoLidos] = useState(0);
  const [situacao, definirSituacao] = useState('');
  const [carregandoLista, definirCarregandoLista] = useState(false);
  const [falhou, definirFalhou] = useState(false);
  const [painelAberto, definirPainelAberto] = useState(false);
  const [pendentes, definirPendentes] = useState<ReadonlySet<string>>(new Set());

  const servicoRef = useRef(servico);
  servicoRef.current = servico;

  const aplicar = useCallback((dados: ListaAvisos) => {
    definirFalhou(false);
    definirItens(dados.itens);
    definirNaoLidos(dados.nao_lidos);
    if (dados.itens.length === 0) {
      definirSituacao('Nenhum aviso para você agora.');
    } else {
      definirSituacao(`${dados.itens.length} aviso(s) na lista.`);
    }
  }, []);

  const falhar = useCallback(() => {
    // Falha não vira lista vazia e não reaproveita contagem anterior: o indicador some e
    // a lista é esvaziada, porque "não sabemos" não é "não há".
    definirItens([]);
    definirNaoLidos(0);
    definirSituacao('Não foi possível carregar os avisos. Tente novamente.');
    definirFalhou(true);
  }, []);

  const atualizar = useCallback(async (): Promise<void> => {
    flushSync(() => {
      definirSituacao('Carregando avisos…');
      definirItens([]);
      definirNaoLidos(0);
      definirCarregandoLista(true);
      definirFalhou(false);
    });
    try {
      const dados = await servicoRef.current.listar();
      flushSync(() => {
        aplicar(dados);
        definirCarregandoLista(false);
      });
    } catch {
      flushSync(() => {
        falhar();
        definirCarregandoLista(false);
      });
    }
  }, [aplicar, falhar]);

  const marcarLido = useCallback(
    (item: Aviso) => {
      const chave = chaveAviso(item);
      flushSync(() => definirPendentes((atual) => new Set(atual).add(chave)));
      void servicoRef.current
        .marcarLido({
          paciente_id: item.paciente_id,
          tipo: item.tipo,
          chave_origem: item.chave_origem,
        })
        .then((novo) => {
          flushSync(() => {
            aplicar(novo);
            definirPendentes(new Set());
          });
        })
        .catch(() => {
          flushSync(() => {
            definirPendentes(new Set());
            falhar();
          });
        });
    },
    [aplicar, falhar],
  );

  const aoClicarSino = useCallback(() => {
    const vaiAbrir = !painelAberto;
    flushSync(() => definirPainelAberto(vaiAbrir));
    if (vaiAbrir) void atualizar();
  }, [painelAberto, atualizar]);

  useEffect(() => {
    if (revisao === undefined) return;
    let ativa = true;
    // O primeiro paint da casca não espera a consulta de avisos.
    queueMicrotask(() => {
      if (ativa)
        void atualizar().then(() => {
          if (ativa) aoConcluir?.();
        });
    });
    return () => {
      ativa = false;
    };
  }, [revisao, atualizar, aoConcluir]);

  return (
    <>
      <button
        type="button"
        id="avisos-sino"
        className={classeSino}
        aria-expanded={painelAberto}
        aria-controls="avisos-painel"
        onClick={aoClicarSino}
      >
        <Bell aria-hidden="true" className="flex-none" size={16} />
        <span>Avisos</span>{' '}
        <span id="avisos-indicador" className={classeIndicador} hidden={naoLidos <= 0}>
          {naoLidos > 0 ? String(naoLidos) : ''}
        </span>
        {naoLidos > 0 ? (
          <span className="sr-only">{naoLidos === 1 ? ' não lido' : ' não lidos'}</span>
        ) : null}
      </button>
      <div id="avisos-painel" className={classePainel} hidden={!painelAberto}>
        <p
          id="avisos-situacao"
          data-tom={falhou ? 'erro' : undefined}
          className="m-0 mb-2 text-(length:--texto-1) data-[tom=erro]:font-semibold data-[tom=erro]:text-erro"
          // biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho que a tela e as provas já usam.
          role="status"
        >
          {situacao}
        </p>
        {falhou ? (
          <Botao peso="secundario" className="mb-2" aoAtivar={() => void atualizar()}>
            Tentar novamente
          </Botao>
        ) : null}
        <ul
          id="avisos-lista"
          className="m-0 grid list-none gap-2 p-0"
          aria-busy={carregandoLista || undefined}
        >
          {itens.map((item) => {
            const chave = chaveAviso(item);
            const partes = [formatarInstante(item.instante)];
            if (item.por_substituicao) partes.push('recebido por substituição');
            if (item.lido) partes.push('lido');
            return (
              <li
                key={chave}
                className="grid gap-[0.2rem] rounded-[0.5rem] border border-(--line) p-2 data-[lido=true]:opacity-75"
                data-tipo={item.tipo}
                data-lido={String(item.lido)}
              >
                <p className="m-0 font-semibold">{rotulosTipoAviso[item.tipo]}</p>
                <p className="m-0 text-(length:--texto-1)">{partes.join(' · ')}</p>
                {item.motivo ? <p className="m-0 text-(length:--texto-1)">{item.motivo}</p> : null}
                {item.tipo === 'vinculo_profissional' && item.destino_vinculo ? (
                  <a
                    className="inline-flex min-h-alvo-toque items-center justify-self-start underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={hashFicha(item.paciente_id, item.destino_vinculo)}
                    onClick={(evento) => marcarAberturaPeloClique(evento, item.paciente_id)}
                  >
                    {item.destino_vinculo === 'tarefas' ? 'Ver tarefas' : 'Abrir caso'}
                  </a>
                ) : null}
                {item.tipo === 'relato_em_atencao' ? (
                  <a
                    className="inline-flex min-h-alvo-toque items-center justify-self-start underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={hashFicha(item.paciente_id, 'diario', versaoDoRelato(item.chave_origem))}
                    onClick={(evento) => marcarAberturaPeloClique(evento, item.paciente_id)}
                  >
                    Abrir no Diário
                  </a>
                ) : null}
                {item.tipo === 'cadastro_familia' ? (
                  <a
                    className="inline-flex min-h-alvo-toque items-center justify-self-start underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    href={hashFicha(item.paciente_id, 'gestao-caso')}
                    onClick={(evento) => marcarAberturaPeloClique(evento, item.paciente_id)}
                  >
                    Ver o que mudou
                  </a>
                ) : null}
                {item.lido ? null : (
                  <Botao
                    peso="discreto"
                    className="justify-self-start"
                    title="Tira do indicador. Não registra ciência nem encerra a pendência."
                    disabled={pendentes.has(chave)}
                    aoAtivar={() => marcarLido(item)}
                  >
                    Marcar como lido
                  </Botao>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
