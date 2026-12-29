/* Assistente "Dar acesso a alguém" (FR-125): a execução do plano confirmado.
 *
 * Orquestra, não reimplementa (design.md, decisão 1). Cada envio passa pelas portas das
 * telas que já existiam — conta em Acessos, convite de equipe, vínculo de equipe ao caso e
 * acesso da família — e quem decide é o servidor. Aqui só se decide a ORDEM, quando parar e
 * o que dizer.
 *
 * Problema 1, versão G (decisão 5): antes de cada envio com barreira, a conferência roda
 * sozinha. O resultado pendente do envio que acabou de voltar conferido é reconhecido sem
 * perguntar; reserva aberta ou resultado alheio viram uma pergunta concreta, e "não" para
 * tudo sem efeito.
 *
 * Execução honesta (decisão 6): um envio por vez; o primeiro resultado incerto para a fila.
 * Nada é repetido às cegas. A senha nunca é guardada aqui — chega no plano e sai no envio.
 */
import type { Acesso, CriarAcesso } from '../packages/contracts/src/acessos.js';
import { statusErroHttp } from '../packages/contracts/src/erros.js';
import { exigeNovoAcesso, FalhaApi } from './api.js';
import type { criarCicloAcesso } from './ciclo-acesso.js';
import type { criarCicloConcessaoEquipe } from './ciclo-concessao-equipe.js';

export type PerfilAcesso = 'profissional' | 'financeiro' | 'familia';
export type EntradaAcesso = 'google_workspace' | 'interno';
export type CasoEscolhido = Readonly<{ id: string; nome: string }>;

/** O que a pessoa confirmou no último passo. */
export type PlanoAcesso =
  | Readonly<{
      tipo: 'nova';
      nome: string;
      email: string;
      perfil: PerfilAcesso;
      entrada: EntradaAcesso;
      /** Só no método interno. A tela a retira antes de guardar o resultado. */
      senha?: string;
      casos: readonly CasoEscolhido[];
      motivo: string;
    }>
  | Readonly<{
      tipo: 'profissional_existente';
      usuarioId: string;
      rotulo: string;
      casos: readonly CasoEscolhido[];
      motivo: string;
    }>
  | Readonly<{
      tipo: 'familia_existente';
      email: string;
      rotulo: string;
      casos: readonly CasoEscolhido[];
      motivo: string;
    }>;

export type SituacaoPasso = 'feito' | 'ja_tinha_acesso' | 'incerto' | 'recusado' | 'nao_feito';
export type PassoExecutado = Readonly<{
  id: string;
  rotulo: string;
  situacao: SituacaoPasso;
  /** Contexto do resultado para quem enviou. */
  detalhe?: string;
}>;

export type ResultadoExecucao = Readonly<{
  passos: readonly PassoExecutado[];
  /** A conta criada, quando o plano criou uma. */
  conta?: Readonly<{ estado: Acesso['estado'] | 'convite_pendente'; usuarioId: string | null }>;
  /** Casos que ficaram para depois porque o servidor ainda não permite ligar agora. */
  casosAdiados: readonly CasoEscolhido[];
}>;

export type Pergunta = Readonly<{
  titulo: string;
  detalhe: string;
  acao: string;
  cancelar: string;
}>;

type CicloAcesso = ReturnType<typeof criarCicloAcesso>;
type CicloEquipe = ReturnType<typeof criarCicloConcessaoEquipe>;

export type PortasExecucao = {
  /** Cria a conta pela rota de Acessos, guardando a operação para recuperação. */
  criarConta?(dados: CriarAcesso): Promise<Acesso>;
  /** Ciclo do convite de equipe (só Financeiro por Google). */
  cicloEquipe?: CicloEquipe;
  /** Ciclo do vínculo de equipe ao caso. */
  cicloAcesso?: CicloAcesso;
  vincularFamilia?(entrada: {
    paciente_id: string;
    acesso_id: string;
    email: string;
    motivo: string;
  }): Promise<unknown>;
  perguntar(pergunta: Pergunta, sinal?: AbortSignal): Promise<boolean>;
  novoId?(): string;
};

