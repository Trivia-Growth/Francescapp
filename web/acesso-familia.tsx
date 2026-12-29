import { familiaJaTinhaAcesso } from './dar-acesso-execucao.js';
import { rotuloExibicao } from './rotulo-exibicao.js';
/* Acesso da família na Ficha (Orca 27, FR-037, decisão D3).
 *
 * A Administradora, ou o CM responsável pelo caso, dá a uma conta Família ativa acesso a este
 * caso pelo e-mail confirmado, inclusive após aceite de convite, e encerra
 * esse acesso. Quem autoriza é o servidor; a seção só aparece para quem gere o caso, mas
 * esconder não é controle.
 *
 * Mesmas garantias da tela anterior (VIS-018), porque concede acesso a dado clínico:
 * - `exigeNovoAcesso` retira a seção inteira ANTES de avisar `acessoPerdido`;
 * - uma operação por vez: concessão e encerramentos dividem a mesma trava;
 * - concessão e encerramento exigem motivo; acesso encerrado nunca volta a oferecer o
 *   formulário de encerramento;
 * - cada envio de concessão leva um `acesso_id` próprio, repetido só no reenvio do mesmo
 *   pedido incerto, para não duplicar.
 *
 * Os canais de convite são decididos pelo serviço da Administração. */
import { lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { VinculoFamilia } from '../packages/contracts/src/vinculo-familia.ts';
import { type ClienteFFCM, exigeNovoAcesso, FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { EsperaComForma } from './componentes/ui/espera-com-forma.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import './estilos/tema.css';
import './estilos/acesso-familia.css';
import type { ServicoVinculoFamilia } from './servico-vinculo-familia-http.js';
import { hashFicha } from './ficha-paciente.js';
import type { ServicoAcessos } from './servico-acessos-http.js';
import { Formulario, valorDe } from './telas/formulario.js';

const AVISO_SEM_CONEXAO =
  'Não foi possível falar com o servidor. Confira a conexão e tente de novo.';

function codigo(erro: unknown): string | null {
  return erro instanceof FalhaApi ? erro.codigo : null;
}

function mensagemConcessao(erro: unknown): string {
  switch (codigo(erro)) {
    case 'nao_encontrado':
      return 'Não encontramos uma conta da família ativa com este e-mail. Confira o endereço usado para entrar e se a pessoa já aceitou o convite ou confirmou o cadastro.';
    case 'limite_excedido':
      return 'Este caso já tem 20 contas da família com acesso. Encerre uma antes de dar outro acesso.';
    case 'sem_permissao':
      return 'Você não pode dar acesso a este caso. Só a Administradora e o case manager responsável podem.';
    case 'entrada_invalida':
      return 'Confira o e-mail e o motivo.';
    case 'falha_conexao':
      return AVISO_SEM_CONEXAO;
    case 'resultado_incerto':
      return 'Não deu para confirmar se o acesso foi dado. Envie de novo: o mesmo pedido não duplica.';
    default:
      return 'Não foi possível dar o acesso agora. Tente de novo.';
  }
}

function mensagemEncerramento(erro: unknown): string {
  switch (codigo(erro)) {
    case 'sem_permissao':
      return 'Você não pode encerrar acessos deste caso.';
    case 'nao_encontrado':
      return 'Este acesso não está mais neste caso. A lista foi atualizada.';
    case 'falha_conexao':
      return AVISO_SEM_CONEXAO;
    default:
      return 'Não foi possível encerrar o acesso agora. Tente de novo.';
  }
}

function formatarData(valor: string | null): string {
  if (!valor) return '';
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? '' : data.toLocaleDateString('pt-BR');
}

function referenciaDoVinculo(item: VinculoFamilia, itens: readonly VinculoFamilia[]) {
  const codigo = item.acesso_id;
  let tamanho = 6;
  while (
    tamanho < codigo.length &&
    itens.some(
      (outro) => outro.acesso_id !== codigo && outro.acesso_id.endsWith(codigo.slice(-tamanho)),
    )
  )
    tamanho++;
  return codigo.slice(-tamanho);
}

function ItemAcessoFamilia({
  referencia,
  item,
  desabilitado,
  aoEncerrar,
}: {
  referencia: string;
  item: VinculoFamilia;
  desabilitado: boolean;
  aoEncerrar: (formulario: HTMLFormElement, item: VinculoFamilia) => void;
}) {
  const [confirmando, definirConfirmando] = useState(false);
  const [erroMotivo, definirErroMotivo] = useState('');
  const [valorMotivo, definirValorMotivo] = useState('');
  const motivo = useRef<HTMLInputElement>(null);
  const identificacao = rotuloExibicao(item.nome ?? item.email ?? `Vínculo …${referencia}`);
  const cancelar = () => {
    definirConfirmando(false);
    definirErroMotivo('');
    definirValorMotivo('');
  };
  const encerrado = item.revogada_em !== null;
  const desde = formatarData(item.concedido_em);
  const descricao = encerrado
    ? `De ${desde} a ${formatarData(item.revogada_em)}`
    : `Desde ${desde}`;
  return (
    <li className="vinculo-da-familia">
      <div className="grid min-w-0 justify-items-start gap-sistema-1">
        <p className="m-0 min-w-0 max-w-texto break-words text-corpo text-sistema-texto">
          {identificacao}
          {!item.nome && !item.email ? (
            <span className="block text-meta text-sistema-texto-secundario">
              Nome e e-mail indisponíveis
            </span>
          ) : null}
          {item.nome && item.email ? (
            <span className="block text-meta text-sistema-texto-secundario">{item.email}</span>
          ) : null}
        </p>
        <div className="flex min-w-0 flex-wrap items-center gap-sistema-2">
          <MarcaEstado tom={encerrado ? 'suave' : 'padrao'}>
            {encerrado ? 'Acesso encerrado' : 'Acompanha o caso'}
          </MarcaEstado>
          <span className="text-meta text-sistema-texto-secundario">{descricao}</span>
        </div>
      </div>
      {encerrado ? null : (
        <div>
          <Botao
            peso="discreto"
            disabled={desabilitado}
            aria-label={`Encerrar acesso de ${identificacao}`}
            aoAtivar={() => definirConfirmando(true)}
          >
            Encerrar acesso…
          </Botao>
        </div>
      )}
      <Dialogo
        aberto={!encerrado && confirmando}
        aoFechar={cancelar}
        titulo={`Encerrar o acesso de ${identificacao}?`}
        descricao={
          !item.nome && !item.email
            ? 'Nome e e-mail indisponíveis. Confirme com a administração de quem é este vínculo antes de prosseguir. A conta deixará de ver o caso ao entrar.'
            : item.nome && item.email
              ? `A conta ${item.email} deixará de ver o caso ao entrar.`
              : 'Esta conta deixará de ver o caso ao entrar.'
        }
        medida="decisao"
      >
        <Formulario
          aria-label={`Confirmar encerramento de ${identificacao}`}
          aoEnviar={(formulario) => {
            if (!valorDe(formulario, 'motivo').trim()) {
              flushSync(() => definirErroMotivo('Informe o motivo para encerrar o acesso.'));
              motivo.current?.focus();
              return;
            }
            aoEncerrar(formulario, item);
            definirConfirmando(false);
          }}
          noValidate
          className="m-0 grid min-w-0 max-w-none gap-sistema-3 rounded-none border-0 bg-transparent p-0"
        >
          <fieldset disabled={desabilitado} className="m-0 grid min-w-0 gap-sistema-3 border-0 p-0">
            <Campo
              id={`acesso-familia-motivo-${item.acesso_id}`}
              name="motivo"
              ref={motivo}
              erro={erroMotivo}
              value={valorMotivo}
              onChange={(evento) => {
                definirValorMotivo(evento.currentTarget.value);
                definirErroMotivo('');
              }}
              rotulo="Motivo do encerramento"
              placeholder="ex.: O acesso era temporário"
              required
              maxLength={500}
              classeEnvelope="mb-0 max-w-formulario"
            />
            <div className="flex flex-wrap justify-end gap-sistema-2">
              <Botao className="m-0" peso="discreto" aoAtivar={cancelar}>
                Manter acesso
              </Botao>
              <Botao className="m-0" peso="perigo" tipo="submit">
                Encerrar acesso
              </Botao>
            </div>
          </fieldset>
        </Formulario>
      </Dialogo>
    </li>
  );
}

const AssistenteDarAcesso = lazy(async () => ({
  default: (await import('./dar-acesso.js')).AssistenteDarAcesso,
}));

export function TelaAcessoFamilia({
  nomeCaso,
  modo,
  convites,
  api,
  acessos,
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  nomeCaso?: string;
  modo?: 'administracao' | 'case_manager';
  convites?: ReactNode;
  api?: ClienteFFCM;
  acessos?: () => ServicoAcessos;
  servico: ServicoVinculoFamilia;
  acessoPerdido: (erro: unknown) => void;
}) {
  const [revisao, definirRevisao] = useState<{ email: string; motivo: string } | null>(null);
  const [contas, definirContas] = useState<ServicoAcessos | null>(null);
  const formularioVinculo = useRef<HTMLFormElement | null>(null);
  const lista = useRef<HTMLHeadingElement>(null);
  const enviando = useRef(false);
  const [descartada, definirDescartada] = useState(false);
  const [status, definirStatus] = useState('');
  const [itens, definirItens] = useState<readonly VinculoFamilia[]>([]);
  const [carregando, definirCarregando] = useState(true);
  const [ocupado, definirOcupado] = useState<string | null>(null);
  const [erroConcessao, definirErroConcessao] = useState('');
  const [erroMotivo, definirErroMotivo] = useState('');

  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;
  const tituloLista = useRef<HTMLHeadingElement>(null);
  const trava = useRef<string | null>(null);
  /** Id do pedido de concessão em aberto: reaproveitado só se o mesmo pedido for reenviado. */
  const pedidoConcessao = useRef<{ id: string; chave: string } | null>(null);

  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
    return true;
  }, []);

  const carregar = useCallback(
    async (doEfeito = false): Promise<boolean> => {
      const aplicar = () => definirCarregando(true);
      if (doEfeito) aplicar();
      else flushSync(aplicar);
      try {
        const recebidos = await servicoAtual.current.listar(pacienteId);
        flushSync(() => {
          definirItens(recebidos);
          definirStatus(
            recebidos.length === 0 ? 'Nenhuma conta da família acompanha este caso ainda.' : '',
          );
          definirCarregando(false);
        });
        return true;
      } catch (erro) {
        if (descartarAcesso(erro)) return false;
        flushSync(() => {
          definirCarregando(false);
          definirStatus(
            codigo(erro) === 'falha_conexao'
              ? AVISO_SEM_CONEXAO
              : codigo(erro) === 'sem_permissao'
                ? 'Só a Administradora e o case manager responsável veem os acessos da família deste caso.'
                : 'Não foi possível carregar os acessos da família agora. Tente de novo.',
          );
        });
        return false;
      }
    },
    [pacienteId, descartarAcesso],
  );

  useEffect(() => {
    void carregar(true);
  }, [carregar]);

  const conceder = useCallback((formulario: HTMLFormElement) => {
    if (trava.current) return;
    const email = valorDe(formulario, 'email').trim().toLowerCase();
    const motivo = valorDe(formulario, 'motivo').trim();
    const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!emailValido || !motivo) {
      flushSync(() => {
        definirErroConcessao(emailValido ? '' : 'Informe um e-mail válido.');
        definirErroMotivo(motivo ? '' : 'Informe por que a pessoa precisa de acesso.');
      });
      formulario
        .querySelector<HTMLInputElement>(emailValido ? '[name="motivo"]' : '[name="email"]')
        ?.focus();
      return;
    }
    formularioVinculo.current = formulario;
    definirRevisao({ email, motivo });
  }, []);

  function confirmarVinculo() {
    if (!revisao || trava.current) return;
    const { email, motivo } = revisao;
    definirRevisao(null);
    const chave = `${email}\n${motivo}`;
    if (pedidoConcessao.current?.chave !== chave)
      pedidoConcessao.current = { id: crypto.randomUUID(), chave };
    const acessoId = pedidoConcessao.current.id;
    trava.current = 'concessao';
    flushSync(() => {
      definirOcupado('concessao');
      definirErroConcessao('');
      definirErroMotivo('');
      definirStatus('Dando acesso ao caso…');
    });
    servicoAtual.current
      .vincular({ paciente_id: pacienteId, acesso_id: acessoId, email, motivo })
      .then(
        () => 'Acesso dado. A família já vê o caso ao entrar.',
        (erro: unknown) => {
          if (familiaJaTinhaAcesso(erro)) return 'Esta conta já tinha acesso ao caso.';
          throw erro;
        },
      )
      .then(async (mensagem) => {
        pedidoConcessao.current = null;
        formularioVinculo.current?.reset();
        if (await carregar()) definirStatus(mensagem);
      })
      .catch((erro: unknown) => {
        if (descartarAcesso(erro)) return;
        // Recusa definitiva: o próximo envio é outro pedido.
        if (codigo(erro) !== 'resultado_incerto' && codigo(erro) !== 'falha_conexao')
          pedidoConcessao.current = null;
        definirStatus('');
        definirErroConcessao(mensagemConcessao(erro));
      })
      .finally(() => {
        trava.current = null;
        definirOcupado(null);
      });
  }

  const encerrar = useCallback(
    (formulario: HTMLFormElement, item: VinculoFamilia) => {
      if (trava.current) return;
      const motivo = valorDe(formulario, 'motivo').trim();
      if (motivo.length === 0) {
        definirStatus('Informe o motivo para encerrar o acesso.');
        formulario.querySelector('input')?.focus();
        return;
      }
      trava.current = item.acesso_id;
      flushSync(() => {
        definirOcupado(item.acesso_id);
        definirStatus('Encerrando o acesso…');
      });
      servicoAtual.current
        .revogar({ paciente_id: pacienteId, acesso_id: item.acesso_id, motivo })
        .then(async () => {
          const atualizada = await carregar();
          if (!atualizada) return;
          definirStatus('Acesso encerrado. A família deixou de ver o caso.');
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) tituloLista.current?.focus();
          });
        })
        .catch(async (erro: unknown) => {
          if (descartarAcesso(erro)) return;
          if (codigo(erro) === 'nao_encontrado') await carregar();
          definirStatus(mensagemEncerramento(erro));
        })
        .finally(() => {
          trava.current = null;
          definirOcupado(null);
        });
    },
    [pacienteId, carregar, descartarAcesso],
  );

  function fecharCadastro() {
    if (enviando.current) return;
    definirContas(null);
    void carregar();
  }

  if (descartada) return null;
  const ativos = itens.filter((item) => item.revogada_em === null).length;

  return (
    <section className="acesso-familia-caso grid min-w-0 gap-sistema-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-sistema-2">
        <h2 ref={tituloLista} tabIndex={-1} className="m-0 font-sans text-secao">
          Acesso da família
        </h2>
        <Botao peso="secundario" aoAtivar={() => lista.current?.focus()}>
          Revisar acessos{!carregando && itens.length > 0 ? ` (${ativos} em vigor)` : ''}
        </Botao>
      </div>
      <p className="m-0 max-w-texto text-controle text-sistema-texto-secundario">
        A <a href={hashFicha(pacienteId, 'rede')}>rede de cuidado</a> registra o contato. Só uma
        conta vinculada dá acesso ao caso.
      </p>
      {contas && api && (
        <Dialogo aberto titulo="Conta da família" medida="conteudo" aoFechar={fecharCadastro}>
          <Suspense fallback={<EsperaComForma forma="linhas" rotulo="Abrindo o cadastro…" />}>
            <AssistenteDarAcesso
              modo="administracao"
              acessos={contas}
              api={api}
              familiaDoCaso={{ id: pacienteId, nome: rotuloExibicao(nomeCaso ?? 'Caso atual') }}
              vinculoFamilia={servico}
              acessoPerdido={descartarAcesso}
              aoMudarOcupacao={(valor) => {
                enviando.current = valor;
              }}
              aoFechar={fecharCadastro}
            />
          </Suspense>
        </Dialogo>
      )}
      <Formulario
        aoEnviar={conceder}
        noValidate
        aria-labelledby="acesso-familia-conceder-titulo"
        className="acesso-familia-vincular m-0 grid min-w-0 max-w-none gap-sistema-3"
      >
        <h3 id="acesso-familia-conceder-titulo" className="m-0 font-sans text-corpo font-semibold">
          Vincular uma conta existente
        </h3>
        <fieldset
          disabled={ocupado !== null}
          className="campos-vinculo-familia m-0 grid min-w-0 gap-sistema-3 border-0 p-0"
        >
          <Campo
            id="acesso-familia-email"
            name="email"
            tipo="email"
            rotulo="E-mail da conta da família"
            placeholder="helena@exemplo.test"
            dicaContextual="emailFamilia"
            dica="Use o e-mail confirmado da família, mesmo que ela tenha entrado por convite."
            autoComplete="off"
            inputMode="email"
            required
            maxLength={254}
            erro={erroConcessao}
            onChange={() => definirErroConcessao('')}
            classeEnvelope="mb-0 max-w-formulario"
          />
          <Campo
            id="acesso-familia-motivo"
            name="motivo"
            rotulo="Motivo"
            dicaContextual="motivoAcesso"
            erro={erroMotivo}
            onChange={() => definirErroMotivo('')}
            placeholder="ex.: Vai acompanhar os avisos da equipe"
            required
            maxLength={500}
            classeEnvelope="mb-0 max-w-formulario"
          />
          <div>
            <Botao className="m-0" tipo="submit">
              Dar acesso ao caso
            </Botao>
          </div>
        </fieldset>
        {modo === 'case_manager' && (
          <p className="acesso-familia-nova m-0 text-meta text-sistema-texto-secundario">
            <strong>Conta nova?</strong> Peça o cadastro à administradora. Vincule o e-mail aqui
            depois que a pessoa confirmar o código de entrada.
          </p>
        )}
      </Formulario>
      {modo === 'administracao' && acessos && api && (
        <div className="acesso-familia-cadastro grid min-w-0 justify-items-start gap-sistema-2">
          <h3 className="m-0 font-sans text-corpo font-semibold">Nova conta com senha inicial</h3>
          <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
            Vincule a conta aqui após a pessoa confirmar o código de entrada.
          </p>
          <Botao
            peso="secundario"
            disabled={carregando || ocupado !== null}
            aoAtivar={() => definirContas(acessos())}
          >
            Criar conta da família
          </Botao>
        </div>
      )}
      {modo === 'administracao' && convites}
      <Dialogo
        aberto={revisao !== null}
        aoFechar={() => definirRevisao(null)}
        titulo="Confirmar acesso da família"
        descricao="Ao confirmar, esta conta poderá acompanhar o caso imediatamente."
        medida="decisao"
        acoes={[
          { rotulo: 'Voltar e corrigir', focoInicial: true },
          {
            rotulo: 'Confirmar acesso',
            peso: 'principal',
            aoAtivar: () => {
              confirmarVinculo();
              return true;
            },
          },
        ]}
      >
        <dl className="m-0 grid min-w-0 gap-sistema-2 break-words">
          <div>
            <dt>Conta da família</dt>
            <dd className="m-0 font-semibold">{revisao?.email}</dd>
          </div>
          <div>
            <dt>Caso</dt>
            <dd className="m-0 font-semibold">{rotuloExibicao(nomeCaso ?? 'Caso atual')}</dd>
          </div>
          <div>
            <dt>Motivo</dt>
            <dd className="m-0">{revisao?.motivo}</dd>
          </div>
        </dl>
      </Dialogo>
      <h3
        ref={lista}
        tabIndex={-1}
        className="m-0 mt-sistema-1 flex flex-wrap items-baseline gap-x-sistema-2 gap-y-sistema-1 font-sans text-corpo font-semibold"
      >
        Quem tem acesso e histórico
        {itens.length > 0 && !carregando && (
          <span className="text-meta font-normal text-sistema-texto-secundario">
            {ativos} em vigor · {itens.length - ativos}{' '}
            {itens.length - ativos === 1 ? 'encerrado' : 'encerrados'}
          </span>
        )}
      </h3>
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as telas e as provas já usam. */}
      <p
        role="status"
        aria-live="polite"
        className={status ? 'm-0 max-w-texto text-controle text-sistema-texto' : 'sr-only'}
      >
        {status}
      </p>
      {carregando && !itens.length ? (
        <EsperaComForma forma="lista" rotulo="Carregando os acessos da família…" quantidade={2} />
      ) : (
        <Esqueleto ocupado={carregando}>
          <ul className="lista-acessos-familia m-0 grid min-w-0 list-none gap-sistema-3 p-0">
            {itens.map((item) => (
              <ItemAcessoFamilia
                key={item.acesso_id}
                referencia={referenciaDoVinculo(item, itens)}
                item={item}
                desabilitado={ocupado !== null}
                aoEncerrar={encerrar}
              />
            ))}
          </ul>
        </Esqueleto>
      )}
    </section>
  );
}
