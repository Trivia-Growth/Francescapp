import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import {
  ativarAvisos,
  dispensarConvite,
  type ServicoAvisosAparelho,
  type SituacaoConvite,
  situacaoConvite,
} from './avisos-aparelho.js';
import { Botao } from './componentes/ui/botao.js';

type Etapa = SituacaoConvite | 'consultando' | 'ativando' | 'ativado' | 'falhou';

/** Item 36: convite discreto, no mesmo lugar e no mesmo desenho do convite de instalação.
 * Aparece só quando o aparelho aceita avisos, o serviço está ligado e a pessoa ainda não
 * respondeu. "Agora não" (ou recusar no navegador) não volta a perguntar neste navegador. */
export function ConviteAvisosAparelho({ servico }: { servico: ServicoAvisosAparelho }) {
  const [etapa, definirEtapa] = useState<Etapa>('consultando');

  useEffect(() => {
    const controle = new AbortController();
    situacaoConvite(servico, controle.signal).then(
      (situacao) => {
        if (!controle.signal.aborted)
          definirEtapa((etapa) =>
            etapa === 'ativando' || (etapa === 'ativado' && situacao === 'ligado')
              ? etapa
              : situacao,
          );
      },
      () => {
        if (!controle.signal.aborted) definirEtapa('indisponivel');
      },
    );
    return () => controle.abort();
  }, [servico]);

  if (etapa === 'ativado' || etapa === 'falhou')
    return (
      <output className="mb-sistema-5 block rounded-superficie border border-sistema-divisor bg-sistema-hoje px-sistema-4 py-sistema-2 text-corpo text-sistema-texto">
        {etapa === 'ativado'
          ? 'Pronto. Este aparelho vai receber os avisos.'
          : 'Não foi possível ligar os avisos agora. Tente de novo mais tarde.'}
      </output>
    );
  if (etapa !== 'convidar' && etapa !== 'ativando') return null;

  return (
    <aside
      aria-label="Convite para receber avisos"
      className="mb-sistema-5 flex flex-wrap items-center justify-between gap-x-sistema-4 gap-y-sistema-1 rounded-superficie border border-sistema-divisor bg-sistema-hoje px-sistema-4 py-sistema-2"
    >
      <div className="grid gap-sistema-1">
        <p className="m-0 text-corpo text-sistema-texto">Receber avisos neste aparelho</p>
        <p className="m-0 text-sm text-sistema-texto-secundario">
          Na tela bloqueada aparece só o tipo do aviso, sem nomes.
        </p>
      </div>
      <div className="flex flex-wrap gap-x-sistema-1">
        <Botao
          peso="discreto"
          aria-disabled={etapa === 'ativando'}
          aoAtivar={async () => {
            definirEtapa('ativando');
            const resultado = await ativarAvisos(servico);
            definirEtapa(
              resultado === 'ligado'
                ? 'ativado'
                : resultado === 'recusado'
                  ? 'dispensado'
                  : 'falhou',
            );
          }}
        >
          {etapa === 'ativando' ? 'Ativando…' : 'Ativar'}
        </Botao>
        <Botao
          peso="discreto"
          aria-disabled={etapa === 'ativando'}
          aoAtivar={() => {
            dispensarConvite();
            definirEtapa('dispensado');
            document.getElementById('titulo-casca')?.focus();
          }}
        >
          Agora não
        </Botao>
      </div>
    </aside>
  );
}

export type ControleConviteAvisos = {
  /** Preserva a montagem da mesma sessão, mas reconfere a inscrição a cada revalidação. */
  iniciar(chave: string, perfil: string, servico: ServicoAvisosAparelho): void;
  encerrar(): void;
};

export function criarControleConviteAvisos(destino: HTMLElement): ControleConviteAvisos {
  let raiz: Root | null = null;
  return {
    iniciar(chave, perfil, servico) {
      raiz ??= createRoot(destino);
      const servicoDaRevalidacao: ServicoAvisosAparelho = (pedido, sinal) => servico(pedido, sinal);
      flushSync(() =>
        raiz?.render(
          perfil === 'financeiro' ? null : (
            <ConviteAvisosAparelho key={chave} servico={servicoDaRevalidacao} />
          ),
        ),
      );
    },
    encerrar() {
      if (raiz) flushSync(() => raiz?.render(null));
    },
  };
}