/** A pessoa disse "não" a uma pergunta da conferência: nada mais é enviado. */
export class EnvioCancelado extends Error {}
/** O servidor recusou de forma coerente: nada foi gravado neste passo. */
export class EnvioRecusado extends Error {
  constructor(readonly frase: string) {
    super(frase);
  }
}
/** Não dá para saber se o passo foi gravado. */
export class EnvioIncerto extends Error {}

/** Recusa HTTP coerente: o servidor respondeu e disse "não". Qualquer outra falha é incerta. */
const RECUSAS_DOS_VINCULOS = [
  'entrada_invalida',
  'conflito',
  'conflito_idempotencia',
  'nao_encontrado',
  'limite_excedido',
] as const;
/** Os mesmos três códigos com que a tela Acessos libera a operação de conta guardada. */
const RECUSAS_DA_CONTA = ['entrada_invalida', 'conflito', 'conflito_idempotencia'] as const;
function recusaCoerente(
  erro: unknown,
  codigos: readonly string[] = RECUSAS_DOS_VINCULOS,
): erro is FalhaApi {
  if (!(erro instanceof FalhaApi) || erro.exigeReautenticacao) return false;
  const esperado = (statusErroHttp as Record<string, number | undefined>)[erro.codigo];
  return esperado !== undefined && esperado === erro.status && codigos.includes(erro.codigo);
}

/** Exclusivo do POST de vínculo da família. A rota reserva conflito para
 * acesso_ja_existente. Id divergente e acesso revogado são conflito_idempotencia. */
export function familiaJaTinhaAcesso(erro: unknown) {
  return recusaCoerente(erro, ['conflito']) && !erro.semResposta;
}

const nomeDoCaso = (casos: readonly CasoEscolhido[], id: string) =>
  casos.find((caso) => caso.id.toLowerCase() === id.toLowerCase())?.nome;

/** Conferência automática da barreira de acesso a caso (versão G). `nosso` é o acesso que
 *  acabou de voltar conferido: o resultado pendente dele é reconhecido sem perguntar. */
export async function liberarBarreiraAcesso(
  ciclo: CicloAcesso,
  opcoes: {
    nosso: Readonly<{ acesso: string; caso: string }> | null;
    casos: readonly CasoEscolhido[];
    perguntar: PortasExecucao['perguntar'];
    sinal?: AbortSignal;
  },
): Promise<void> {
  let estado = await ciclo.consultar();
  if (!estado.resultado_pendente) {
    if (
      estado.reserva?.estado === 'aberta' &&
      !(await opcoes.perguntar(
        {
          titulo: 'Um envio de acesso começado antes não terminou',
          detalhe:
            'Ele pode estar aberto em outra aba ou ter sido interrompido. Encerrá-lo não desfaz nada que já tenha sido gravado; depois disso, este envio segue.',
          acao: 'Encerrar e seguir',
          cancelar: 'Parar aqui',
        },
        opcoes.sinal,
      ))
    )
      throw new EnvioCancelado();
    await ciclo.encerrar();
    estado = await ciclo.consultar();
  }
  const pendente = estado.resultado_pendente;
  if (pendente) {
    // Só o resultado do próprio envio: mesma concessão, mesmo caso e ação de conceder.
    const doEnvio =
      pendente.resultado === 'confirmada' &&
      pendente.acao === 'conceder' &&
      opcoes.nosso !== null &&
      pendente.acesso_id?.toLowerCase() === opcoes.nosso.acesso.toLowerCase() &&
      pendente.paciente_id.toLowerCase() === opcoes.nosso.caso.toLowerCase();
    if (pendente.resultado === 'confirmada' && !doEnvio) {
      const caso = nomeDoCaso(opcoes.casos, pendente.paciente_id);
      const alvo = caso ? `no caso ${caso}` : 'em outro caso';
      const acao = pendente.acao === 'revogar' ? 'retirada de acesso' : 'acesso';
      if (
        !(await opcoes.perguntar(
          {
            titulo: `Um ${acao} ${alvo} feito antes ficou sem conferência`,
            detalhe:
              'O sistema confirma que ele foi gravado. Confira na Ficha do caso, em Equipe com acesso, se é o que você esperava. Seguir encerra esta conferência.',
            acao: 'Entendi, seguir',
            cancelar: 'Parar aqui',
          },
          opcoes.sinal,
        ))
      )
        throw new EnvioCancelado();
    }
    await ciclo.reconhecer();
    await ciclo.consultar();
  }
  ciclo.liberar();
}

