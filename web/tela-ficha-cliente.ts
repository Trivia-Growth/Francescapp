import type {
  BlocosFicha,
  NomeBlocoSobDemanda,
  TelaFicha,
} from '../packages/contracts/src/tela-ficha.js';
import { FalhaApi } from './api.js';
import type { PacienteFicha } from './ficha-paciente.js';
import type { Perfil } from '../packages/contracts/src/comum.js';

/** bff-ficha (fatia 1, front): a Visão do caso lê a primeira dobra num pedido
 * (`/api/telas/ficha/:id`) e os blocos de baixo num pedido por rolagem (`.../blocos`), sem
 * mudar os blocos: cada fonte da Visão pede a sua parte aqui e recebe o mesmo formato da rota
 * dela. A rota antiga do bloco continua sendo o caminho de reserva:
 * - a tela responde 404 (interruptor `ffcm.telas.ficha.perfis` sem o perfil): rotas antigas
 *   em tudo, e a sessão não pergunta de novo;
 * - o bloco vem `indisponivel`: a rota dele responde por si (mesmo estado da rota);
 * - o bloco vem `erro`: erro só nele, e a nova tentativa vai à rota dele;
 * - releitura do mesmo bloco (nova tentativa, invalidação): a rota dele, com dado novo.
 * Recusa de acesso (401/403 da tela, ou `sem_permissao` do bloco) chega ao bloco como a
 * recusa da rota antiga chegaria. O interruptor nunca é autorização: o servidor decide. */

type BlocoPrimeiraDobra = keyof TelaFicha['blocos'];
type BlocoQualquer = BlocoPrimeiraDobra | NomeBlocoSobDemanda;
type EstadoBloco = { estado: string; dados?: unknown };

export type PortasTelaFicha = Readonly<{
  primeira: (pacienteId: string, sinal: AbortSignal) => Promise<TelaFicha>;
  blocos: (
    pacienteId: string,
    nomes: readonly NomeBlocoSobDemanda[],
    sinal: AbortSignal,
  ) => Promise<BlocosFicha>;
  /** Lembra, para a sessão, que a tela não está ligada para este perfil. */
  indisponivel: Readonly<{ consultar: () => boolean; marcar: () => void }>;
}>;

export type TelaFichaSobDemanda = Readonly<{
  /** Lê um bloco pela tela (uma vez) ou, na reserva, pela rota antiga. `mapear` devolve
   * `undefined` quando o dado da tela não basta e a rota antiga deve responder. */
  ler<T>(
    nome: BlocoQualquer,
    antiga: () => Promise<T>,
    sinal?: AbortSignal,
    mapear?: (dados: unknown) => T | undefined,
  ): Promise<T>;
  encerrar(): void;
}>;

const naoEncontrada = (erro: unknown) =>
  erro instanceof FalhaApi && (erro.status === 404 || erro.codigo === 'nao_encontrado');

/** Só o clique no aviso de novo vínculo leva a Visão ou as Tarefas do profissional a obter o
 * cabeçalho pela leitura atual do caso; os demais caminhos mantêm a abertura de sempre. */
export function planejarAberturaFicha(
  perfil: Perfil,
  secao: string,
  retido: Omit<PacienteFicha, 'situacao'> | false | undefined,
  doAviso = false,
):
  | { lerPorId: true; emMemoria?: never }
  | { lerPorId: false; emMemoria?: Omit<PacienteFicha, 'situacao'> } {
  if (doAviso && perfil === 'profissional' && (secao === 'visao' || secao === 'tarefas'))
    return { lerPorId: true };
  return { lerPorId: false, ...(retido && { emMemoria: retido }) };
}

