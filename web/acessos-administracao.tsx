import { rotuloExibicao } from './rotulo-exibicao.js';
/* Acessos ao sistema — a tela de criar usuário, reconstruída em React sobre a ilha.
 *
 * Alvo literal da queixa de 24/11/2026: *"Tela de criar usuário muito feia, uma caixa
 * solta"*. A versão imperativa montava título, parágrafo, status, botões, lista e um
 * `<fieldset>` soltos na raiz, sem nenhuma superfície que dissesse onde um assunto termina
 * e o outro começa. Agora são duas superfícies — quem já tem acesso, e o acesso novo —,
 * separadas por espaço e filete, como manda a regra "superfície plana" do `DESIGN.md`:
 * uma superfície por assunto, nunca caixa dentro de caixa.
 *
 * Conta e método não atribuem caso. Só a operação opaca sobrevive a uma recarga.
 *
 * O que NÃO mudou (VIS-018): a revalidação de identidade antes de cada escrita, a
 * recuperação da operação pendente por `sessionStorage`, o bloqueio da criação enquanto
 * houver pendência ou enquanto a listagem não tiver sido confirmada, a regra de que só
 * negativa HTTP coerente libera novo cadastro, e o descarte da senha antes de a chamada
 * partir.
 *
 * VIS-012: a flag `ativa` do módulo anterior desapareceu. `atual()` ficou com o que ela
 * nunca deveria ter dividido espaço: a revalidação de sessão, que é controle de
 * autorização. Resposta que chega depois da saída não escreve mais nada porque a raiz
 * React já não existe, e `servico.desmontar()` continua cancelando o que estiver em voo.
 */
import { type FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Acesso, FuncaoConta, ListaAcessos } from '../packages/contracts/src/acessos.js';
import { uuidSchema } from '../packages/contracts/src/comum.js';
import { criarAcessoSchema } from '../packages/contracts/src/acessos.js';
import { statusErroHttp } from '../packages/contracts/src/erros.js';
import { exigeNovoAcesso, FalhaApi } from './api.js';
import { AcoesSenhaTemporaria, MensagemPrimeiroAcesso } from './dar-acesso.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { EstadoVazio } from './componentes/ui/estado-vazio.js';
import { type ColunaTabela, ListaRotulada, Tabela } from './componentes/ui/tabela.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { SelecaoAprimorada } from './componentes/ui/selecao-aprimorada.js';
import { Superficie } from './componentes/ui/superficie.js';
import { ArrowUpRight, Plus, RefreshCw } from 'lucide-react';
import type { ServicoAcessos } from './servico-acessos-http.js';

const funcoes: Record<FuncaoConta, string> = {
  administrador: 'Administrador',
  case_manager: 'Case Manager',
  familia: 'Familiar',
  profissional: 'Profissional',
  financeiro: 'Financeiro',
};
const estados: Record<Acesso['estado'], string> = {
  reservado: 'Criação ainda não confirmada',
  aguardando_confirmacao_email: 'Aguardando troca de senha',
  aguardando_google: 'Aguardando primeira entrada com Google',
  ativo: 'Acesso ativo',
  conflito: 'Conflito: conta existente não alterada',
  falha_confirmada:
    'Criação recusada; nenhuma conta criada. Confira a política da senha antes de cadastrar novamente',
  revogado: 'Acesso revogado',
};
/** Só conta já criada e ainda não revogada pode ser revogada; só a revogada, reativada. */
const revogavel = (item: Acesso) =>
  Boolean(item.usuario_id) &&
  (item.estado === 'ativo' || item.estado === 'aguardando_confirmacao_email');
type Mudanca = { item: Acesso; acao: 'revogar' | 'reativar' };
const formatarInstante = (valor: string) =>
  new Date(valor).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const escopoDaConta =
  'A conta permite entrar no aplicativo. Para dar acesso a um caso, abra a ficha.';
// O perfil Financeiro não recebe concessão de caso (o banco recusa o vínculo): dizer que ele
// "depende de concessão na Ficha" mandaria a Administradora procurar um passo que não existe.
const escopoFinanceiro =
  'Acesso só ao financeiro de todos os casos, sem acesso à ficha do caso. Entra por e-mail e senha; por Google, use o convite de Equipe.';

function resultadoDaConta(estado: Acesso['estado'], funcao: FuncaoConta): string {
  const contaCriada =
    estado === 'ativo' ||
    estado === 'aguardando_google' ||
    estado === 'aguardando_confirmacao_email';
  const escopo = funcao === 'financeiro' ? escopoFinanceiro : escopoDaConta;
  return contaCriada ? `${estados[estado]}. ${escopo}` : `${estados[estado]}.`;
}