/** A mesma conferência para o convite de equipe. */
export async function liberarBarreiraEquipe(
  ciclo: CicloEquipe,
  opcoes: { nosso: string | null; perguntar: PortasExecucao['perguntar']; sinal?: AbortSignal },
): Promise<void> {
  let estado = await ciclo.consultar();
  if (!estado.resultado_pendente) {
    if (
      estado.reserva?.estado === 'aberta' &&
      !(await opcoes.perguntar(
        {
          titulo: 'Um convite começado antes não terminou',
          detalhe:
            'Ele pode estar aberto em outra aba ou ter sido interrompido. Encerrá-lo não desfaz nada que já tenha sido gravado; depois disso, este envio segue.',
          acao: 'Encerrar e seguir',
          cancelar: 'Parar aqui',
        },
        opcoes.sinal,
      ))
    )
      throw new EnvioCancelado();
    await ciclo.encerrar();
    estado = await ciclo.consultar();
  }
  const pendente = estado.resultado_pendente;
  if (pendente) {
    const doEnvio =
      pendente.resultado === 'confirmada' &&
      opcoes.nosso !== null &&
      pendente.concessao_id.toLowerCase() === opcoes.nosso.toLowerCase();
    if (
      pendente.resultado === 'confirmada' &&
      !doEnvio &&
      !(await opcoes.perguntar(
        {
          titulo: 'Um convite feito antes ficou sem conferência',
          detalhe:
            'O sistema confirma que ele foi gravado. Confira em Administração › Equipe se é o que você esperava. Seguir encerra esta conferência.',
          acao: 'Entendi, seguir',
          cancelar: 'Parar aqui',
        },
        opcoes.sinal,
      ))
    )
      throw new EnvioCancelado();
    await ciclo.reconhecer();
    await ciclo.consultar();
  }
  ciclo.liberar();
}

/** O que precisa existir para que os casos possam ser ligados JÁ (decisão 2). */
export function casosLigaveisNaCriacao(perfil: PerfilAcesso, entrada: EntradaAcesso): boolean {
  return perfil === 'profissional' && entrada === 'interno';
}

/** Passos que a revisão mostra e a execução percorre, na ordem. */
export function passosDoPlano(plano: PlanoAcesso): PassoExecutado[] {
  const passos: PassoExecutado[] = [];
  if (plano.tipo === 'nova') {
    passos.push({
      id: 'conta',
      rotulo:
        plano.perfil === 'financeiro' && plano.entrada === 'google_workspace'
          ? `Convidar ${plano.email} para entrar com o Google da empresa`
          : `Criar a conta de ${plano.nome}`,
      situacao: 'nao_feito',
    });
    if (!casosLigaveisNaCriacao(plano.perfil, plano.entrada)) return passos;
  }
  for (const caso of plano.casos)
    passos.push({
      id: `caso:${caso.id}`,
      rotulo: `Dar acesso ao caso ${caso.nome}`,
      situacao: 'nao_feito',
    });
  return passos;
}