/** Cabeçalho direto para abrir a ficha de um profissional sem depender da página da Carteira. */
export async function lerAberturaFichaProfissional(
  pacienteId: string,
  sinal: AbortSignal,
  portas: {
    tela?: PortasTelaFicha['primeira'];
    meuCaso(
      id: string,
      sinal: AbortSignal,
    ): Promise<{ casos: readonly { paciente_id: string; paciente_nome: string }[] }>;
  },
): Promise<{ paciente?: PacienteFicha; tela?: TelaFicha; telaIndisponivel?: true }> {
  sinal.throwIfAborted();
  const tela = await portas.tela?.(pacienteId, sinal).catch((erro: unknown) => {
    if (!naoEncontrada(erro)) throw erro;
    return undefined;
  });
  sinal.throwIfAborted();
  if (tela) {
    if (tela.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
    const { nome, nome_preferencia } = tela.cabecalho;
    return { paciente: { id: pacienteId, nome, nome_preferencia }, tela };
  }
  const { casos } = await portas.meuCaso(pacienteId, sinal);
  sinal.throwIfAborted();
  const caso = casos.find(({ paciente_id }) => paciente_id === pacienteId);
  return {
    ...(caso && {
      paciente: { id: caso.paciente_id, nome: caso.paciente_nome, nome_preferencia: null },
    }),
    ...(portas.tela && { telaIndisponivel: true }),
  };
}

function aguardar<T>(promessa: Promise<T>, sinal?: AbortSignal): Promise<T> {
  if (!sinal) return promessa;
  sinal.throwIfAborted();
  return new Promise<T>((resolver, rejeitar) => {
    const abortar = () => rejeitar(sinal.reason);
    sinal.addEventListener('abort', abortar, { once: true });
    promessa.then(
      (valor) => {
        sinal.removeEventListener('abort', abortar);
        resolver(valor);
      },
      (erro: unknown) => {
        sinal.removeEventListener('abort', abortar);
        rejeitar(erro);
      },
    );
  });
}

/** Janela para juntar os blocos de baixo de uma mesma rolagem num pedido. Curta o bastante para
 * não se notar; longa o bastante para os blocos que entram na vista juntos. */
export const JANELA_BLOCOS_MS = 120;

const primeiraDobra = new Set<string>([
  'retrato',
  'etapa',
  'andamento',
  'pendencias',
  'linha_tempo',
  'documentos',
  'situacao',
]);

export function criarTelaFichaSobDemanda(
  pacienteId: string,
  portas: PortasTelaFicha,
): TelaFichaSobDemanda {
  const controle = new AbortController();
  const lidos = new Set<string>();
  let primeira: Promise<TelaFicha | null> | undefined;
  type Espera = {
    resolver: (bloco: EstadoBloco | null) => void;
    rejeitar: (erro: unknown) => void;
  };
  let fila: Map<NomeBlocoSobDemanda, Espera[]> | undefined;
  let temporizador: ReturnType<typeof setTimeout> | undefined;

  const lerPrimeira = () => {
    primeira ??= portas.primeira(pacienteId, controle.signal).then(
      (tela) => {
        // Defesa: uma resposta de outro caso nunca chega a um bloco deste.
        if (tela.paciente_id.toLowerCase() !== pacienteId.toLowerCase())
          throw new FalhaApi('servico_indisponivel');
        return tela;
      },
      (erro: unknown) => {
        if (!naoEncontrada(erro)) throw erro;
        portas.indisponivel.marcar();
        return null;
      },
    );
    return primeira;
  };

  // Blocos que entram na vista na mesma rolagem saem num pedido só.
  const pedirSobDemanda = (nome: NomeBlocoSobDemanda) =>
    new Promise<EstadoBloco | null>((resolver, rejeitar) => {
      if (!fila) {
        const atual = new Map<NomeBlocoSobDemanda, Espera[]>();
        fila = atual;
        temporizador = setTimeout(() => {
          if (fila === atual) fila = undefined;
          const nomes = [...atual.keys()];
          // Com a primeira dobra em voo, espera-se a resposta dela: 404 ali já diz que a tela
          // está desligada, e os blocos vão direto às rotas, sem um segundo 404. Recusa da
          // primeira dobra (401/403, rede) vale também para os blocos: sem novo pedido.
          (primeira ?? Promise.resolve(undefined))
            .then((tela) =>
              tela === null
                ? Promise.reject(new FalhaApi('nao_encontrado', 404))
                : portas.blocos(pacienteId, nomes, controle.signal),
            )
            .then(
              (resposta) => {
                const deOutroCaso = resposta.paciente_id.toLowerCase() !== pacienteId.toLowerCase();
                for (const esperas of atual.values())
                  for (const espera of esperas)
                    if (deOutroCaso) espera.rejeitar(new FalhaApi('servico_indisponivel'));
                if (deOutroCaso) return;
                for (const [chave, esperas] of atual)
                  for (const espera of esperas)
                    espera.resolver((resposta.blocos[chave] as EstadoBloco | undefined) ?? null);
              },
              (erro: unknown) => {
                if (naoEncontrada(erro)) portas.indisponivel.marcar();
                for (const esperas of atual.values())
                  for (const espera of esperas)
                    if (naoEncontrada(erro)) espera.resolver(null);
                    else espera.rejeitar(erro);
              },
            );
        }, JANELA_BLOCOS_MS);
      }
      const esperas = fila.get(nome) ?? [];
      esperas.push({ resolver, rejeitar });
      fila.set(nome, esperas);
    });

  return {
    async ler<T>(
      nome: BlocoQualquer,
      antiga: () => Promise<T>,
      sinal?: AbortSignal,
      mapear: (dados: unknown) => T | undefined = (dados) => dados as T,
    ): Promise<T> {
      if (portas.indisponivel.consultar() || lidos.has(nome) || controle.signal.aborted)
        return antiga();
      lidos.add(nome);
      const bloco = primeiraDobra.has(nome)
        ? await aguardar(
            lerPrimeira().then((tela) =>
              tela
                ? ((tela.blocos as Record<string, EstadoBloco | undefined>)[nome] ?? null)
                : null,
            ),
            sinal,
          )
        : await aguardar(pedirSobDemanda(nome as NomeBlocoSobDemanda), sinal);
      if (bloco?.estado === 'sem_permissao') throw new FalhaApi('sem_permissao', 403);
      // Falha isolada: só este bloco mostra o erro; a nova tentativa dele vai à rota do bloco.
      if (bloco?.estado === 'erro') throw new FalhaApi('servico_indisponivel', 503);
      if (bloco?.estado === 'ok') {
        const dados = mapear(bloco.dados);
        if (dados !== undefined) return dados;
      }
      // Sem tela, bloco ausente ou `indisponivel`: a rota do bloco responde por si.
      return antiga();
    },
    encerrar: () => {
      clearTimeout(temporizador);
      for (const esperas of fila?.values() ?? [])
        for (const espera of esperas)
          espera.rejeitar(new DOMException('Ficha fechada.', 'AbortError'));
      fila = undefined;
      controle.abort();
    },
  };
}
