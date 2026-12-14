import { DicaContextual } from './componentes/ui/dica-contextual.js';
import { Bell } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type {
  CursorAvisosFamilia,
  ListaAvisosFamilia,
  MarcarAvisoFamilia,
} from '../packages/contracts/src/aviso-familia.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { hashFicha } from './ficha-paciente.js';

export type AcessoAvisosFamilia = {
  consultar: (
    cursor: CursorAvisosFamilia | null,
    sinal: AbortSignal,
  ) => Promise<ListaAvisosFamilia>;
  marcar: (
    aviso: MarcarAvisoFamilia,
    cursor: CursorAvisosFamilia | null,
    sinal: AbortSignal,
  ) => Promise<ListaAvisosFamilia>;
  aoPerderAcesso: (erro: unknown) => void;
};

type Tipo = MarcarAvisoFamilia['tipo'];
type Estado =
  | { fase: 'carregando' | 'erro' | 'indisponivel' }
  | {
      fase: 'pronto';
      lista: ListaAvisosFamilia;
    };

const textos: Record<Tipo, { titulo: string; acao: string; secao: string }> = {
  retorno_relato: {
    titulo: 'A equipe respondeu ao seu relato',
    acao: 'Ver resposta',
    secao: 'diario',
  },
  documento_publicado: {
    titulo: 'Há um documento compartilhado com você',
    acao: 'Ver documento',
    secao: 'documentos',
  },
  compromisso: {
    titulo: 'Sua agenda tem uma atualização',
    acao: 'Ver agenda',
    secao: 'agenda-familiar',
  },
  plano_revisado: {
    titulo: 'A equipe revisou o plano de cuidado',
    acao: 'Ver plano',
    secao: 'plano',
  },
  plano_compartilhado: {
    titulo: 'A equipe compartilhou o plano de cuidado',
    acao: 'Ver plano',
    secao: 'plano',
  },
  relatorio_mensal: {
    titulo: 'O relatório do mês chegou',
    acao: 'Ler relatório',
    secao: 'relatorio-mensal',
  },
  remarcacao_expirada: {
    titulo: 'Seu pedido de remarcação expirou sem resposta',
    acao: 'Ver agenda',
    secao: 'agenda-familiar',
  },
};

const formatarData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' });