function marcar(
  passos: PassoExecutado[],
  id: string,
  situacao: SituacaoPasso,
  detalhe?: string,
): void {
  const indice = passos.findIndex((passo) => passo.id === id);
  const atual = passos[indice];
  if (atual) passos[indice] = { ...atual, situacao, ...(detalhe ? { detalhe } : {}) };
}

const FRASE_INCERTA =
  'Não deu para saber se isto foi gravado. Nada foi repetido. Confira antes de tentar de novo.';

function fraseDaRecusaDeConta(erro: FalhaApi): string {
  return erro.codigo === 'conflito'
    ? 'Já existe uma conta ou convite com este e-mail. Se a família já usa o portal, abra Acesso da família no caso e escolha Vincular uma conta existente.'
    : 'O cadastro foi recusado. Confira os dados; a senha precisa de pelo menos 12 caracteres.';
}

function fraseDaRecusaDeVinculo(erro: FalhaApi, familia: boolean): string {
  switch (erro.codigo) {
    case 'conflito':
      return familia
        ? 'Não foi possível confirmar o vínculo com este caso.'
        : 'Esta pessoa já tem acesso a este caso.';
    case 'nao_encontrado':
      return familia
        ? 'Não há uma conta da família ativa com este e-mail. Confira o endereço e se a pessoa já aceitou o convite ou confirmou o cadastro.'
        : 'O caso ou a pessoa não foi encontrado.';
    case 'limite_excedido':
      return 'Este caso já tem o máximo de contas da família. Encerre uma antes.';
    default:
      return 'O acesso a este caso foi recusado.';
  }
}

/**
 * Executa o plano. Erros de sessão (`exigeNovoAcesso`) sobem para quem chamou tratar a
 * saída; os demais viram situação de passo. O resultado nunca afirma o que não foi
 * confirmado pelo servidor.
 */