/** Traduz e RECUSA o que não conhece: devolver vazio deixaria a coluna em branco sem que
 *  ninguém descobrisse que o servidor passou a mandar outro valor. A barreira por linha de
 *  `Lista` contém o erro naquele registro e mantém os demais legíveis (VIS-016). */
function traduzir(mapa: Record<string, string>, chave: string, campo: string): string {
  const texto = mapa[chave];
  if (texto === undefined) throw new Error(`Valor desconhecido em ${campo}.`);
  return texto;
}

type Opcoes = {
  identidadeAtual(): { usuario_id: string; session_id: string } | null;
  acessoPerdido(erro: unknown): void;
  abrirCasos?(pessoa?: { usuarioId: string; nome: string; email: string }): void;
};

type Pessoa = ListaAcessos['itens'][number];

function normalizar(valor: string) {
  return valor.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();
}

function aceitaVinculo(item: Pessoa) {
  return (
    item.estado === 'ativo' &&
    item.usuario_id !== null &&
    item.funcao !== 'financeiro' &&
    item.funcao !== 'administrador'
  );
}

function totalCasos(item: Pessoa) {
  return aceitaVinculo(item) ? item.casos_vigentes : undefined;
}

export function TelaAcessos({
  servico,
  opcoes,
}: {
  servico: ServicoAcessos;
  opcoes: Opcoes;
}) {
  const [itens, definirItens] = useState<readonly Pessoa[]>([]);
  const [status, definirStatus] = useState('Consultando acessos…');
  const [ocupada, marcarOcupada] = useState(true);
  const [pendente, marcarPendente] = useState<string | null>(null);
  const [temMais, definirTemMais] = useState(false);

  const [busca, definirBusca] = useState('');
  const [filtroFuncao, definirFiltroFuncao] = useState('');
  const [filtroSituacao, definirFiltroSituacao] = useState('');

  const [nome, definirNome] = useState('');
  const [email, definirEmail] = useState('');
  const [funcao, definirFuncao] = useState('');
  const [metodo, definirMetodo] = useState('');
  const [senha, definirSenha] = useState('');
  const [emailCriado, definirEmailCriado] = useState('');
  const [motivo, definirMotivo] = useState('');

  const ocupadaRef = useRef(false);
  const definirOcupada = useCallback((valor: boolean) => {
    ocupadaRef.current = valor;
    marcarOcupada(valor);
  }, []);
  const pendenteRef = useRef<string | null>(null);
  const definirPendente = useCallback((valor: string | null) => {
    pendenteRef.current = valor;
    marcarPendente(valor);
  }, []);

  const cursorRef = useRef<string | null>(null);
  const itensRef = useRef<readonly Pessoa[]>([]);
  const listaConfirmadaRef = useRef(false);
  const [listaConfirmada, marcarListaConfirmada] = useState(false);
  const definirListaConfirmada = useCallback((valor: boolean) => {
    listaConfirmadaRef.current = valor;
    marcarListaConfirmada(valor);
  }, []);
  const [mudanca, definirMudanca] = useState<Mudanca | null>(null);
  const [motivoMudanca, definirMotivoMudanca] = useState('');
  const [erroMotivoMudanca, definirErroMotivoMudanca] = useState<string | undefined>();
  const recuperacaoRef = useRef(true);
  const [recuperacaoDisponivel, marcarRecuperacao] = useState(true);
  const nomeRef = useRef<HTMLDivElement | null>(null);

  /* A identidade capturada na montagem. Toda escrita confere se a sessão ainda é a mesma
     ANTES de agir: trocar de conta sem recarregar a página não pode fazer uma resposta
     antiga escrever na sessão nova. Isto é autorização, não ciclo de vida, e por isso
     continua aqui depois da migração. */
  const identidadeRef = useRef<{ usuario_id: string; session_id: string } | null>(null);
  const chaveRef = useRef<string | null>(null);
  if (chaveRef.current === null && identidadeRef.current === null) {
    const identidade = opcoes.identidadeAtual();
    identidadeRef.current = identidade;
    chaveRef.current = identidade
      ? `acesso-operacao:${identidade.usuario_id}:${identidade.session_id}`
      : null;
  }

  const atual = useCallback(() => {
    const inicial = identidadeRef.current;
    const sessao = opcoes.identidadeAtual();
    return Boolean(
      inicial &&
        sessao?.usuario_id === inicial.usuario_id &&
        sessao.session_id === inicial.session_id,
    );
  }, [opcoes]);

  const guardarOperacao = useCallback(
    (id: string | null) => {
      const chave = chaveRef.current;
      if (!chave) throw new FalhaApi('nao_autenticado', 401);
      if (id) {
        sessionStorage.setItem(chave, id);
        if (sessionStorage.getItem(chave) !== id) throw new Error();
      } else sessionStorage.removeItem(chave);
      definirPendente(id);
    },
    [definirPendente],
  );

  /** Fecha o formulário de senha: a senha some do estado e o campo volta a ficar fora do
   *  caminho. Repetido em quatro pontos do fluxo original; aqui é um lugar só. */
  const limparFormulario = useCallback(() => {
    definirNome('');
    definirEmail('');
    definirFuncao('');
    definirMetodo('');
    definirSenha('');
    definirMotivo('');
  }, []);

  const carregar = useCallback(
    async (adicionar = false): Promise<void> => {
      definirListaConfirmada(false);
      definirStatus('Consultando acessos…');
      const pagina = await servico.listar(
        adicionar ? (cursorRef.current ?? undefined) : undefined,
        { incluirCasosVigentes: true },
      );
      if (!atual()) return;
      definirListaConfirmada(true);
      const todos = adicionar ? [...itensRef.current, ...pagina.itens] : [...pagina.itens];
      itensRef.current = todos;
      definirItens(todos);
      cursorRef.current = pagina.proximo_cursor;
      definirTemMais(Boolean(pagina.proximo_cursor));
      // V3: a lista vazia aparece no estado vazio, como nas outras telas; o status só fala do resto.
      let frase = pagina.itens.length || adicionar ? 'Acessos consultados.' : '';
      if (pendenteRef.current) frase += ' Há um cadastro pendente de conferência.';
      if (!recuperacaoRef.current)
        frase += ' Recuperação local indisponível. Criação bloqueada; reabra a sessão.';
      definirStatus(frase.trim());
    },
    [servico, atual, definirListaConfirmada],
  );

  const executar = useCallback(
    async (acao: () => Promise<void>): Promise<void> => {
      if (ocupadaRef.current || !atual()) return;
      definirOcupada(true);
      try {
        await acao();
      } catch (erro) {
        if (!atual()) return;
        if (exigeNovoAcesso(erro)) {
          definirSenha('');
          opcoes.acessoPerdido(erro);
          return;
        }
        definirStatus(
          pendenteRef.current
            ? 'Cadastro sem confirmação. Confira a operação antes de criar outro acesso. A senha foi descartada e não será reenviada.'
            : 'Não foi possível consultar os acessos. Tente atualizar.',
        );
      } finally {
        definirOcupada(false);
      }
    },
    [atual, definirOcupada, opcoes],
  );

  const recuperar = useCallback(async (): Promise<void> => {
    const operacao = pendenteRef.current;
    if (!operacao) return;
    const item = await servico.consultarOperacao(operacao);
    if (!atual()) return;
    if (!item || item.estado === 'reservado') {
      definirStatus(
        'Resultado ainda não confirmado. A criação continua bloqueada; confira novamente mais tarde.',
      );
      return;
    }
    if (item.operacao_id !== operacao) throw new Error();
    guardarOperacao(null);
    limparFormulario();
    await carregar();
    if (atual())
      definirStatus(`${resultadoDaConta(item.estado, item.funcao)} Nenhuma senha foi reenviada.`);
  }, [servico, atual, guardarOperacao, limparFormulario, carregar]);

  const conferirLinha = useCallback(
    (item: Acesso) =>
      void executar(async () => {
        const confirmado = await servico.consultarOperacao(item.operacao_id);
        if (!atual()) return;
        if (!confirmado) {
          definirStatus('Não foi possível confirmar a situação deste cadastro.');
          return;
        }
        if (confirmado.operacao_id !== item.operacao_id) throw new Error();
        if (pendenteRef.current === confirmado.operacao_id && confirmado.estado !== 'reservado') {
          guardarOperacao(null);
          limparFormulario();
        }
        const trocados = itensRef.current.map((anterior) =>
          anterior.operacao_id === item.operacao_id ? confirmado : anterior,
        );
        itensRef.current = trocados;
        definirItens(trocados);
        definirStatus(`${estados[confirmado.estado]}.`);
      }),
    [executar, servico, atual, guardarOperacao, limparFormulario],
  );

  const abrirMudanca = useCallback((item: Acesso, acao: Mudanca['acao']) => {
    definirMotivoMudanca('');
    definirErroMotivoMudanca(undefined);
    definirMudanca({ item, acao });
  }, []);

  /* Revogar/reativar: o motivo é obrigatório e vai cifrado. Sem repetição automática; um
     resultado incerto manda conferir a situação da linha, nunca reenviar às cegas. */
  const confirmarMudanca = useCallback((): boolean => {
    const pedido = mudanca;
    const motivo = motivoMudanca.trim();
    if (!pedido) return true;
    if (!motivo) {
      definirErroMotivoMudanca('Informe o motivo.');
      return false;
    }
    if (motivo.length > 500) {
      definirErroMotivoMudanca('Use no máximo 500 caracteres.');
      return false;
    }
    const { item, acao } = pedido;
    void executar(async () => {
      definirStatus(acao === 'revogar' ? 'Revogando acesso…' : 'Reativando acesso…');
      let alterado: Acesso;
      try {
        alterado = await servico.mudarSituacao(item.operacao_id, { acao, motivo });
      } catch (erro) {
        if (
          atual() &&
          erro instanceof FalhaApi &&
          !erro.exigeReautenticacao &&
          ((erro.codigo === 'conflito' && erro.status === statusErroHttp.conflito) ||
            (erro.codigo === 'nao_encontrado' && erro.status === statusErroHttp.nao_encontrado))
        ) {
          definirStatus(
            acao === 'revogar'
              ? 'Acesso não revogado. A conta pode ser a última Administradora com entrada, a conta técnica ou já ter mudado de situação. Atualize a lista.'
              : 'Acesso não reativado. A conta já mudou de situação. Atualize a lista.',
          );
          return;
        }
        if (erro instanceof FalhaApi && erro.codigo === 'pendencia_externa') {
          definirStatus('Resultado não confirmado. Em Gerenciar, escolha Conferir situação.');
          return;
        }
        throw erro;
      }
      if (!atual()) return;
      if (alterado.operacao_id !== item.operacao_id) throw new Error();
      const trocados = itensRef.current.map((anterior) =>
        anterior.operacao_id === item.operacao_id ? alterado : anterior,
      );
      itensRef.current = trocados;
      definirItens(trocados);
      definirStatus(
        alterado.estado === 'revogado'
          ? `Acesso de ${rotuloExibicao(alterado.nome)} revogado. As sessões abertas foram encerradas e a entrada está bloqueada.`
          : `Acesso de ${rotuloExibicao(alterado.nome)} reativado. A pessoa precisa entrar de novo.`,
      );
    });
    return true;
  }, [mudanca, motivoMudanca, executar, servico, atual]);

  useEffect(() => {
    try {
      const salvo = chaveRef.current ? sessionStorage.getItem(chaveRef.current) : null;
      if (salvo && uuidSchema.safeParse(salvo).success) definirPendente(salvo);
    } catch {
      recuperacaoRef.current = false;
      marcarRecuperacao(false);
      definirStatus(
        'Armazenamento de recuperação indisponível. Reabra a sessão antes de criar acesso.',
      );
    }
    void executar(() => carregar());
  }, [executar, carregar, definirPendente]);

  useLayoutEffect(() => () => servico.desmontar(), [servico]);

  const interno = metodo === 'interno';
  const criacaoFechada = ocupada || Boolean(pendente) || !recuperacaoDisponivel || !listaConfirmada;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (
      ocupadaRef.current ||
      pendenteRef.current ||
      !recuperacaoRef.current ||
      !listaConfirmadaRef.current ||
      !atual()
    )
      return;
    definirEmailCriado('');
    const operacaoId = crypto.randomUUID();
    const dados = criarAcessoSchema.safeParse({
      operacao_id: operacaoId,
      nome,
      email,
      funcao,
      metodo,
      motivo,
      ...(metodo === 'interno' ? { senha } : {}),
    });
    if (!dados.success) {
      definirStatus(
        'Confira nome, e-mail, função, método e motivo. A senha interna precisa de pelo menos 12 caracteres.',
      );
      nomeRef.current?.querySelector('input')?.focus();
      return;
    }
    // A senha sai do DOM ANTES de a chamada partir, e `flushSync` é o que garante o
    // "antes": sem ele a repintura só aconteceria no fim do evento, com a requisição já
    // a caminho e o segredo ainda escrito no campo.
    flushSync(() => definirSenha(''));
    void executar(async () => {
      guardarOperacao(operacaoId);
      definirStatus('Criando acesso… A senha não ficará disponível para consulta.');
      let resultado: Acesso;
      try {
        resultado = await servico.criar(dados.data, crypto.randomUUID());
      } catch (erro) {
        // Só negativa HTTP coerente garante que a criação foi recusada. Ausência
        // de operação após timeout não cerca uma requisição ainda em execução.
        if (
          atual() &&
          erro instanceof FalhaApi &&
          !erro.exigeReautenticacao &&
          ((erro.codigo === 'entrada_invalida' &&
            erro.status === statusErroHttp.entrada_invalida) ||
            (erro.codigo === 'conflito' && erro.status === statusErroHttp.conflito) ||
            (erro.codigo === 'conflito_idempotencia' &&
              erro.status === statusErroHttp.conflito_idempotencia))
        ) {
          guardarOperacao(null);
          definirStatus(
            'Cadastro recusado. Confira os dados ou use outro e-mail. Nenhuma conta existente foi alterada; informe a senha novamente apenas para um novo envio.',
          );
          return;
        }
        throw erro;
      }
      if (!atual()) return;
      if (resultado.operacao_id !== operacaoId) throw new Error();
      if (resultado.estado === 'reservado') {
        definirStatus('Criação ainda não confirmada. Use Conferir cadastro pendente.');
        return;
      }
      guardarOperacao(null);
      limparFormulario();
      await carregar();
      // Escopo confirmado (SC-VIS-025-A): a conta dá entrada no sistema; casos e permissões
      // clínicas dependem de concessão na Ficha.
      if (atual()) {
        definirStatus(resultadoDaConta(resultado.estado, resultado.funcao));
        if (resultado.estado === 'aguardando_confirmacao_email' && resultado.metodo === 'interno')
          definirEmailCriado(dados.data.email);
      }
    });
  }

  function vincularCaso(item: Pessoa) {
    if (item.estado === 'ativo' && item.usuario_id && item.email) {
      opcoes.abrirCasos?.({ usuarioId: item.usuario_id, nome: item.nome, email: item.email });
    }
  }

  const termo = normalizar(busca);
  const visiveis = itens.filter((item) => {
    if (filtroFuncao && item.funcao !== filtroFuncao) return false;
    if (termo && !normalizar(item.nome).includes(termo) && !normalizar(item.email).includes(termo))
      return false;
    switch (filtroSituacao) {
      case 'aguardando':
        return (
          item.estado === 'aguardando_google' || item.estado === 'aguardando_confirmacao_email'
        );
      case 'sem_caso':
        return totalCasos(item) === 0;
      case 'pendencia':
        return (
          item.estado === 'reservado' ||
          item.estado === 'conflito' ||
          item.estado === 'falha_confirmada'
        );
      default:
        return !filtroSituacao || item.estado === filtroSituacao;
    }
  });

  const porUsuario = new Map(
    itens.filter((item) => item.usuario_id).map((item) => [item.usuario_id, item.nome]),
  );
  // Tabela em eixo único que vira lista rotulada sem largura (SC-VIS-025-B), como Equipe.
  const colunas: ReadonlyArray<ColunaTabela<Pessoa>> = [
    {
      titulo: 'Pessoa',
      largura: 'w-[27%]',
      celula: (item) => (
        <span className="administracao-pessoa-bloco">
          <span className="administracao-pessoa-email">{rotuloExibicao(item.nome)}</span>
          <span className="administracao-pessoa-detalhe">{item.email}</span>
        </span>
      ),
    },
    {
      titulo: 'Função',
      largura: 'w-[15%]',
      celula: (item) => traduzir(funcoes, item.funcao, 'função'),
    },
    {
      titulo: 'Entrada',
      largura: 'w-[11%]',
      celula: (item) => (item.metodo === 'interno' ? 'E-mail' : 'Google'),
    },
    {
      titulo: 'Casos',
      largura: 'w-[11%]',
      celula: (item) => {
        if (!aceitaVinculo(item)) {
          return <span aria-label="Não se aplica">—</span>;
        }
        const total = totalCasos(item);
        if (total !== undefined) return total;
        return opcoes.abrirCasos ? (
          <Botao
            tamanho="linha"
            peso="discreto"
            disabled={ocupada}
            aoAtivar={() => opcoes.abrirCasos?.()}
            rotuloLeitura={`Ver na ficha os casos de ${rotuloExibicao(item.nome)}`}
          >
            Ver na ficha
          </Botao>
        ) : (
          'Indisponível'
        );
      },
    },
    {
      titulo: 'Situação',
      largura: 'w-[20%]',
      celula: (item) => (
        <span className="administracao-pessoa-bloco">
          <MarcaEstado
            data-situacao={item.estado}
            tom={
              item.estado === 'ativo'
                ? 'padrao'
                : item.estado === 'revogado'
                  ? 'contorno'
                  : 'aguardando'
            }
            className="whitespace-normal"
          >
            {item.estado === 'aguardando_google'
              ? 'Aguardando entrada'
              : traduzir(estados, item.estado, 'estado')}
          </MarcaEstado>
          {totalCasos(item) === 0 ? (
            opcoes.abrirCasos ? (
              <Botao
                peso="discreto"
                tamanho="linha"
                disabled={ocupada}
                aoAtivar={() => vincularCaso(item)}
                rotuloLeitura={`Vincular caso a ${rotuloExibicao(item.nome)}`}
              >
                <span>Vincular caso</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </Botao>
            ) : (
              <span className="administracao-pessoa-detalhe">Vincular caso na ficha</span>
            )
          ) : null}
          {item.estado === 'revogado' && item.revogacao ? (
            <span className="administracao-pessoa-detalhe" data-revogacao={item.operacao_id}>
              <time dateTime={item.revogacao.em}>{formatarInstante(item.revogacao.em)}</time>
              {`, por ${
                porUsuario.get(item.revogacao.por_usuario_id) ?? 'outra conta da Administração'
              }. Motivo: ${item.revogacao.motivo}`}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      titulo: 'Ações',
      largura: 'w-[16%]',
      celula: (item) => (
        <details className="pessoas-gerenciar" key={item.operacao_id}>
          <summary>
            Gerenciar<span className="sr-only"> acesso de {rotuloExibicao(item.nome)}</span>
          </summary>
          <span className="administracao-pessoa-detalhe">
            Cadastro em <time dateTime={item.criado_em}>{formatarInstante(item.criado_em)}</time>
          </span>{' '}
          {item.estado === 'aguardando_google' ? (
            <span className="administracao-pessoa-detalhe">
              Peça que entre com o Google da organização.
            </span>
          ) : null}
          {item.estado === 'aguardando_confirmacao_email' ? (
            <span className="administracao-pessoa-detalhe">
              Peça que entre com a senha temporária e crie uma senha pessoal.
            </span>
          ) : null}
          {item.estado !== 'conflito' && item.estado !== 'falha_confirmada' ? (
            <span className="pessoas-acoes">
              <Botao
                peso="discreto"
                tamanho="linha"
                disabled={ocupada}
                aoAtivar={() => conferirLinha(item)}
              >
                Conferir situação
              </Botao>
              {revogavel(item) ? (
                <Botao
                  peso="discreto"
                  tamanho="linha"
                  disabled={ocupada}
                  marca="revogar-acesso"
                  aria-label={`Revogar acesso de ${rotuloExibicao(item.nome)}`}
                  aoAtivar={() => abrirMudanca(item, 'revogar')}
                >
                  Revogar acesso
                </Botao>
              ) : null}
              {item.estado === 'revogado' ? (
                <Botao
                  peso="discreto"
                  tamanho="linha"
                  disabled={ocupada}
                  marca="reativar-acesso"
                  aria-label={`Reativar acesso de ${rotuloExibicao(item.nome)}`}
                  aoAtivar={() => abrirMudanca(item, 'reativar')}
                >
                  Reativar acesso
                </Botao>
              ) : null}
            </span>
          ) : null}
        </details>
      ),
    },
  ];

  return (
    <section
      data-tela="acessos"
      data-largura="ampla"
      aria-busy={ocupada}
      className="francescato-tela administracao-colecao"
    >
      <header className="administracao-cabecalho">
        <div>
          <h2>Pessoas e acessos</h2>
          <p>Busque uma pessoa para conferir a conta, revisar o acesso ou vincular um caso.</p>
        </div>
        <Botao
          disabled={criacaoFechada}
          aoAtivar={() => nomeRef.current?.querySelector('input')?.focus()}
        >
          <Plus size={16} aria-hidden="true" /> Novo acesso
        </Botao>
      </header>
      <Superficie className="pessoas-diretorio">
        <div className="grid gap-4">
          <div className="pessoas-filtros">
            <Campo
              id="pessoas-busca"
              rotulo="Buscar pessoa"
              tipo="search"
              placeholder="Nome ou e-mail"
              autoComplete="off"
              value={busca}
              onChange={(evento) => definirBusca(evento.currentTarget.value)}
              classeEnvelope="mb-0"
            />
            <SelecaoAprimorada
              id="pessoas-funcao"
              rotulo="Filtrar por função"
              classeEnvelope="mb-0"
              value={filtroFuncao}
              onChange={(evento) => definirFiltroFuncao(evento.currentTarget.value)}
            >
              <option value="">Todas</option>
              {Object.entries(funcoes).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </SelecaoAprimorada>
            <SelecaoAprimorada
              id="pessoas-situacao"
              rotulo="Filtrar por situação"
              classeEnvelope="mb-0"
              value={filtroSituacao}
              onChange={(evento) => definirFiltroSituacao(evento.currentTarget.value)}
            >
              <option value="">Todas</option>
              <option value="ativo">Ativos</option>
              <option value="aguardando">Aguardando entrada</option>
              {itens.some((item) => totalCasos(item) !== undefined) ||
              filtroSituacao === 'sem_caso' ? (
                <option value="sem_caso">Vincular caso</option>
              ) : null}
              <option value="revogado">Revogados</option>
              <option value="pendencia">Cadastro a conferir</option>
            </SelecaoAprimorada>
            <Botao
              peso="discreto"
              disabled={ocupada}
              aoAtivar={() => void executar(() => carregar())}
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>Atualizar acessos</span>
            </Botao>
          </div>
          <div className="pessoas-resumo">
            <span aria-live="polite">
              {visiveis.length} de {itens.length}{' '}
              {itens.length === 1 ? 'pessoa carregada' : 'pessoas carregadas'}
              {temMais ? ' · Há mais acessos para carregar' : ''}
            </span>
            {opcoes.abrirCasos ? (
              <Botao
                peso="discreto"
                tamanho="linha"
                disabled={ocupada}
                aoAtivar={() => opcoes.abrirCasos?.()}
              >
                Abrir casos <ArrowUpRight size={15} aria-hidden="true" />
              </Botao>
            ) : null}
          </div>
          <output
            className={
              status === 'Acessos consultados.'
                ? 'sr-only'
                : 'm-0 block text-(length:--texto-1) text-texto-suave empty:hidden'
            }
            aria-live="polite"
          >
            {status}
          </output>
          {emailCriado ? <MensagemPrimeiroAcesso email={emailCriado} /> : null}
          <Botao
            peso="secundario"
            hidden={!pendente}
            disabled={ocupada}
            className="justify-self-start"
            aoAtivar={() => void executar(recuperar)}
          >
            Conferir cadastro pendente
          </Botao>
          {listaConfirmada && !ocupada && itens.length === 0 ? (
            <EstadoVazio
              titulo="Nenhum acesso criado por esta administração ainda."
              texto="Preencha o novo acesso abaixo."
            />
          ) : null}
          {listaConfirmada && !ocupada && itens.length > 0 && visiveis.length === 0 ? (
            <div className="grid justify-items-center gap-2">
              <p className="m-0">Nenhuma pessoa encontrada entre os acessos carregados.</p>
              <Botao
                peso="discreto"
                aoAtivar={() => {
                  definirBusca('');
                  definirFiltroFuncao('');
                  definirFiltroSituacao('');
                }}
              >
                Limpar filtros
              </Botao>
            </div>
          ) : null}
          <Esqueleto
            ocupado={ocupada}
            hidden={listaConfirmada && !ocupada && visiveis.length === 0}
          >
            <div className="@container/acessos min-w-0">
              <ListaRotulada
                itens={visiveis}
                colunas={colunas}
                chave={(item) => item.operacao_id}
                rotulo="Acessos criados por esta administração"
                className="administracao-registros-lista @tabela/acessos:hidden"
              />
              <Tabela
                itens={visiveis}
                colunas={colunas}
                chave={(item) => item.operacao_id}
                rotulo="Acessos criados por esta administração"
                className="administracao-registros-tabela hidden @tabela/acessos:table"
              />
            </div>
          </Esqueleto>
          <Botao
            peso="secundario"
            hidden={!temMais}
            disabled={ocupada}
            className="justify-self-start"
            aoAtivar={() => {
              if (cursorRef.current) void executar(() => carregar(true));
            }}
          >
            Carregar mais acessos
          </Botao>
        </div>
      </Superficie>

      <Dialogo
        aberto={mudanca !== null}
        aoFechar={() => definirMudanca(null)}
        medida="decisao"
        titulo={
          mudanca?.acao === 'reativar'
            ? `Reativar o acesso de ${rotuloExibicao(mudanca.item.nome)}?`
            : `Revogar o acesso de ${rotuloExibicao(mudanca?.item.nome ?? '')}?`
        }
        descricao={
          mudanca?.acao === 'reativar'
            ? 'A conta volta a entrar no sistema com o mesmo e-mail e senha ou Google. Os vínculos de caso não mudam.'
            : mudanca && mudanca.item.usuario_id === identidadeRef.current?.usuario_id
              ? 'Esta é a sua conta. As suas sessões serão encerradas agora e você sairá do sistema.'
              : 'As sessões abertas desta pessoa serão encerradas agora e ela não conseguirá entrar até ser reativada. Os vínculos de caso não mudam.'
        }
        acoes={[
          { rotulo: 'Cancelar', peso: 'secundario', focoInicial: true },
          {
            rotulo: mudanca?.acao === 'reativar' ? 'Reativar acesso' : 'Revogar acesso',
            peso: 'principal',
            marca: mudanca?.acao === 'reativar' ? 'reativar-conta' : 'revogar-conta',
            aoAtivar: confirmarMudanca,
          },
        ]}
      >
        <AreaTexto
          id="acesso-motivo-mudanca"
          rotulo={mudanca?.acao === 'reativar' ? 'Motivo da reativação' : 'Motivo do encerramento'}
          placeholder={
            mudanca?.acao === 'reativar' ? 'Voltou a acompanhar o caso' : 'A pessoa saiu da equipe'
          }
          marcaRotulo="obrigatório"
          required
          maxLength={500}
          value={motivoMudanca}
          erro={erroMotivoMudanca}
          onChange={(evento) => {
            definirMotivoMudanca(evento.currentTarget.value);
            definirErroMotivoMudanca(undefined);
          }}
          classeEnvelope="mb-0"
        />
      </Dialogo>

      <Superficie
        titulo="Novo acesso"
        descricao="A senha temporária só fica disponível antes do envio. A pessoa deve trocá-la no primeiro acesso."
      >
        {/* `.administracao-conteudo form` (camada legado, compartilhada) punha uma segunda
            moldura dentro da superfície: as utilitárias a desfazem. */}
        <form
          method="post"
          onSubmit={enviar}
          noValidate
          className="m-0 max-w-none rounded-none border-0 bg-transparent p-0"
        >
          <fieldset disabled={criacaoFechada} className="m-0 min-w-0 border-0 p-0">
            <legend className="sr-only m-0 p-0 text-(length:--texto-1) font-semibold text-texto-suave">
              Novo acesso
            </legend>
            {/* Campos relacionados lado a lado quando a largura comporta rótulo, ajuda e
                erro (módulo de formulário de R11); em coluna no celular. */}
            <div className="grid gap-4 [&>*]:min-w-0 min-[1100px]:grid-cols-2 min-[1100px]:gap-x-6">
              <div ref={nomeRef}>
                <Campo
                  id="acesso-nome"
                  rotulo="Nome"
                  placeholder="Lara Martins"
                  marcaRotulo="obrigatório"
                  required
                  maxLength={200}
                  autoComplete="name"
                  value={nome}
                  onChange={(evento) => definirNome(evento.currentTarget.value)}
                  classeEnvelope="mb-0"
                />
              </div>
              <Campo
                id="acesso-email"
                rotulo="E-mail usado para entrar"
                placeholder="lara@exemplo.test"
                tipo="email"
                marcaRotulo="obrigatório"
                required
                maxLength={254}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(evento) => definirEmail(evento.currentTarget.value)}
                classeEnvelope="mb-0"
              />
              <SelecaoAprimorada
                id="acesso-funcao"
                rotulo="Função"
                marcaRotulo="obrigatório"
                dica={funcao === 'financeiro' ? escopoFinanceiro : undefined}
                required
                value={funcao}
                onChange={(evento) => {
                  const nova = evento.currentTarget.value;
                  definirFuncao(nova);
                  // Financeiro por Google entra pelo convite de Equipe; aqui só e-mail e senha.
                  if (nova === 'financeiro' && metodo === 'google_workspace') definirMetodo('');
                }}
                classeEnvelope="mb-0"
              >
                <option value="">Selecione a função</option>
                {Object.entries(funcoes).map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </SelecaoAprimorada>
              <SelecaoAprimorada
                id="acesso-metodo"
                rotulo="Como esta pessoa entrará"
                dicaContextual="metodoAcesso"
                marcaRotulo="obrigatório"
                required
                value={metodo}
                onChange={(evento) => {
                  // Trocar de método descarta a senha digitada: ela só vale para o método
                  // interno, e guardá-la em memória entre trocas é guardar um segredo que
                  // ninguém pediu.
                  definirSenha('');
                  definirMetodo(evento.currentTarget.value);
                }}
                classeEnvelope="mb-0"
              >
                <option value="">Selecione o método</option>
                <option value="google_workspace" disabled={funcao === 'financeiro'}>
                  Google da organização
                </option>
                <option value="interno">E-mail e senha</option>
              </SelecaoAprimorada>
              {/* O campo continua montado quando o método não é interno, e apenas oculto:
                  desmontá-lo faria o rótulo e a dica sumirem da leitura e reapareceram a
                  cada troca de método. Desligado, ele não entra no envio. */}
              <div hidden={!interno}>
                <Campo
                  id="acesso-senha"
                  rotulo="Senha temporária (pelo menos 12 caracteres)"
                  placeholder="Uma frase longa, fácil de lembrar"
                  tipo="password"
                  marcaRotulo={interno ? 'obrigatório' : 'não usada neste método'}
                  required={interno}
                  disabled={!interno}
                  minLength={12}
                  maxLength={1024}
                  autoComplete="new-password"
                  value={senha}
                  onChange={(evento) => definirSenha(evento.currentTarget.value)}
                  classeEnvelope="mb-0"
                />
                {interno ? (
                  <AcoesSenhaTemporaria senha={senha} definirSenha={definirSenha} />
                ) : null}
              </div>
              <div className="min-[1100px]:col-span-2">
                <AreaTexto
                  id="acesso-motivo"
                  rotulo="Por que esta pessoa precisa de acesso?"
                  placeholder="Vai acompanhar a fonoaudiologia do caso"
                  dicaContextual="motivoAcesso"
                  marcaRotulo="obrigatório"
                  required
                  maxLength={500}
                  value={motivo}
                  onChange={(evento) => definirMotivo(evento.currentTarget.value)}
                  classeEnvelope="mb-0"
                />
              </div>
              <div className="min-[1100px]:col-span-2">
                <Botao peso="principal" tipo="submit">
                  Criar acesso
                </Botao>
              </div>
            </div>
          </fieldset>
        </form>
      </Superficie>
    </section>
  );
}
