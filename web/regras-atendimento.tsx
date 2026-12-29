import { AcolhimentoInstitucional } from './acolhimento-institucional.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ItemComoFunciona } from '../packages/contracts/src/regras-atendimento.ts';
import type { ServicoRegrasAtendimento } from './servico-regras-atendimento-http.ts';
import { Botao, classesBotao } from './componentes/ui/botao.js';
import { Superficie } from './componentes/ui/superficie.js';
import { MolduraTela } from './telas/moldura-tela.js';
import { pedirReaberturaDoTour, useTourDisponivel } from './tour-estado.js';
import { ROTA_INSTALACAO } from './instalacao.js';
import { ManualDeUso } from './manual-uso.js';
import { PROPOSITO_MANUAL } from './manual-uso-conteudo.js';
import { gerarManualMarkdown } from './manual-uso-markdown.js';

const formatadorData = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long',
  timeZone: 'America/Sao_Paulo',
});

/** Ordem em que as regras aparecem. "Onde pedir ajuda" vem primeiro de propósito: FR-041 diz que
 * a pessoa deve encontrar onde pedir ajuda "sem precisar ler termos extensos". Chave que não
 * estiver nesta lista aparece depois, em ordem alfabética — o catálogo pode crescer por migration
 * sem que esta tela precise mudar. */
const ORDEM = [
  'ffcm.regras.canais',
  'ffcm.regras.funcionamento',
  'ffcm.regras.periodos',
  'ffcm.regras.diario',
];

function ordenar(itens: readonly ItemComoFunciona[]): ItemComoFunciona[] {
  return [...itens].sort((a, b) => {
    const posicaoA = ORDEM.indexOf(a.chave);
    const posicaoB = ORDEM.indexOf(b.chave);
    if (posicaoA !== posicaoB)
      return (posicaoA < 0 ? ORDEM.length : posicaoA) - (posicaoB < 0 ? ORDEM.length : posicaoB);
    return a.chave.localeCompare(b.chave, 'pt-BR');
  });
}

/** Regras de funcionamento, períodos, canais de retorno e uso do diário (FR-041).
 *
 * Somente leitura. Quem edita o texto é Administrador, na tela de configuração do sistema —
 * aqui não há formulário de propósito, para que a tela sirva igual a profissional, paciente e
 * familiar sem precisar de um caminho diferente por perfil. */
/** Os quatro textos de FR-041 nascem com uma instrução de partida, "Preencha aqui…" (migration
 * `20261119320000_regras_atendimento_publicas.sql`), para a tela não nascer vazia. Enquanto
 * ninguém a substituir, ela não pode chegar à família como se fosse a regra (tarefa 7.3). */
export function eTextoDeSemente(valor: string): boolean {
  return valor.trimStart().startsWith('Preencha aqui');
}