export async function executarPlano(
  plano: PlanoAcesso,
  portas: PortasExecucao,
  sinal?: AbortSignal,
): Promise<ResultadoExecucao> {
  const passos = passosDoPlano(plano);
  const novoId = portas.novoId ?? (() => crypto.randomUUID());
  let conta: ResultadoExecucao['conta'];
  let casosAdiados: readonly CasoEscolhido[] = [];
  let usuarioParaCasos: string | null = null;
  let emailFamilia: string | null = null;

  const parar = (id: string, erro: unknown, recusa: (e: FalhaApi) => string) => {
    if (exigeNovoAcesso(erro)) throw erro;
    if (erro instanceof EnvioCancelado) {
      marcar(passos, id, 'nao_feito', 'Você parou o envio na conferência. Nada mais foi enviado.');
    } else if (erro instanceof EnvioRecusado) {
      marcar(passos, id, 'recusado', erro.frase);
    } else if (recusaCoerente(erro)) {
      marcar(passos, id, 'recusado', recusa(erro));
    } else {
      marcar(passos, id, 'incerto', FRASE_INCERTA);
    }
    return { passos, ...(conta ? { conta } : {}), casosAdiados };
  };

  if (plano.tipo === 'nova') {
    const financeiroGoogle = plano.perfil === 'financeiro' && plano.entrada === 'google_workspace';
    try {
      if (financeiroGoogle) {
        const ciclo = portas.cicloEquipe;
        if (!ciclo) throw new Error('Convite indisponível');
        await liberarBarreiraEquipe(ciclo, { nosso: null, perguntar: portas.perguntar, sinal });
        const concessao = await ciclo.criar({
          nome: plano.nome,
          email: plano.email,
          perfil: 'financeiro',
          metodo: 'google_workspace',
          motivo: plano.motivo,
        });
        conta = { estado: 'convite_pendente', usuarioId: concessao.usuario_id };
        // Deixa a barreira limpa para a próxima tela, reconhecendo o próprio resultado.
        await liberarBarreiraEquipe(ciclo, {
          nosso: concessao.id,
          perguntar: portas.perguntar,
          sinal,
        }).catch(() => undefined);
      } else {
        if (!portas.criarConta) throw new Error('Criação indisponível');
        const comum = {
          operacao_id: novoId(),
          nome: plano.nome,
          email: plano.email,
          motivo: plano.motivo,
        };
        let dados: CriarAcesso;
        if (plano.entrada === 'interno')
          dados = { ...comum, funcao: plano.perfil, metodo: 'interno', senha: plano.senha ?? '' };
        else if (plano.perfil !== 'financeiro')
          dados = { ...comum, funcao: plano.perfil, metodo: 'google_workspace' };
        else throw new Error('Financeiro por Google usa o convite');
        const criada = await portas.criarConta(dados);
        if (criada.estado === 'conflito' || criada.estado === 'falha_confirmada')
          throw new EnvioRecusado(
            criada.estado === 'conflito'
              ? 'Já existe uma conta com este e-mail. Nenhuma conta foi alterada.'
              : 'O cadastro foi recusado; nenhuma conta foi criada. Confira a senha (pelo menos 12 caracteres, sem repetir senhas comuns).',
          );
        conta = { estado: criada.estado, usuarioId: criada.usuario_id };
        usuarioParaCasos = criada.usuario_id;
      }
      marcar(passos, 'conta', 'feito');
    } catch (erro) {
      return parar('conta', erro, fraseDaRecusaDeConta);
    }
    if (!casosLigaveisNaCriacao(plano.perfil, plano.entrada)) {
      casosAdiados = plano.perfil === 'financeiro' ? [] : plano.casos;
      return { passos, ...(conta ? { conta } : {}), casosAdiados };
    }
  } else if (plano.tipo === 'profissional_existente') {
    usuarioParaCasos = plano.usuarioId;
  } else {
    emailFamilia = plano.email;
  }

  if (emailFamilia !== null) {
    const vincular = portas.vincularFamilia;
    for (const caso of plano.casos) {
      sinal?.throwIfAborted();
      const id = `caso:${caso.id}`;
      try {
        if (!vincular) throw new Error('Acesso da família indisponível');
        await vincular({
          paciente_id: caso.id,
          acesso_id: novoId(),
          email: emailFamilia,
          motivo: plano.motivo,
        });
        marcar(passos, id, 'feito');
      } catch (erro) {
        if (familiaJaTinhaAcesso(erro)) {
          marcar(passos, id, 'ja_tinha_acesso');
          continue;
        }
        return parar(id, erro, (e) => fraseDaRecusaDeVinculo(e, true));
      }
    }
    return { passos, ...(conta ? { conta } : {}), casosAdiados };
  }

  const ciclo = portas.cicloAcesso;
  let nosso: { acesso: string; caso: string } | null = null;
  for (const caso of plano.casos) {
    const id = `caso:${caso.id}`;
    try {
      if (!ciclo || !usuarioParaCasos) throw new Error('Vínculo indisponível');
      await liberarBarreiraAcesso(ciclo, {
        nosso,
        casos: plano.casos,
        perguntar: portas.perguntar,
        sinal,
      });
      const acesso = await ciclo.criar(caso.id, {
        usuario_id: usuarioParaCasos,
        motivo: plano.motivo,
      });
      nosso = { acesso: acesso.id, caso: caso.id };
      marcar(passos, id, 'feito');
    } catch (erro) {
      return parar(id, erro, (e) => fraseDaRecusaDeVinculo(e, false));
    }
  }
  // Barreira limpa para a Ficha: reconhece o resultado do último envio, sem perguntar.
  if (ciclo && nosso)
    await liberarBarreiraAcesso(ciclo, {
      nosso,
      casos: plano.casos,
      perguntar: portas.perguntar,
      sinal,
    }).catch((erro: unknown) => {
      if (exigeNovoAcesso(erro)) throw erro;
    });
  return { passos, ...(conta ? { conta } : {}), casosAdiados };
}

/* ------------------------------------------------------------------------------------------
 * Conta: criação com a operação guardada e conta já existente.
 * ---------------------------------------------------------------------------------------- */

