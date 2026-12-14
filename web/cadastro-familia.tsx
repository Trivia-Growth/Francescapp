/* Jornada #59, 2C-1: a família corrige o nome de preferência pelo Portal, e a equipe que gere o
 * caso vê o que mudou e pode desfazer (decisão do dono de 14/12/2026).
 *
 * Princípios do dono: um passo de cada vez (ver → escrever → conferir → pronto), exemplo
 * esmaecido no campo, tom delicado e aviso claro de que a equipe será avisada. O servidor decide
 * alçada, versão e idempotência; a tela só guarda o pedido pendente em memória (nunca em Web
 * Storage, URL ou cache). Um 404 significa "edição desligada": nada aparece. */
import { useEffect, useRef, useState } from 'react';
import {
  type AlteracaoCadastroFamilia,
  type CadastroFamilia,
  nomePreferenciaFamiliaSchema,
} from '../packages/contracts/src/cadastro-familia.js';
import { type ClienteFFCM, exigeNovoAcesso, FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';

const formatoData = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const formatoInstante = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const regraNome = 'Use até 200 caracteres, sem quebras de linha ou símbolos invisíveis.';
const codigo = (erro: unknown) => (erro instanceof FalhaApi ? erro.codigo : '');
const indisponivel = (erro: unknown) => erro instanceof FalhaApi && erro.status === 404;

function descreverUltima(ultima: CadastroFamilia['ultima_alteracao']): string {
  if (!ultima) return '';
  const quando = formatoData.format(new Date(ultima.em));
  if (ultima.tipo === 'reversao') return `Restaurado pela equipe em ${quando}.`;
  return ultima.por_voce
    ? `Atualizado por você em ${quando}.`
    : `Atualizado por outra pessoa da família em ${quando}.`;
}

type ServicoFamilia = Pick<ClienteFFCM, 'consultarCadastroFamilia' | 'alterarCadastroFamilia'>;
type Fase = 'lendo' | 'indisponivel' | 'erro' | 'ver' | 'editar' | 'conferir' | 'gravando';

/** Cartão do Portal: "Como gosta de ser chamado(a)". Some por inteiro com a edição desligada. */
export function EdicaoNomePreferencia({
  pacienteId,
  servico,
  aoPerderAcesso,
}: {
  pacienteId: string;
  servico: ServicoFamilia;
  aoPerderAcesso: (erro: unknown) => void;
}) {
  const [fase, definirFase] = useState<Fase>('lendo');
  const [dados, definirDados] = useState<CadastroFamilia | null>(null);
  const [rascunho, definirRascunho] = useState('');
  const [mensagem, definirMensagem] = useState('');
  const [erroCampo, definirErroCampo] = useState('');
  const [tentativa, definirTentativa] = useState(0);
  // O mesmo pedido (texto e versão) repete o mesmo `comando_id`; qualquer mudança gera outro.
  const pendente = useRef<{ valor: string; versao: number; comando_id: string } | null>(null);
  const controle = useRef<AbortController | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const perderAcesso = useRef(aoPerderAcesso);
  perderAcesso.current = aoPerderAcesso;
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const id = `nome-preferencia-${pacienteId}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tentativa` é o gatilho do "Tentar novamente".
  useEffect(() => {
    const atual = new AbortController();
    controle.current?.abort();
    controle.current = atual;
    definirFase('lendo');
    servicoAtual.current
      .consultarCadastroFamilia(pacienteId, atual.signal)
      .then((recebido) => {
        if (atual.signal.aborted) return;
        if (recebido.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
        definirDados(recebido);
        definirFase('ver');
      })
      .catch((erro: unknown) => {
        if (atual.signal.aborted) return;
        if (indisponivel(erro)) return definirFase('indisponivel');
        if (exigeNovoAcesso(erro)) return perderAcesso.current(erro);
        definirFase('erro');
      });
    return () => atual.abort();
  }, [pacienteId, tentativa]);

  useEffect(() => {
    if (fase === 'editar') campo.current?.focus();
    else if (fase === 'conferir' || (fase === 'ver' && mensagem)) titulo.current?.focus();
  }, [fase, mensagem]);

  if (fase === 'indisponivel') return null;
  if (fase === 'lendo' && !dados) return <Esqueleto ocupado className="portal-familia-esqueleto" />;
  if (fase === 'erro' && !dados)
    return (
      <section
        className="portal-familia-cartao grid gap-sistema-3"
        aria-label="Nome de preferência"
      >
        {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho de leitura que as telas já usam. */}
        <p className="m-0" role="status">
          Não conseguimos abrir este dado agora.
        </p>
        <Botao
          peso="secundario"
          className="justify-self-start"
          aoAtivar={() => definirTentativa((n) => n + 1)}
        >
          Tentar novamente
        </Botao>
      </section>
    );
  if (!dados) return null;

  const atual = dados.nome_preferencia;
  // Mesma regra do servidor: sem caracteres invisíveis ou quebras; espaços normalizados.
  const validado = nomePreferenciaFamiliaSchema.safeParse(rascunho);
  const novo = validado.success ? validado.data : rascunho.trim();
  const gravar = async () => {
    if (
      !pendente.current ||
      pendente.current.valor !== novo ||
      pendente.current.versao !== dados.versao
    )
      pendente.current = { valor: novo, versao: dados.versao, comando_id: crypto.randomUUID() };
    const pedido = pendente.current;
    const sinal = new AbortController();
    controle.current?.abort();
    controle.current = sinal;
    definirFase('gravando');
    definirMensagem('Salvando…');
    try {
      const recebido = await servico.alterarCadastroFamilia(
        pacienteId,
        {
          campo: 'nome_preferencia',
          valor: pedido.valor,
          versao_esperada: pedido.versao,
          comando_id: pedido.comando_id,
        },
        sinal.signal,
      );
      if (sinal.signal.aborted) return;
      if (recebido.paciente_id !== pacienteId) throw new FalhaApi('servico_indisponivel');
      pendente.current = null;
      definirDados(recebido);
      definirRascunho('');
      definirMensagem('Pronto. O nome de preferência foi atualizado e a equipe foi avisada.');
      definirFase('ver');
    } catch (erro) {
      if (sinal.signal.aborted) return;
      if (indisponivel(erro)) return definirFase('indisponivel');
      if (exigeNovoAcesso(erro)) return aoPerderAcesso(erro);
      if (codigo(erro) === 'conflito_versao') {
        // Outra pessoa salvou antes: mostra o valor atual e devolve o texto digitado ao campo.
        try {
          const vigente = await servico.consultarCadastroFamilia(pacienteId, sinal.signal);
          if (vigente.paciente_id === pacienteId) definirDados(vigente);
        } catch {
          /* O próximo passo explica e permite tentar de novo. */
        }
        definirMensagem(
          'Outra pessoa da família atualizou este dado agora. Mostramos o valor atual; confira antes de mudar.',
        );
        return definirFase('editar');
      }
      if (codigo(erro) === 'limite_excedido') {
        definirMensagem('Você já fez muitas alterações hoje. Tente amanhã ou fale com a equipe.');
        return definirFase('ver');
      }
      if (codigo(erro) === 'entrada_invalida') {
        definirErroCampo(regraNome);
        definirMensagem('');
        return definirFase('editar');
      }
      // Falha de rede ou serviço: o mesmo pedido pode ser repetido com segurança.
      definirMensagem('Não foi possível salvar agora. Você pode tentar de novo em instantes.');
      definirFase('conferir');
    }
  };

  return (
    <section
      className="portal-familia-cartao grid gap-sistema-3"
      aria-labelledby={`${id}-titulo`}
      data-fase={fase}
    >
      <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1} className="m-0 text-secao">
        {fase === 'conferir' || fase === 'gravando'
          ? 'Confira antes de salvar'
          : 'Como gosta de ser chamado(a)'}
      </h2>
      {fase === 'ver' || fase === 'lendo' || fase === 'erro' ? (
        <>
          <p className="m-0 text-corpo wrap-anywhere">{atual ?? 'Ainda não informado'}</p>
          {dados.ultima_alteracao ? (
            <p className="m-0 text-meta text-sistema-texto-secundario">
              {descreverUltima(dados.ultima_alteracao)}
            </p>
          ) : null}
          <Botao
            peso="secundario"
            className="justify-self-start"
            aoAtivar={() => {
              definirRascunho(atual ?? '');
              definirErroCampo('');
              definirMensagem('');
              definirFase('editar');
            }}
          >
            Corrigir
          </Botao>
        </>
      ) : null}
      {fase === 'editar' ? (
        <form
          className="grid gap-sistema-3"
          onSubmit={(evento) => {
            evento.preventDefault();
            if (!validado.success) return definirErroCampo(regraNome);
            if (novo === atual) return definirErroCampo('O nome é igual ao atual.');
            definirErroCampo('');
            definirMensagem('');
            definirFase('conferir');
          }}
        >
          <Campo
            ref={campo}
            id={id}
            rotulo="Como a pessoa acompanhada gosta de ser chamada"
            dica="Pode ser um apelido ou a forma de tratamento que ela reconhece. A equipe responsável pelo caso será avisada da mudança."
            placeholder="Ex.: Juca"
            maxLength={200}
            autoComplete="off"
            value={rascunho}
            erro={erroCampo}
            onChange={(evento) => definirRascunho(evento.currentTarget.value)}
          />
          <div className="flex flex-wrap gap-sistema-2">
            <Botao peso="principal" tipo="submit">
              Continuar
            </Botao>
            <Botao
              peso="discreto"
              aoAtivar={() => {
                pendente.current = null;
                definirMensagem('');
                definirFase('ver');
              }}
            >
              Cancelar
            </Botao>
          </div>
        </form>
      ) : null}
      {fase === 'conferir' || fase === 'gravando' ? (
        <>
          <dl className="m-0 grid gap-sistema-2">
            <div className="grid gap-sistema-1">
              <dt className="text-meta text-sistema-texto-secundario">Antes</dt>
              <dd className="m-0 wrap-anywhere">{atual ?? 'Ainda não informado'}</dd>
            </div>
            <div className="grid gap-sistema-1">
              <dt className="text-meta text-sistema-texto-secundario">Depois</dt>
              <dd className="m-0 wrap-anywhere">{novo}</dd>
            </div>
          </dl>
          <p className="m-0 text-corpo">
            Ao confirmar, a equipe responsável pelo caso recebe um aviso e pode conferir a mudança.
          </p>
          <div className="flex flex-wrap gap-sistema-2">
            <Botao
              peso="principal"
              salvando={fase === 'gravando'}
              disabled={fase === 'gravando'}
              aoAtivar={() => void gravar()}
            >
              Confirmar alteração
            </Botao>
            <Botao
              peso="discreto"
              disabled={fase === 'gravando'}
              aoAtivar={() => {
                definirMensagem('');
                definirFase('editar');
              }}
            >
              Voltar e corrigir
            </Botao>
          </div>
        </>
      ) : null}
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho de leitura que as telas já usam. */}
      <p role="status" aria-live="polite" className="m-0 text-meta empty:hidden">
        {mensagem}
      </p>
    </section>
  );
}

