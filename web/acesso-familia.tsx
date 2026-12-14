/* Acesso da família na Ficha (Orca 27, FR-037, decisão D3).
 *
 * A Administradora, ou o CM responsável pelo caso, dá a uma conta Família já criada em
 * Acessos (e confirmada pelo código) acesso a este caso, pelo e-mail dessa conta, e encerra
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
 * O convite por e-mail continua desligado: esta seção não envia nada à família. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { VinculoFamilia } from '../packages/contracts/src/vinculo-familia.ts';
import { exigeNovoAcesso, FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import './estilos/tema.css';
import type { ServicoVinculoFamilia } from './servico-vinculo-familia-http.js';
import { Formulario, valorDe } from './telas/formulario.js';

const AVISO_SEM_CONEXAO =
  'Não foi possível falar com o servidor. Confira a conexão e tente de novo.';

function codigo(erro: unknown): string | null {
  return erro instanceof FalhaApi ? erro.codigo : null;
}

function mensagemConcessao(erro: unknown): string {
  switch (codigo(erro)) {
    case 'nao_encontrado':
      return 'Não encontramos uma conta da família ativa com este e-mail. Confira o e-mail e se a conta já foi criada em Acessos e confirmada pelo código.';
    case 'conflito':
      return 'Esta conta já acompanha o caso.';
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

function ItemAcessoFamilia({
  item,
  desabilitado,
  aoEncerrar,
}: {
  item: VinculoFamilia;
  desabilitado: boolean;
  aoEncerrar: (formulario: HTMLFormElement, item: VinculoFamilia) => void;
}) {
  const [confirmando, definirConfirmando] = useState(false);
  const [erroMotivo, definirErroMotivo] = useState('');
  const [valorMotivo, definirValorMotivo] = useState('');
  const motivo = useRef<HTMLInputElement>(null);
  const identificacao = item.nome ?? item.email ?? 'Conta da família sem identificação';
  const cancelar = () => {
    definirConfirmando(false);
    definirErroMotivo('');
    definirValorMotivo('');
  };
  const encerrado = item.revogada_em !== null;
  const desde = formatarData(item.concedido_em);
  const descricao = encerrado
    ? `Acesso dado em ${desde}; encerrado em ${formatarData(item.revogada_em)}.`
    : `Acompanha o caso desde ${desde}.`;
  return (
    <li className="grid min-w-0 gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5">
      <div className="grid min-w-0 justify-items-start gap-sistema-2">
        <MarcaEstado tom={encerrado ? 'suave' : 'padrao'}>
          {encerrado ? 'Acesso encerrado' : 'Acompanha o caso'}
        </MarcaEstado>
        <p className="m-0 min-w-0 max-w-texto break-words text-corpo text-sistema-texto">
          {identificacao}
          {item.nome && item.email ? (
            <span className="block text-meta text-sistema-texto-secundario">{item.email}</span>
          ) : null}
        </p>
        <p className="m-0 max-w-texto text-meta text-sistema-texto-secundario">{descricao}</p>
      </div>
      {encerrado ? null : (
        <div>
          <Botao
            peso="discreto"
            disabled={desabilitado}
            aria-label={`Encerrar acesso de ${identificacao}`}
            aoAtivar={() => definirConfirmando(true)}
          >
            Encerrar…
          </Botao>
        </div>
      )}
      <Dialogo
        aberto={!encerrado && confirmando}
        aoFechar={cancelar}
        titulo={`Encerrar o acesso de ${identificacao}?`}
        descricao="Esta conta deixará de ver o caso ao entrar."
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

export function TelaAcessoFamilia({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: ServicoVinculoFamilia;
  acessoPerdido: (erro: unknown) => void;
}) {
  const [descartada, definirDescartada] = useState(false);
  const [status, definirStatus] = useState('Carregando os acessos da família…');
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

  const conceder = useCallback(
    (formulario: HTMLFormElement) => {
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
        .then(async () => {
          pedidoConcessao.current = null;
          formulario.reset();
          if (await carregar()) definirStatus('Acesso dado. A família já vê o caso ao entrar.');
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
    },
    [pacienteId, carregar, descartarAcesso],
  );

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

  if (descartada) return null;

  return (
    <section className="grid min-w-0 gap-sistema-4">
      <h2 ref={tituloLista} tabIndex={-1} className="m-0 font-sans text-secao">
        Acesso da família
      </h2>
      <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
        Quem da família acompanha este caso pelo aplicativo. Dar ou encerrar um acesso tem efeito
        imediato.
      </p>
      <Formulario
        aoEnviar={conceder}
        noValidate
        aria-labelledby="acesso-familia-conceder-titulo"
        className="m-0 grid min-w-0 max-w-none gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5"
      >
        <h3 id="acesso-familia-conceder-titulo" className="m-0 font-sans text-corpo font-semibold">
          Dar acesso a uma conta da família
        </h3>
        <fieldset
          disabled={ocupado !== null}
          className="m-0 grid min-w-0 gap-sistema-3 border-0 p-0"
        >
          <Campo
            id="acesso-familia-email"
            name="email"
            tipo="email"
            rotulo="E-mail da conta da família"
            placeholder="helena@exemplo.test"
            dicaContextual="emailFamilia"
            dica="A conta da família é criada em Dar acesso a alguém (Administração ou Meus casos)."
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
      </Formulario>
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as telas e as provas já usam. */}
      <p
        role="status"
        aria-live="polite"
        className={status ? 'm-0 max-w-texto text-controle text-sistema-texto' : 'sr-only'}
      >
        {status}
      </p>
      <Esqueleto ocupado={carregando}>
        <ul className="m-0 grid min-w-0 list-none gap-sistema-4 p-0">
          {itens.map((item) => (
            <ItemAcessoFamilia
              key={item.acesso_id}
              item={item}
              desabilitado={ocupado !== null}
              aoEncerrar={encerrar}
            />
          ))}
        </ul>
      </Esqueleto>
    </section>
  );
}
