/** Diálogo da aplicação sobre Radix Dialog.
 *
 *  Porta `web/ui/dialogo.ts` para React sem perder nada do que foi resolvido em 24–25/11/
 *  2026. O Radix dá portal, camada de dispensa, `aria-modal`, foco preso e inertização do
 *  resto da página. NÃO dá: centralização, teto de altura, corpo rolante com rodapé fixo,
 *  recusa de fechamento e devolução de foco sem gatilho. Tudo isso está escrito aqui.
 *
 *  Decisões que este arquivo mantém de propósito (`componentes.md` §7 e §17):
 *
 *  - CLIQUE FORA NÃO FECHA (`onInteractOutside` com `preventDefault`). Hoje não existe
 *    ouvinte de fundo em `dialogo.ts`; o Radix fecha por padrão, e isso seria mudança de
 *    comportamento no meio de um formulário preenchido.
 *  - `aoAtivar()` devolvendo `false` MANTÉM O DIÁLOGO ABERTO (risco 8). É como a validação
 *    mostra o erro no campo sem a tela sumir. O Radix fecha no clique por padrão; por isso
 *    nenhuma ação é `Dialog.Close`.
 *  - O FOCO VOLTA A QUEM ABRIU (risco 9). O Radix devolve ao `Trigger`; aqui o diálogo
 *    costuma ser aberto por código, sem gatilho, então `onCloseAutoFocus` devolve ao
 *    elemento que estava focado quando `aberto` virou verdadeiro.
 *  - `medida` continua com os três nomes em português (risco 26) e chega ao DOM como
 *    `data-medida`, que é o que as provas de tela procuram.
 *
 *  Botão: as ações do rodapé são `Botao` (`./botao.tsx`). Ele emite os mesmos ganchos de
 *  `dialogo.ts:92-95` — `data-peso` e `data-acao` — e aceita `ref`, que é o que o foco
 *  inicial do risco 8 precisa. Até 26/11/2026 eram `<button className="ui-botao">`, cru,
 *  porque este arquivo nasceu numa frente paralela antes de `botao.tsx` existir.
 */
import * as Radix from '@radix-ui/react-dialog';
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import {
  assinarBloqueioDosDialogos,
  dialogosDaSessaoBloqueados,
  DialogoDaRecuperacao,
} from '../../bloqueio-dialogos-sessao.js';
import { classesSobreposicao, Folha, type MedidaSobreposicao, useFormaSobreposicao } from './folha';
import { Botao, type PesoBotao } from './botao.js';
import { juntar } from './juntar.js';
import { useTravaRolagem } from './trava-rolagem';

export type { MedidaSobreposicao };
/** Nome histórico, preservado para quem veio de `web/ui/dialogo.ts`. */
export type MedidaDialogo = MedidaSobreposicao;

export type AcaoDialogo = {
  /** Rótulo no mesmo verbo do título. "Continuar?" não informa o que se perde. */
  rotulo: string;
  peso?: PesoBotao;
  /** Marca de leitura para provas e para quem procura a ação no DOM (`data-acao`). */
  marca?: string;
  /** Ação própria. Devolver `false` mantém o diálogo aberto (validação recusou). */
  aoAtivar?: () => boolean | undefined;
  /** Fecha o diálogo depois de `aoAtivar`. Padrão: fecha. */
  fecha?: boolean;
  /** Recebe o foco ao abrir. Em decisão, é o botão seguro. */
  focoInicial?: boolean;
  desligada?: boolean;
};

export type PedidoDialogo = {
  aberto: boolean;
  /** Chamado quando o diálogo fecha, por qualquer caminho, inclusive `Esc`. */
  aoFechar: () => void;
  /** Pode cancelar o fechamento quando um controle interno consome `Esc`. */
  aoEsc?: (evento: KeyboardEvent) => void;
  titulo: string;
  /** O que mais quem decide precisa saber antes de responder. */
  descricao?: string;
  /** `formulario` 560px, `conteudo` 720px, `decisao` 420px. No celular todas viram folha. */
  medida?: MedidaSobreposicao;
  acoes?: readonly AcaoDialogo[];
  avisoAcoes?: string;
  /** Botão de fechar no cabeçalho. Decisão nunca tem: a resposta é uma das ações. */
  comFechar?: boolean;
  classe?: string;
  children?: ReactNode;
};