type PortasConta = {
  criar(entrada: CriarAcesso, chave: string): Promise<Acesso>;
  consultarOperacao(id: string): Promise<Acesso | null>;
};
type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Identidade = Readonly<{ usuario_id: string; session_id: string }>;

/** A MESMA chave da tela Acessos: uma criação incerta feita aqui aparece lá em "Conferir
 *  cadastro pendente", e vice-versa. */
export const chaveOperacaoAcesso = (identidade: Identidade) =>
  `acesso-operacao:${identidade.usuario_id}:${identidade.session_id}`;

/** Confere a operação de conta guardada. `livre` libera a criação; `pendente` a mantém
 *  bloqueada (o servidor ainda não confirmou). Lança se o armazenamento não responde. */
export async function conferirOperacaoGuardada(
  portas: PortasConta,
  armazenamento: Armazenamento,
  identidade: Identidade,
): Promise<'livre' | 'pendente'> {
  const chave = chaveOperacaoAcesso(identidade);
  const guardada = armazenamento.getItem(chave);
  if (!guardada) return 'livre';
  const item = await portas.consultarOperacao(guardada);
  if (!item || item.estado === 'reservado') return 'pendente';
  if (item.operacao_id.toLowerCase() !== guardada.toLowerCase()) throw new Error();
  armazenamento.removeItem(chave);
  return 'livre';
}

/** Porta de criação de conta com a mesma guarda da tela Acessos: a operação é guardada
 *  ANTES do envio; só a negativa HTTP coerente ou o resultado confirmado a removem. */
export function criarPortaConta(
  portas: PortasConta,
  armazenamento: Armazenamento,
  identidade: Identidade,
  novaChave: () => string = () => crypto.randomUUID(),
): (dados: CriarAcesso) => Promise<Acesso> {
  const chave = chaveOperacaoAcesso(identidade);
  return async (dados) => {
    if (armazenamento.getItem(chave)) throw new Error('Operação pendente');
    armazenamento.setItem(chave, dados.operacao_id);
    if (armazenamento.getItem(chave) !== dados.operacao_id) throw new Error();
    let resultado: Acesso;
    try {
      resultado = await portas.criar(dados, novaChave());
    } catch (erro) {
      if (recusaCoerente(erro, RECUSAS_DA_CONTA)) armazenamento.removeItem(chave);
      throw erro;
    }
    if (resultado.operacao_id.toLowerCase() !== dados.operacao_id.toLowerCase())
      throw new EnvioIncerto();
    if (resultado.estado === 'reservado') throw new EnvioIncerto();
    armazenamento.removeItem(chave);
    return resultado;
  };
}

type ItemEquipe = Readonly<{
  id: string;
  email: string;
  perfil: 'administrador' | 'profissional' | 'financeiro';
  estado: 'pendente' | 'vinculada' | 'revogada';
  usuario_id: string | null;
  ativo: boolean | null;
}>;
type Pagina<T> = Readonly<{ itens: readonly T[]; proximo_cursor: string | null }>;

/** Quem já tem conta, do jeito que o assistente precisa: o perfil e se dá para ligar casos
 *  agora (e, se não, por quê). */
export type ContaExistente =
  | Readonly<{ tipo: 'profissional'; rotulo: string; usuarioId: string }>
  | Readonly<{ tipo: 'familia'; rotulo: string; email: string }>
  | Readonly<{ tipo: 'sem_casos'; rotulo: string; perfil: string; motivo: string }>;

async function todasAsPaginas<T>(
  ler: (cursor?: string) => Promise<Pagina<T>>,
  achar: (item: T) => boolean,
): Promise<T | undefined> {
  let cursor: string | undefined;
  const vistos = new Set<string>();
  for (;;) {
    const pagina = await ler(cursor);
    const achado = pagina.itens.find(achar);
    if (achado) return achado;
    if (!pagina.proximo_cursor) return undefined;
    if (vistos.has(pagina.proximo_cursor)) throw new Error('Cursor repetido');
    vistos.add(pagina.proximo_cursor);
    cursor = pagina.proximo_cursor;
  }
}