export function TelaRegrasAtendimento({
  servico,
  perfilGuia,
  podeEditar = false,
}: {
  servico: ServicoRegrasAtendimento;
  perfilGuia?: import('../packages/contracts/src/tour.js').Tour;
  podeEditar?: boolean;
}) {
  const [tela, definirTela] = useState<{
    itens: readonly ItemComoFunciona[];
    carregando: boolean;
    status: string;
  }>({ itens: [], carregando: true, status: 'Carregando…' });
  const geracao = useRef(0);
  const servicoRef = useRef(servico);
  servicoRef.current = servico;

  const carregar = async () => {
    const pedido = ++geracao.current;
    definirTela((anterior) => ({
      itens: anterior.itens.filter((item) => typeof item.valor === 'string'),
      carregando: true,
      status: 'Carregando…',
    }));
    try {
      const itens = await servicoRef.current.consultar();
      if (pedido !== geracao.current || document.hidden) return;
      definirTela({
        itens,
        carregando: false,
        status: itens.length === 0 ? 'As regras ainda não foram publicadas.' : '',
      });
    } catch {
      if (pedido !== geracao.current || document.hidden) return;
      definirTela({
        itens: [],
        carregando: false,
        status: 'Não foi possível carregar as regras. Tente recarregar.',
      });
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: é a montagem da tela, e só ela. A máquina lê serviço, textos e estado por referência viva, então uma lista de dependências aqui só criaria releitura a cada repintura.
  useEffect(() => {
    void carregar();
    function aoMudarVisibilidade() {
      if (!document.hidden) {
        void carregar();
      } else {
        geracao.current++;
        definirTela((anterior) => ({
          ...anterior,
          itens: anterior.itens.filter((item) => typeof item.valor === 'string'),
        }));
      }
    }
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      geracao.current++;
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
  }, []);

  const regras = ordenar(
    tela.itens.filter(
      (item) => item.chave.startsWith('ffcm.regras.') && typeof item.valor === 'string',
    ),
  );
  const acolhimento = tela.itens.filter((item) => item.chave.startsWith('ffcm.acolhimento.'));
  const ajuda = useRef<HTMLDivElement>(null);
  // J13: o tour de primeiro acesso pode ser revisto aqui; só aparece com o interruptor ligado.
  const tourDisponivel = useTourDisponivel();
  const downloadGuia = useMemo(
    () => `data:text/markdown;charset=utf-8,${encodeURIComponent(gerarManualMarkdown())}`,
    [],
  );

  return (
    <MolduraTela
      titulo="Como funciona e onde pedir ajuda"
      explicacao={PROPOSITO_MANUAL}
      acao={
        <div className="flex flex-wrap gap-x-1">
          <a
            href={ROTA_INSTALACAO}
            className={classesBotao({ peso: 'discreto', tamanho: 'linha' })}
          >
            Instalar o app
          </a>
          <a
            href={downloadGuia}
            download="francescapp-guia-para-ia.md"
            className={classesBotao({ peso: 'discreto', tamanho: 'linha' })}
          >
            Baixar guia para IA (.md)
          </a>
          {regras.length > 0 ? (
            <Botao peso="discreto" tamanho="linha" aoAtivar={() => ajuda.current?.focus()}>
              Ir para regras e canais de ajuda
            </Botao>
          ) : null}
          {tourDisponivel ? (
            <Botao
              peso="discreto"
              tamanho="linha"
              marca="rever-tour"
              aoAtivar={pedirReaberturaDoTour}
            >
              Rever o tour
            </Botao>
          ) : null}
          <Botao
            peso="discreto"
            tamanho="linha"
            disabled={tela.carregando}
            aoAtivar={() => void carregar()}
          >
            Recarregar
          </Botao>
        </div>
      }
      status={tela.status}
      ocupado={tela.carregando}
      antes={<ManualDeUso perfilGuia={perfilGuia} />}
    >
      <AcolhimentoInstitucional
        itens={acolhimento}
        podeEditar={podeEditar && !tela.carregando && !tela.status.startsWith('Não foi possível')}
      />
      <div ref={ajuda} tabIndex={-1} className="grid gap-4 focus-visible:outline-2">
        {regras.map((item) => {
          if (typeof item.valor !== 'string') return null;
          const quando = new Date(item.atualizado_em);
          if (eTextoDeSemente(item.valor))
            return (
              <Superficie key={item.chave} titulo={item.rotulo}>
                <p className="m-0 max-w-[68ch] text-texto-suave" data-semente="">
                  A equipe ainda não publicou este texto.
                </p>
                {podeEditar ? (
                  <p className="mt-3 mb-0 max-w-[68ch] text-(length:--texto-1)">
                    Este ainda é o texto de partida, oculto para quem não administra. Escreva o
                    definitivo em{' '}
                    <a href="#administracao/configuracao">Administração → Configuração</a>.
                  </p>
                ) : null}
              </Superficie>
            );
          return (
            <Superficie key={item.chave} titulo={item.rotulo}>
              <p className="m-0 max-w-[68ch] whitespace-pre-line">{item.valor}</p>
              {Number.isNaN(quando.getTime()) ? null : (
                <p className="mt-3 mb-0 text-(length:--texto-1) text-texto-suave">
                  {`Atualizado em ${formatadorData.format(quando)}.`}
                </p>
              )}
            </Superficie>
          );
        })}
      </div>
    </MolduraTela>
  );
}
