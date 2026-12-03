import { QueryClient, type QueryKey, QueryObserver } from '@tanstack/react-query';
import { aoEsquecerSessao } from './api.ts';

/** O cache de LEITURAS da aplicação (decisão 2 do plano visual de 27/11/2026: TanStack
 *  Query só para leituras, em lugar da camada própria do PLANO tópico 8). Envios continuam
 *  nas máquinas de cada tela, com chave de idempotência; aqui só se guarda o que foi lido.
 *
 *  Usam este módulo os catálogos administrados (Estado emocional, piloto; Papéis declarados
 *  e Modelo da ficha de plantão, fatia 9a), e Equipe, Plano de cuidado e Auditoria (fatia
 *  9b, com política própria). Ele é carregado com a tela, não na abertura, e se registra em
 *  `api.ts` para ser esquecido junto com a sessão.
 *
 *  O controle de segurança é o descarte por identidade, em três camadas:
 *  1. a chave começa SEMPRE pela conta e pela sessão (`chaveDaSessao`), então uma conta
 *     nunca encontra a entrada da outra;
 *  2. pedir chave de outra identidade apaga o cache inteiro antes de devolver a chave;
 *  3. `ClienteFFCM.limpar()` (revogação, novo acesso, fim da saída) e o início de `sair`
 *     chamam `clear()`, que também cancela as consultas em voo — a resposta atrasada da
 *     conta anterior cai numa consulta que não está mais no cache.
 *
 *  Nada vai para disco: não há persistência, de propósito. */
export const clienteConsultas = new QueryClient({
  defaultOptions: {
    queries: {
      // Recusa de acesso não se repete: 401/403 derrubam a tela na hora.
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

export type IdentidadeConsulta = { usuario_id: string; session_id: string };

let dono: string | null = null;

export function esquecerConsultas(): void {
  dono = null;
  clienteConsultas.clear();
}

/** A chave de um recurso lido por esta identidade. Mudou a identidade, o cache da
 *  anterior é apagado antes — inclusive o que ainda estava em voo. */
export function chaveDaSessao(identidade: IdentidadeConsulta, ...recurso: string[]): QueryKey {
  const atual = `${identidade.usuario_id}|${identidade.session_id}`;
  if (dono !== atual) {
    clienteConsultas.clear();
    dono = atual;
  }
  return ['sessao', identidade.usuario_id, identidade.session_id, ...recurso];
}

/** Uma leitura guardada por identidade, no formato que a máquina dos catálogos usa
 *  (`LeituraRetida` em `telas/catalogo-administrado.tsx`).
 *
 *  `consultar` vai ao servidor (`staleTime: 0`, o padrão) — é o que Atualizar, salvar e
 *  repetir chamam —, mas consultas simultâneas da mesma chave viram um GET só. Leituras não
 *  clínicas podem pedir `staleTime` (plano de otimização de 03/12/2026, item 5). `retida`
 *  devolve o que a identidade já leu, e `descartar` esquece a entrada (recusa de acesso).
 *
 *  Políticas de retenção (a entrada some sempre antes com a identidade):
 *  - catálogos de vocabulário: 5 min desde a última leitura (`gcTime` padrão); a volta
 *    não relê;
 *  - Equipe e Plano de cuidado: 60 s; a volta mostra o guardado e relê em seguida;
 *  - Auditoria: `gcTime: 0`, nada guardado, só a consulta em voo é compartilhada. */
export function leituraPorSessao<D>(
  identidade: IdentidadeConsulta,
  recurso: readonly string[],
  consultar: (sinal: AbortSignal) => Promise<D>,
  /** Quanto a entrada sobrevive depois da última leitura. Equipe e Plano de cuidado
   *  usam 60 s (decisão da fatia 9b); `0` não guarda nada além da consulta em voo. */
  gcTime?: number,
  /** Por quanto tempo `consultar` entrega o já lido sem voltar ao servidor. Só leituras não
   *  clínicas da casca (equipe, sondagens de disponibilidade, configuração) passam
   *  `NOVIDADE_NAO_CLINICA_MS` de `main.ts`; o resto continua relendo sempre (`0`). */
  staleTime = 0,
) {
  // A troca de identidade é conferida a CADA consulta, não só na criação: se outra
  // identidade passou pelo cache nesse meio-tempo, `chaveDaSessao` o apaga antes de esta
  // ler. Ler e esquecer usam a chave pura, sem esse efeito: uma tela já desmontada de outra
  // identidade, ao descartar o que era seu, não pode apagar o cache da identidade atual.
  const queryKey = chaveDaSessao(identidade, ...recurso);
  return {
    consultar: async (sinal?: AbortSignal) => {
      sinal?.throwIfAborted();
      const chave = chaveDaSessao(identidade, ...recurso);
      const politica = { staleTime, ...(gcTime === undefined ? {} : { gcTime }) };
      // A Carteira, a Home e a intenção podem consumir a mesma promessa. O TanStack
      // cancela o transporte só quando sai o último observador.
      const liberar = sinal
        ? new QueryObserver(clienteConsultas, {
            queryKey: chave,
            enabled: false,
            ...politica,
          }).subscribe(() => {})
        : undefined;
      const abandonar = () => {
        // Dá à navegação do mesmo gesto a oportunidade de assumir a leitura em voo.
        if (liberar) queueMicrotask(liberar);
      };
      sinal?.addEventListener('abort', abandonar, { once: true });
      try {
        const dado = await clienteConsultas.fetchQuery({
          queryKey: chave,
          queryFn: ({ signal }) => consultar(signal),
          ...politica,
        });
        sinal?.throwIfAborted();
        return dado;
      } finally {
        sinal?.removeEventListener('abort', abandonar);
        liberar?.();
      }
    },
    leitura: {
      retida: (idadeMaximaMs?: number) => {
        const estado = clienteConsultas.getQueryState<D>(queryKey);
        // Uma releitura em voo ou mal-sucedida pode adiar a coleta do TanStack.
        // Apenas uma resposta bem-sucedida renova a janela de exibição da página.
        if (
          idadeMaximaMs !== undefined &&
          estado &&
          Date.now() - estado.dataUpdatedAt >= idadeMaximaMs
        )
          return undefined;
        return estado?.data;
      },
      descartar: () => clienteConsultas.removeQueries({ queryKey, exact: true }),
    },
  };
}

export function descartarGrupoDeLeituras(
  identidade: IdentidadeConsulta,
  ...recurso: string[]
): void {
  clienteConsultas.removeQueries({ queryKey: chaveDaSessao(identidade, ...recurso) });
}

export function descartarLeiturasDoCaso(identidade: IdentidadeConsulta, id: string): void {
  clienteConsultas.removeQueries({
    queryKey: chaveDaSessao(identidade),
    predicate: ({ queryKey }) => queryKey.slice(3).includes(id),
  });
}

/** A chave da primeira página da Equipe (`concessao-equipe.tsx`), descartada por
 *  `convidar-equipe.tsx` depois de cada convite. */
export const RECURSO_EQUIPE = ['admin', 'equipe'] as const;

/** Esquece uma leitura desta identidade: chamada depois de uma escrita que a envelhece. */
export function descartarLeitura(identidade: IdentidadeConsulta, ...recurso: string[]): void {
  clienteConsultas.removeQueries({ queryKey: chaveDaSessao(identidade, ...recurso), exact: true });
}

aoEsquecerSessao(esquecerConsultas);