const perfilLegivel: Record<string, string> = {
  administrador: 'Administradora',
  case_manager: 'Profissional',
  profissional: 'Profissional',
  financeiro: 'Financeiro',
  familia: 'Família',
};

/** Procura a conta pelo e-mail nas listas de Acessos e da Equipe (todas as páginas). Só a
 *  Administradora alcança as duas; o servidor confere de novo em cada leitura. */
export async function procurarConta(
  email: string,
  portas: {
    listarAcessos(cursor?: string): Promise<Pagina<Acesso>>;
    usuarioEsperado?: string;
    listarEquipe(cursor?: string): Promise<Pagina<ItemEquipe>>;
  },
): Promise<ContaExistente | null> {
  const alvo = email.trim().toLowerCase();
  const [acesso, equipe] = await Promise.all([
    // Cadastro recusado (`conflito`, `falha_confirmada`) não é conta: o e-mail fica livre.
    todasAsPaginas(
      portas.listarAcessos,
      (item) =>
        item.email.toLowerCase() === alvo &&
        item.estado !== 'conflito' &&
        item.estado !== 'falha_confirmada',
    ),
    todasAsPaginas(portas.listarEquipe, (item) => item.email.toLowerCase() === alvo),
  ]);
  // O atalho de uma conta ativa nunca pode virar criação nem trocar de titular.
  if (
    portas.usuarioEsperado &&
    (acesso?.usuario_id !== portas.usuarioEsperado ||
      acesso.estado !== 'ativo' ||
      (equipe?.usuario_id && equipe.usuario_id !== portas.usuarioEsperado))
  )
    return {
      tipo: 'sem_casos',
      rotulo: alvo,
      perfil: 'Conta a conferir',
      motivo: 'A conta selecionada mudou. Volte a Pessoas e acessos e confira o cadastro.',
    };
  if (!acesso && !equipe) return null;
  const rotulo = acesso ? `${acesso.nome} (${acesso.email})` : alvo;
  const perfil = acesso?.funcao ?? equipe?.perfil ?? 'profissional';
  const semCasos = (motivo: string): ContaExistente => ({
    tipo: 'sem_casos',
    rotulo,
    perfil: perfilLegivel[perfil] ?? 'Outro perfil',
    motivo,
  });
  if (acesso?.estado === 'revogado' || equipe?.estado === 'revogada')
    return semCasos(
      'O acesso desta pessoa está revogado. Reative em Administração › Acessos antes.',
    );
  if (perfil === 'administrador') return semCasos('É Administradora e já alcança todos os casos.');
  if (perfil === 'financeiro')
    return semCasos('Já tem acesso ao financeiro. O Financeiro não é ligado a casos.');
  if (perfil === 'familia') {
    if (acesso?.estado === 'ativo') return { tipo: 'familia', rotulo, email: alvo };
    return semCasos(
      acesso?.estado === 'aguardando_confirmacao_email'
        ? 'A conta ainda não foi confirmada. Peça para a pessoa entrar uma vez e confirmar o código que chega no e-mail; depois volte aqui.'
        : 'O cadastro desta conta não foi concluído. Confira em Administração › Acessos.',
    );
  }
  if (equipe?.estado === 'vinculada' && equipe.ativo === true && equipe.usuario_id)
    return { tipo: 'profissional', rotulo, usuarioId: equipe.usuario_id };
  return semCasos(
    equipe?.estado === 'pendente' || acesso?.estado === 'aguardando_google'
      ? 'A pessoa ainda não entrou pela primeira vez com o Google da empresa. Os casos podem ser ligados depois dessa entrada.'
      : 'O cadastro desta conta não foi concluído. Confira em Administração › Acessos.',
  );
}
