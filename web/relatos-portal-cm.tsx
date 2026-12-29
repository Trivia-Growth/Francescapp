/* Jornada #59, 2B: o CM titular, ou a Administradora, vê os relatos que a família enviou pelo
 * Portal e os incorpora à Anamnese, na seção "Relato da família durante o caso".
 *
 * Princípios do dono: um passo de cada vez (lista → ler → confirmar → pronto), ajuda clara e tom
 * delicado. O servidor decide alçada e idempotência; a tela não guarda texto fora da memória e
 * descarta respostas antigas na troca de caso ou de sessão (a chave remonta o componente).
 * 403 e 404 dão a mesma mensagem e não derrubam a sessão; só 401 pede novo acesso. */
import {
  cloneElement,
  type ReactElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type {
  IncorporacaoRelatoPortal,
  ListaRelatosPortal,
  RelatoParaIncorporar,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import {
  formatarOriginalRelatoPortal,
  secaoRelatoPortal,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import { FalhaApi } from './api.js';
import {
  assinarBloqueioDosDialogos,
  dialogosDaSessaoBloqueados,
} from './bloqueio-dialogos-sessao.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';

const formato = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const quando = (instante: string) => formato.format(new Date(instante)).replace(', ', ' às ');
const codigo = (erro: unknown) => (erro instanceof FalhaApi ? erro.codigo : '');
const sessaoPerdida = (erro: unknown) =>
  erro instanceof FalhaApi && (erro.status === 401 || erro.exigeReautenticacao);

const semAlcada =
  'Quem incorpora relatos da família é o case manager titular do caso ou a Administradora.';

export type ServicoRelatosPortal = {
  listar(sinal: AbortSignal): Promise<ListaRelatosPortal>;
  ler(relatoId: string, sinal: AbortSignal): Promise<RelatoParaIncorporar>;
  incorporar(relatoId: string, sinal: AbortSignal): Promise<IncorporacaoRelatoPortal>;
};

type Fase =
  | { tipo: 'lista' }
  | { tipo: 'relato'; lido: RelatoParaIncorporar }
  | { tipo: 'confirmar'; lido: RelatoParaIncorporar }
  | { tipo: 'gravando'; lido: RelatoParaIncorporar };

export function PainelRelatosPortal({
  servico,
  acessoPerdido,
  aoIncorporar,
}: {
  servico: ServicoRelatosPortal;
  acessoPerdido: (erro: unknown) => boolean;
  aoIncorporar: () => void;
}) {
  const [aberto, definirAberto] = useState(false);
  const [itens, definirItens] = useState<ListaRelatosPortal['itens'] | null>(null);
  const [fase, definirFase] = useState<Fase>({ tipo: 'lista' });
  const [mensagem, definirMensagem] = useState('');
  const [falhou, definirFalhou] = useState(false);
  const [semPermissao, definirSemPermissao] = useState(false);
  const [recarga, definirRecarga] = useState(0);
  const pedido = useRef<AbortController | null>(null);
  const gravacao = useRef<AbortController | null>(null);
  const [incorporando, definirIncorporando] = useState(false);
  const detalhes = useRef<HTMLDetailsElement>(null);
  const revisaoDaLeitura = useRef(0);
  const acessoEmRetomada = useSyncExternalStore(
    assinarBloqueioDosDialogos,
    dialogosDaSessaoBloqueados,
  );
  const titulo = useRef<HTMLHeadingElement>(null);
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const perder = useRef(acessoPerdido);
  perder.current = acessoPerdido;

  const novoPedido = () => {
    pedido.current?.abort();
    const controle = new AbortController();
    pedido.current = controle;
    return controle;
  };
  useEffect(
    () => () => {
      pedido.current?.abort();
      gravacao.current?.abort();
    },
    [],
  );

  useLayoutEffect(() => {
    if (!acessoEmRetomada) return;
    revisaoDaLeitura.current += 1;
    pedido.current?.abort();
    if (detalhes.current) detalhes.current.open = false;
    definirAberto(false);
    definirItens(null);
    definirFase({ tipo: 'lista' });
    definirMensagem('');
    definirSemPermissao(false);
    definirFalhou(false);
  }, [acessoEmRetomada]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `recarga` é o gatilho de "Tentar novamente" e da lista depois de incorporar.
  useEffect(() => {
    if (!aberto || acessoEmRetomada) return;
    const controle = novoPedido();
    definirFalhou(false);
    servicoAtual.current
      .listar(controle.signal)
      .then((lista) => {
        if (!controle.signal.aborted) definirItens(lista.itens);
      })
      .catch((erro: unknown) => {
        if (controle.signal.aborted) return;
        if (sessaoPerdida(erro) && perder.current(erro)) return;
        // 403/404: não é o CM titular (ou o caso saiu da alçada). Explica, sem tentar de novo.
        if (erro instanceof FalhaApi && (erro.status === 403 || erro.status === 404))
          return definirSemPermissao(true);
        definirFalhou(true);
      });
  }, [aberto, acessoEmRetomada, recarga]);

  useEffect(() => {
    if (fase.tipo !== 'lista') titulo.current?.focus();
  }, [fase.tipo]);

  const recusa = (erro: unknown, padrao: string) => {
    if (sessaoPerdida(erro) && perder.current(erro)) return;
    definirMensagem(padrao);
  };

  const abrirRelato = async (id: string) => {
    const controle = novoPedido();
    definirMensagem('Abrindo o relato…');
    try {
      const lido = await servico.ler(id, controle.signal);
      if (controle.signal.aborted) return;
      definirMensagem('');
      definirFase({ tipo: 'relato', lido });
    } catch (erro) {
      if (controle.signal.aborted) return;
      recusa(erro, 'Não foi possível abrir este relato agora.');
    }
  };

  const incorporar = async (lido: RelatoParaIncorporar) => {
    if (gravacao.current || acessoEmRetomada) return;
    pedido.current?.abort();
    const controle = new AbortController();
    gravacao.current = controle;
    const revisao = revisaoDaLeitura.current;
    definirIncorporando(true);
    definirFase({ tipo: 'gravando', lido });
    definirMensagem('Incorporando…');
    try {
      const recibo = await servico.incorporar(lido.relato.id, controle.signal);
      if (controle.signal.aborted) return;
      if (revisao === revisaoDaLeitura.current) {
        definirMensagem(
          recibo.repeticao
            ? `Este relato já estava na Anamnese (versão ${recibo.anamnese_versao}).`
            : `Pronto. O relato agora faz parte da Anamnese (versão ${recibo.anamnese_versao}).`,
        );
        definirFase({ tipo: 'lista' });
      }
      definirRecarga((n) => n + 1);
      if (!recibo.repeticao) aoIncorporar();
    } catch (erro) {
      if (controle.signal.aborted) return;
      if (revisao !== revisaoDaLeitura.current) {
        if (sessaoPerdida(erro)) perder.current(erro);
        return;
      }
      definirFase({ tipo: 'confirmar', lido });
      if (codigo(erro) === 'conflito_versao')
        return recusa(
          erro,
          'A Anamnese foi atualizada enquanto você lia. Você pode incorporar de novo.',
        );
      if (codigo(erro) === 'anamnese_cheia')
        return recusa(erro, 'A Anamnese está cheia. Remova texto dela antes de incorporar.');
      if (erro instanceof FalhaApi && (erro.status === 403 || erro.status === 404))
        return recusa(erro, semAlcada);
      recusa(erro, 'Não foi possível incorporar agora. Tente de novo em instantes.');
    } finally {
      gravacao.current = null;
      if (!controle.signal.aborted) definirIncorporando(false);
    }
  };

  const recebido = fase.tipo === 'lista' ? null : fase.lido;
  return (
    <details
      ref={detalhes}
      hidden={acessoEmRetomada}
      className="anamnese-canal rounded-superficie border border-sistema-divisor"
      onToggle={(evento) => {
        const abrir = evento.currentTarget.open && !acessoEmRetomada;
        definirAberto(abrir);
        if (abrir) return;
        revisaoDaLeitura.current += 1;
        pedido.current?.abort();
        definirItens(null);
        definirFase({ tipo: 'lista' });
        definirMensagem('');
      }}
    >
      <summary className="cursor-pointer text-item text-sistema-acao">
        Relatos enviados pela família
      </summary>
      <div className="grid max-w-texto gap-sistema-3 p-sistema-4">
        {fase.tipo === 'lista' ? (
          semPermissao ? (
            <p className="m-0 text-sistema-texto-secundario">{semAlcada}</p>
          ) : falhou ? (
            <>
              <p className="m-0">Não foi possível abrir os relatos agora.</p>
              <Botao
                peso="secundario"
                className="justify-self-start"
                aoAtivar={() => definirRecarga((n) => n + 1)}
              >
                Tentar novamente
              </Botao>
            </>
          ) : itens === null ? (
            aberto ? (
              <Esqueleto ocupado />
            ) : null
          ) : itens.length === 0 ? (
            <p className="m-0 text-sistema-texto-secundario">
              A família ainda não enviou relatos pelo Portal.
            </p>
          ) : (
            <ul className="m-0 grid list-none gap-sistema-2 p-0">
              {itens.map((item) => (
                <li
                  key={item.id}
                  className="grid gap-sistema-1 rounded-superficie bg-sistema-superficie p-sistema-3"
                >
                  <p className="m-0">
                    Enviado pelo Portal da família em{' '}
                    <time dateTime={item.recebido_em}>{quando(item.recebido_em)}</time>
                  </p>
                  <p className="m-0 text-meta text-sistema-texto-secundario">
                    {item.incorporacao
                      ? `Já está na Anamnese (versão ${item.incorporacao.anamnese_versao})`
                      : 'Novo: ainda não está na Anamnese'}
                  </p>
                  <Botao
                    peso="secundario"
                    className="justify-self-start"
                    aoAtivar={() => void abrirRelato(item.id)}
                  >
                    Ler relato
                  </Botao>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {recebido ? (
          <section className="grid gap-sistema-3" aria-labelledby="relato-portal-titulo">
            <h3
              id="relato-portal-titulo"
              ref={titulo}
              tabIndex={-1}
              className="m-0 text-corpo font-semibold"
            >
              {fase.tipo === 'relato'
                ? `Relato enviado em ${quando(recebido.relato.recebido_em)}`
                : 'Incorporar este relato?'}
            </h3>
            {fase.tipo === 'relato' ? (
              <>
                <p className="m-0 whitespace-pre-wrap wrap-anywhere">
                  {formatarOriginalRelatoPortal(recebido.relato)}
                </p>
                {recebido.incorporacao ? (
                  <p className="m-0 text-meta text-sistema-texto-secundario">
                    Este relato já está na Anamnese (versão {recebido.incorporacao.anamnese_versao}
                    ).
                  </p>
                ) : (
                  <>
                    <p className="m-0 text-meta text-sistema-texto-secundario">
                      Incorporar copia este relato para a Anamnese, em “{secaoRelatoPortal}”, com a
                      origem e a data do envio. Você pode editar depois; o relato original continua
                      guardado como a família enviou.
                    </p>
                    <Botao
                      peso="principal"
                      className="justify-self-start"
                      aoAtivar={() => {
                        definirMensagem('');
                        definirFase({ tipo: 'confirmar', lido: recebido });
                      }}
                    >
                      Incorporar à Anamnese
                    </Botao>
                  </>
                )}
              </>
            ) : (
              <>
                <p className="m-0">
                  O relato vai entrar em <strong>Anamnese › {secaoRelatoPortal}</strong>. O original
                  não muda.
                </p>
                <div className="flex flex-wrap gap-sistema-2">
                  <Botao
                    peso="principal"
                    salvando={fase.tipo === 'gravando'}
                    disabled={incorporando}
                    aoAtivar={() => void incorporar(recebido)}
                  >
                    Incorporar
                  </Botao>
                  <Botao
                    peso="discreto"
                    disabled={fase.tipo === 'gravando'}
                    aoAtivar={() => {
                      definirMensagem('');
                      definirFase({ tipo: 'relato', lido: recebido });
                    }}
                  >
                    Voltar
                  </Botao>
                </div>
              </>
            )}
            {fase.tipo === 'relato' ? (
              <Botao
                peso="discreto"
                className="justify-self-start"
                aoAtivar={() => {
                  definirMensagem('');
                  definirFase({ tipo: 'lista' });
                }}
              >
                Voltar à lista
              </Botao>
            ) : null}
          </section>
        ) : null}
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho de leitura que as telas já usam. */}
        <p role="status" aria-live="polite" className="m-0 text-meta empty:hidden">
          {mensagem}
        </p>
      </div>
    </details>
  );
}

/** Painel acima da Anamnese. Depois de uma incorporação nova, a Anamnese é remontada para
 * mostrar a versão que acabou de ser gravada. */
export function AnamneseComRelatosPortal({
  servico,
  acessoPerdido,
  anamnese,
}: {
  servico: ServicoRelatosPortal;
  acessoPerdido: (erro: unknown) => boolean;
  anamnese: ReactElement;
}) {
  const [versao, definirVersao] = useState(0);
  return (
    <>
      <PainelRelatosPortal
        servico={servico}
        acessoPerdido={acessoPerdido}
        aoIncorporar={() => definirVersao((n) => n + 1)}
      />
      {cloneElement(anamnese, { key: `anamnese-${versao}` })}
    </>
  );
}