export function AvisosFamilia({
  acesso,
  pacienteId,
  secoes,
}: {
  acesso: AcessoAvisosFamilia;
  pacienteId: string;
  secoes: readonly string[];
}) {
  const [estado, definirEstado] = useState<Estado>({ fase: 'carregando' });
  const [aberto, definirAberto] = useState(false);
  const [marcando, definirMarcando] = useState(false);
  const [feedback, definirFeedback] = useState('');
  const [paginas, definirPaginas] = useState<readonly (CursorAvisosFamilia | null)[]>([null]);
  const pedido = useRef<AbortController>(null);
  const sino = useRef<HTMLButtonElement>(null);
  const painelId = useId();
  const tituloId = useId();
  const lista = estado.fase === 'pronto' ? estado.lista : undefined;
  const naoLidos = lista?.nao_lidos ?? 0;
  const proximo = lista?.proximo_cursor;
  const cursorAtual = paginas.at(-1) ?? null;

  const carregar = useCallback(
    async (cursor: CursorAvisosFamilia | null, aviso?: MarcarAvisoFamilia) => {
      pedido.current?.abort();
      const controlador = new AbortController();
      pedido.current = controlador;
      const { signal } = controlador;
      definirMarcando(Boolean(aviso));
      definirFeedback('');
      if (!aviso) definirEstado({ fase: 'carregando' });
      try {
        const lista = aviso
          ? await acesso.marcar(aviso, cursor, signal)
          : await acesso.consultar(cursor, signal);
        if (signal.aborted) return;
        definirEstado({ fase: 'pronto', lista });
        if (aviso) definirFeedback('Aviso marcado como lido.');
      } catch (erro) {
        if (signal.aborted) return;
        if (aviso && erro instanceof FalhaApi && erro.status === 403) {
          // A publicação pode ter sido retirada entre a lista e a ação.
          void carregar(cursor);
          return;
        }
        if (erro instanceof FalhaApi && [401, 403].includes(erro.status)) {
          definirEstado({ fase: 'indisponivel' });
          acesso.aoPerderAcesso(erro);
          return;
        }
        definirEstado({
          fase: erro instanceof FalhaApi && erro.status === 404 ? 'indisponivel' : 'erro',
        });
      } finally {
        if (!signal.aborted) definirMarcando(false);
      }
    },
    [acesso],
  );

  useEffect(() => {
    void carregar(null);
    return () => pedido.current?.abort();
  }, [carregar]);

  if (estado.fase === 'indisponivel') return null;

  return (
    <div
      className="avisos-familia"
      onKeyDown={(evento) => {
        if (aberto && evento.key === 'Escape') {
          evento.stopPropagation();
          definirAberto(false);
          sino.current?.focus();
        }
      }}
    >
      <Botao
        ref={sino}
        peso="secundario"
        className="avisos-familia-sino"
        rotuloLeitura={
          naoLidos > 0
            ? `Avisos ${naoLidos} ${naoLidos === 1 ? 'não lido' : 'não lidos'}`
            : 'Avisos'
        }
        aria-expanded={aberto}
        aria-controls={painelId}
        aoAtivar={() => {
          definirAberto(!aberto);
          if (!aberto && estado.fase !== 'carregando' && !marcando) {
            definirPaginas([null]);
            void carregar(null);
          }
        }}
      >
        <Bell size={18} aria-hidden="true" />
        Avisos
        {naoLidos > 0 ? (
          <span className="avisos-familia-contador" aria-hidden="true">
            {naoLidos}
          </span>
        ) : null}
      </Botao>
      <DicaContextual dica="avisosFamilia" rotulo="Avisos" />
      <section
        id={painelId}
        aria-labelledby={tituloId}
        className="portal-familia-cartao avisos-familia-central"
        hidden={!aberto}
      >
        <h2 id={tituloId}>Central de avisos</h2>
        <output className="avisos-familia-status">
          {estado.fase === 'carregando'
            ? 'Carregando seus avisos…'
            : estado.fase === 'erro'
              ? 'Não conseguimos abrir seus avisos agora.'
              : lista?.itens.length === 0
                ? 'Você ainda não tem avisos.'
                : feedback}
        </output>
        {estado.fase === 'erro' ? (
          <Botao peso="secundario" aoAtivar={() => void carregar(cursorAtual)}>
            Tentar novamente
          </Botao>
        ) : null}
        {lista?.itens.length ? (
          <ul className="portal-familia-lista" aria-busy={marcando || undefined}>
            {lista.itens.map(({ tipo, origem_id, versao, instante, lido }) => {
              const { titulo, acao, secao } = textos[tipo];
              return (
                <li key={`${tipo}:${origem_id}:${versao}`} className="avisos-familia-item">
                  <div>
                    <strong>{titulo}</strong>
                    <div className="portal-familia-meta">
                      <time dateTime={instante}>{formatarData.format(new Date(instante))}</time>
                      {' · '}
                      {lido ? 'Lido' : 'Não lido'}
                    </div>
                  </div>
                  <div className="avisos-familia-acoes">
                    {secoes.includes(secao) ? (
                      <a
                        className="portal-familia-link"
                        href={hashFicha(
                          pacienteId,
                          secao,
                          tipo === 'retorno_relato' || tipo === 'documento_publicado'
                            ? origem_id
                            : undefined,
                        )}
                        data-atalho-do-portal
                      >
                        {acao}
                      </a>
                    ) : null}
                    {lido ? null : (
                      <Botao
                        peso="discreto"
                        disabled={marcando}
                        aoAtivar={() => {
                          sino.current?.focus({ preventScroll: true });
                          void carregar(cursorAtual, { tipo, origem_id, versao });
                        }}
                      >
                        Marcar como lido
                      </Botao>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
        {lista && (paginas.length > 1 || proximo) ? (
          <div className="avisos-familia-acoes">
            {paginas.length > 1 ? (
              <Botao
                peso="secundario"
                disabled={marcando}
                aoAtivar={() => {
                  const anteriores = paginas.slice(0, -1);
                  definirPaginas(anteriores);
                  sino.current?.focus({ preventScroll: true });
                  void carregar(anteriores.at(-1) ?? null);
                }}
              >
                Voltar
              </Botao>
            ) : null}
            {proximo ? (
              <Botao
                peso="secundario"
                disabled={marcando}
                aoAtivar={() => {
                  definirPaginas([...paginas, proximo]);
                  sino.current?.focus({ preventScroll: true });
                  void carregar(proximo);
                }}
              >
                Mais antigos
              </Botao>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