type ServicoEquipe = Pick<ClienteFFCM, 'consultarAlteracoesFamilia' | 'desfazerAlteracaoFamilia'>;
const vazio = (valor: string | null) => valor ?? 'vazio';

/** Gestão do caso: o que a família mudou pelo Portal, com "Desfazer". Para quem não gere o caso
 * (403) ou com a edição desligada (404), não aparece nada e a sessão não é tocada. */
export function PainelAlteracoesFamilia({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: ServicoEquipe;
  acessoPerdido: (erro: unknown) => boolean;
}) {
  const [itens, definirItens] = useState<readonly AlteracaoCadastroFamilia[] | null>(null);
  const [oculto, definirOculto] = useState(false);
  const [confirmando, definirConfirmando] = useState<string | null>(null);
  const [ocupado, definirOcupado] = useState(false);
  const [mensagem, definirMensagem] = useState('');
  const pendente = useRef<{ alteracao_id: string; comando_id: string } | null>(null);
  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const perder = useRef(acessoPerdido);
  perder.current = acessoPerdido;

  useEffect(() => {
    const atual = new AbortController();
    servicoAtual.current
      .consultarAlteracoesFamilia(pacienteId, atual.signal)
      .then((recebido) => {
        if (!atual.signal.aborted) definirItens(recebido.itens);
      })
      .catch((erro: unknown) => {
        if (atual.signal.aborted) return;
        if (erro instanceof FalhaApi && (erro.status === 404 || erro.status === 403))
          return definirOculto(true);
        if (erro instanceof FalhaApi && erro.status === 401 && perder.current(erro)) return;
        definirOculto(true);
      });
    return () => atual.abort();
  }, [pacienteId]);

  if (oculto) return null;
  const titulo = `alteracoes-familia-${pacienteId}`;
  const desfazer = async (alteracaoId: string) => {
    if (pendente.current?.alteracao_id !== alteracaoId)
      pendente.current = { alteracao_id: alteracaoId, comando_id: crypto.randomUUID() };
    definirOcupado(true);
    definirMensagem('Desfazendo…');
    try {
      const recebido = await servico.desfazerAlteracaoFamilia(pacienteId, pendente.current);
      pendente.current = null;
      definirItens(recebido.itens);
      definirConfirmando(null);
      definirMensagem('Alteração desfeita. O valor anterior voltou ao cadastro.');
    } catch (erro) {
      if (erro instanceof FalhaApi && erro.status === 401 && perder.current(erro)) return;
      if (codigo(erro) === 'conflito_versao' || codigo(erro) === 'nao_encontrado') {
        pendente.current = null;
        definirConfirmando(null);
        definirMensagem('Este dado mudou de novo depois desta alteração. A lista foi atualizada.');
        try {
          definirItens((await servico.consultarAlteracoesFamilia(pacienteId)).itens);
        } catch {
          /* Mantém a lista anterior. */
        }
      } else definirMensagem('Não foi possível desfazer agora. Tente de novo em instantes.');
    } finally {
      definirOcupado(false);
    }
  };

  return (
    <section className="grid min-w-0 gap-sistema-3" aria-labelledby={titulo}>
      <h2 id={titulo} className="m-0 text-secao">
        Alterações feitas pela família
      </h2>
      {itens === null ? (
        <Esqueleto ocupado />
      ) : itens.length === 0 ? (
        <p className="m-0 text-corpo text-sistema-texto-secundario">
          A família ainda não alterou dados pelo Portal.
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-sistema-2 p-0">
          {itens.map((item) => (
            <li
              key={item.id}
              className="grid gap-sistema-1 rounded-superficie bg-sistema-superficie p-sistema-3"
              data-tipo={item.tipo}
            >
              <p className="m-0 font-semibold">Nome de preferência</p>
              <p className="m-0 wrap-anywhere">
                Antes: {vazio(item.valor_anterior)} · Depois: {vazio(item.valor_novo)}
              </p>
              <p className="m-0 text-meta text-sistema-texto-secundario">
                {item.tipo === 'familia' ? 'Pela família' : 'Restaurado pela equipe'} em{' '}
                {formatoInstante.format(new Date(item.criado_em))}
                {item.desfeita ? ' · desfeita' : ''}
              </p>
              {item.pode_desfazer && confirmando !== item.id ? (
                <Botao
                  peso="discreto"
                  className="justify-self-start"
                  disabled={ocupado}
                  aoAtivar={() => {
                    definirMensagem('');
                    definirConfirmando(item.id);
                  }}
                >
                  Desfazer
                </Botao>
              ) : null}
              {confirmando === item.id ? (
                <div className="grid gap-sistema-2">
                  <p className="m-0">
                    Voltar para “{vazio(item.valor_anterior)}”? A família verá que a equipe
                    restaurou o valor anterior.
                  </p>
                  <div className="flex flex-wrap gap-sistema-2">
                    <Botao peso="perigo" disabled={ocupado} aoAtivar={() => void desfazer(item.id)}>
                      Desfazer alteração
                    </Botao>
                    <Botao
                      peso="discreto"
                      disabled={ocupado}
                      aoAtivar={() => definirConfirmando(null)}
                    >
                      Cancelar
                    </Botao>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` é o gancho de leitura que as telas já usam. */}
      <p role="status" aria-live="polite" className="m-0 text-meta empty:hidden">
        {mensagem}
      </p>
    </section>
  );
}