export function Dialogo({
  aberto,
  aoFechar,
  aoEsc,
  titulo,
  descricao,
  medida = 'formulario',
  acoes = [],
  avisoAcoes,
  comFechar,
  classe,
  children,
}: PedidoDialogo) {
  const forma = useFormaSobreposicao();
  const classes = classesSobreposicao(forma, medida);
  const quemAbriu = useRef<HTMLElement | null>(null);
  const focoInicial = useRef<HTMLButtonElement | null>(null);

  const bloqueado = useSyncExternalStore(assinarBloqueioDosDialogos, dialogosDaSessaoBloqueados);
  const recuperacao = useContext(DialogoDaRecuperacao);
  const abertoNaTela = aberto && (!bloqueado || recuperacao);
  useTravaRolagem(abertoNaTela);

  // Quem abriu é lido na transição para aberto, antes de o Radix mover o foco.
  useEffect(() => {
    if (!aberto) return;
    const ativo = document.activeElement;
    quemAbriu.current = ativo instanceof HTMLElement ? ativo : null;
  }, [aberto]);

  const fechar = useCallback(() => aoFechar(), [aoFechar]);

  const mostrarFechar = comFechar !== false && medida !== 'decisao';
  const indiceFoco = acoes.findIndex((acao) => acao.focoInicial);
  const decisaoComHierarquia =
    medida === 'decisao' && acoes.some(({ peso }) => peso === 'principal' || peso === 'perigo');

  const cabecalho = (
    <>
      <div className="min-w-0">
        <Radix.Title className="m-0 font-serifada text-secao">{titulo}</Radix.Title>
        {descricao ? (
          <Radix.Description className={classes.descricao}>{descricao}</Radix.Description>
        ) : null}
      </div>
      {mostrarFechar ? (
        <button
          type="button"
          className={classes.fechar}
          data-acao="fechar"
          aria-label="Fechar"
          onClick={fechar}
        >
          ×
        </button>
      ) : null}
    </>
  );

  const rodape = acoes.length ? (
    <>
      {acoes.map((acao, posicao) => (
        /* Até 26/11/2026 este rodapé montava `<button className="ui-botao">`, do kit
           imperativo: foi escrito quando `botao.tsx` ainda não existia, numa frente
           paralela. Era a última classe do sistema antigo saindo no marcador de um
           componente que já vive em `componentes/ui`. */
        <Botao
          key={acao.marca ?? acao.rotulo}
          ref={posicao === indiceFoco ? focoInicial : undefined}
          className={juntar('min-w-0 max-w-full', classes.acao)}
          peso={acao.peso ?? (decisaoComHierarquia ? 'discreto' : 'secundario')}
          confirmacao={medida === 'decisao'}
          {...(acao.marca ? { marca: acao.marca } : {})}
          disabled={acao.desligada}
          aoAtivar={() => {
            // Risco 8: a recusa da validação mantém o diálogo aberto.
            if (acao.aoAtivar?.() === false) return;
            if (acao.fecha !== false) fechar();
          }}
        >
          {acao.rotulo}
        </Botao>
      ))}
      {avisoAcoes ? (
        <p className="m-0 basis-full text-meta text-sistema-texto-secundario md:order-first">
          {avisoAcoes}
        </p>
      ) : null}
    </>
  ) : null;

  return (
    <Radix.Root
      open={abertoNaTela}
      onOpenChange={(proximo) => {
        if (!proximo) fechar();
      }}
    >
      <Radix.Portal>
        {/* O fundo posiciona a folha e recebe cliques fora dela. A trava de rolagem
            é a do sistema: o Overlay do Radix injetaria um estilo bloqueado pela CSP. */}
        <div className={`${classes.fundo} pointer-events-auto`} data-forma={forma}>
          <Radix.Content
            asChild
            // Sem descrição, o Radix avisaria no console e apontaria para um id que não
            // existe; com descrição, quem manda é o `Radix.Description` acima.
            {...(descricao ? {} : { 'aria-describedby': undefined })}
            // Clique fora não fecha: era assim na camada anterior, e um formulário
            // preenchido não pode sumir por um clique de passagem.
            onInteractOutside={(evento) => evento.preventDefault()}
            onEscapeKeyDown={aoEsc}
            onOpenAutoFocus={(evento) => {
              if (indiceFoco < 0) return;
              evento.preventDefault();
              focoInicial.current?.focus();
            }}
            // Risco 9: sem gatilho, o Radix devolveria o foco a lugar nenhum.
            //
            // Achado em 27/11/2026: `onCloseAutoFocus` chega via `requestAnimationFrame`
            // do próprio Radix — sempre DEPOIS de qualquer `.then()`/`await` de quem
            // chamou `aoFechar` (microtarefa, sempre mais cedo que rAF). Quem fecha o
            // diálogo e, na sequência, decide focar outra coisa (ex.: devolver para uma
            // tela anterior após confirmar uma ação) tinha esse foco sobrescrito de volta
            // para `quemAbriu` nesta mesma rodada — mesmo depois de já ter focado o alvo
            // certo primeiro. A devolução só faz sentido quando NINGUÉM reivindicou o
            // foco nesse intervalo; se algo já moveu o foco para outro lugar, essa
            // escolha é mais recente e vale mais que a nossa.
            onCloseAutoFocus={(evento) => {
              evento.preventDefault();
              const origem = quemAbriu.current;
              const semReivindicacao =
                document.activeElement === document.body || document.activeElement === null;
              if (origem?.isConnected && semReivindicacao) origem.focus();
            }}
          >
            <Folha
              forma={forma}
              medida={medida}
              classe={classe}
              cabecalho={cabecalho}
              corpo={children}
              rodape={rodape}
            />
          </Radix.Content>
        </div>
      </Radix.Portal>
    </Radix.Root>
  );
}
