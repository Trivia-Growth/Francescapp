/* Acesso da família (concessão de acesso a dado clínico), reconstruído em React sobre a
 * ilha (`web/ponte/ilha.ts`).
 *
 * O contrato exportado não muda: `montarPreautorizacoesFamiliares(raiz, pacienteId,
 * servico, acessoPerdido) => desmontar`, e `Preautorizacao`/`ServicoPreautorizacoes`
 * continuam os mesmos tipos exportados.
 *
 * VIS-012: os `if (!ativa) return` da versão imperativa desapareceram — `ilha()` desmonta
 * a raiz React e os efeitos são cancelados por construção.
 *
 * O que NÃO mudou, de propósito (VIS-018), porque esta tela concede acesso a dado clínico:
 *
 * - `exigeNovoAcesso` continua retirando a seção inteira (`descartada`) ANTES de avisar
 *   `acessoPerdido`: o fluxo de nova entrada nunca encontra o painel de concessões atrás
 *   dele.
 * - A trava de concorrência é ÚNICA para todos os encerramentos da lista: clicar em
 *   "Encerrar acesso" enquanto outro encerramento está em voo não faz nada — só o item em
 *   voo tem o próprio formulário desabilitado, exatamente como na versão imperativa.
 * - O encerramento exige motivo preenchido antes de chamar `servico.cancelar`.
 * - Item já encerrado nunca volta a oferecer o formulário de encerramento.
 * - A mensagem de "acesso da família não liberado" (decisão de produto) continua distinta
 *   da mensagem de falha passageira — nenhuma incentiva repetir algo que não vai funcionar.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { z } from 'zod';
import type {
  cancelarPreautorizacaoFamiliarSchema,
  preautorizacaoFamiliarSchema,
} from '../packages/contracts/src/identidade.ts';
import { exigeNovoAcesso, FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Campo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import './estilos/tema.css';
import { Formulario, valorDe } from './telas/formulario.js';

export type Preautorizacao = z.infer<typeof preautorizacaoFamiliarSchema>;
export type ServicoPreautorizacoes = {
  listar(pacienteId: string): Promise<Preautorizacao[]>;
  cancelar(entrada: z.infer<typeof cancelarPreautorizacaoFamiliarSchema>): Promise<void>;
};

const rotulosEstado: Record<Preautorizacao['estado'], string> = {
  pendente: 'Convite a enviar',
  enviado: 'Convite enviado',
  falha: 'Envio falhou',
  ativado: 'E-mail confirmado',
};

/** O convite familiar está desligado por decisão de produto, não por falha passageira:
 * `netlify/functions/preautorizacoes-familiares.ts` recusa com `servico_indisponivel`
 * antes de qualquer dependência. Dizer "tente de novo" nesse caso manda a pessoa repetir
 * algo que nunca vai funcionar. */
function acessoFamiliarNaoLiberado(erro: unknown): boolean {
  return erro instanceof FalhaApi && erro.codigo === 'servico_indisponivel';
}

/** A4: a falha local tem código próprio e mensagem própria. */
function falhaDeConexao(erro: unknown): boolean {
  return erro instanceof FalhaApi && erro.codigo === 'falha_conexao';
}

const AVISO_SEM_CONEXAO =
  'Não foi possível falar com o servidor. Confira a conexão e tente de novo.';

const AVISO_NAO_LIBERADO =
  'O acesso da família ainda não foi liberado. Ninguém da família entra no aplicativo por ' +
  'enquanto, e não há acessos a mostrar aqui. Combine com a família pelo canal que o ' +
  'acompanhamento já usa.';

function formatarData(valor: string | null): string {
  if (!valor) return '';
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? '' : data.toLocaleDateString('pt-BR');
}

function ItemAcessoFamilia({
  item,
  desabilitado,
  aoCancelar,
}: {
  item: Preautorizacao;
  desabilitado: boolean;
  aoCancelar: (formulario: HTMLFormElement, item: Preautorizacao) => void;
}) {
  const [confirmando, definirConfirmando] = useState(false);
  const [motivo, definirMotivo] = useState('');
  const [erroMotivo, definirErroMotivo] = useState('');
  const campoMotivo = useRef<HTMLInputElement>(null);
  const desistir = () => {
    definirConfirmando(false);
    definirMotivo('');
    definirErroMotivo('');
  };
  const encerrado = item.acesso_revogado_em !== null;
  const podeEncerrar = !encerrado && Boolean(item.acesso_preautorizado_id);
  const quando = formatarData(item.acesso_autorizado_em ?? item.criado_em);
  /* A marca mostra o estado final do acesso. O estado do convite é outro campo: no
     acesso encerrado ele vai para o texto, como na versão anterior. */
  const marca = encerrado ? 'Acesso encerrado' : rotulosEstado[item.estado];
  const autorizado = quando ? ` · autorizado em ${quando}` : '';
  const descricao = encerrado
    ? `${rotulosEstado[item.estado]}${autorizado}; acesso encerrado em ${formatarData(item.acesso_revogado_em)}.`
    : quando
      ? `Autorizado em ${quando}.`
      : '';
  const tom = encerrado ? 'suave' : item.estado === 'ativado' ? 'padrao' : 'contorno';

  return (
    <li className="grid min-w-0 gap-sistema-3 rounded-superficie bg-sistema-superficie p-sistema-4 shadow-cartao lateral:p-sistema-5">
      <div className="grid min-w-0 justify-items-start gap-sistema-2">
        <MarcaEstado tom={tom}>{marca}</MarcaEstado>
        {descricao ? (
          <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">{descricao}</p>
        ) : null}
      </div>
      {podeEncerrar ? (
        <Botao
          peso="discreto"
          className="m-0 justify-self-start"
          disabled={desabilitado}
          aoAtivar={() => definirConfirmando(true)}
        >
          Encerrar acesso…
        </Botao>
      ) : null}
      <Dialogo
        aberto={podeEncerrar && confirmando}
        aoFechar={desistir}
        titulo="Encerrar o acesso da família?"
        descricao="Esta autorização deixará de dar acesso ao caso."
        medida="decisao"
      >
        <Formulario
          aoEnviar={(formulario) => {
            if (!valorDe(formulario, `motivo-${item.convite_id}`).trim()) {
              definirErroMotivo('Informe o motivo para encerrar o acesso.');
              campoMotivo.current?.focus();
              return;
            }
            aoCancelar(formulario, item);
            definirConfirmando(false);
          }}
          noValidate
          className="m-0 grid min-w-0 max-w-none gap-sistema-3 rounded-none border-0 bg-transparent p-0"
        >
          <fieldset disabled={desabilitado} className="m-0 grid min-w-0 gap-sistema-3 border-0 p-0">
            <Campo
              id={`preautorizacoes-motivo-${item.convite_id}`}
              name={`motivo-${item.convite_id}`}
              rotulo="Motivo"
              ref={campoMotivo}
              value={motivo}
              erro={erroMotivo}
              onChange={(evento) => {
                definirMotivo(evento.currentTarget.value);
                definirErroMotivo('');
              }}
              placeholder="Por que está encerrando"
              required
              maxLength={500}
              classeEnvelope="mb-0 max-w-formulario"
            />
            <div className="flex flex-wrap justify-end gap-sistema-2">
              <Botao className="m-0" peso="discreto" aoAtivar={desistir}>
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

export function TelaPreautorizacoesFamiliares({
  pacienteId,
  servico,
  acessoPerdido,
}: {
  pacienteId: string;
  servico: ServicoPreautorizacoes;
  acessoPerdido: (erro: unknown) => void;
}) {
  const [descartada, definirDescartada] = useState(false);
  const [status, definirStatus] = useState('Carregando os acessos da família…');
  const [itens, definirItens] = useState<readonly Preautorizacao[]>([]);
  const [carregandoLista, definirCarregandoLista] = useState(true);
  const [idEmCurso, definirIdEmCurso] = useState<string | null>(null);

  const servicoAtual = useRef(servico);
  servicoAtual.current = servico;
  const avisarPerda = useRef(acessoPerdido);
  avisarPerda.current = acessoPerdido;
  const tituloLista = useRef<HTMLHeadingElement>(null);
  const idEmCursoRef = useRef<string | null>(null);

  /** Revalidação de acesso: a seção inteira é retirada ANTES de avisar. */
  const descartarAcesso = useCallback((erro: unknown): boolean => {
    if (!exigeNovoAcesso(erro)) return false;
    flushSync(() => definirDescartada(true));
    avisarPerda.current(erro);
    return true;
  }, []);

  const carregar = useCallback(
    async (doEfeito = false): Promise<void> => {
      const aplicar = () => {
        definirStatus('Carregando os acessos da família…');
        definirCarregandoLista(true);
      };
      // Do efeito, o React aplica o lote logo depois dele, e `flushSync` só avisaria.
      if (doEfeito) aplicar();
      else flushSync(aplicar);
      try {
        const recebidos = (await servicoAtual.current.listar(pacienteId)).filter(
          (item) => item.paciente_id === pacienteId,
        );
        flushSync(() => {
          definirItens(recebidos);
          definirStatus(
            recebidos.length === 0 ? 'Nenhum familiar autorizado neste caso ainda.' : '',
          );
          definirCarregandoLista(false);
        });
      } catch (erro) {
        if (descartarAcesso(erro)) return;
        flushSync(() => {
          definirCarregandoLista(false);
          definirStatus(
            acessoFamiliarNaoLiberado(erro)
              ? AVISO_NAO_LIBERADO
              : falhaDeConexao(erro)
                ? AVISO_SEM_CONEXAO
                : 'Não foi possível carregar os acessos da família agora. Tente de novo.',
          );
        });
      }
    },
    [pacienteId, descartarAcesso],
  );

  useEffect(() => {
    void carregar(true);
  }, [carregar]);

  const cancelar = useCallback(
    (formulario: HTMLFormElement, item: Preautorizacao) => {
      const acessoId = item.acesso_preautorizado_id;
      if (idEmCursoRef.current || !acessoId) return;
      const texto = valorDe(formulario, `motivo-${item.convite_id}`).trim();
      if (texto.length === 0) {
        definirStatus('Informe o motivo para encerrar o acesso.');
        formulario.querySelector('input')?.focus();
        return;
      }
      idEmCursoRef.current = item.convite_id;
      flushSync(() => {
        definirIdEmCurso(item.convite_id);
        definirStatus('Encerrando o acesso…');
      });
      servicoAtual.current
        .cancelar({ convite_id: item.convite_id, acesso_id: acessoId, motivo: texto })
        .then(async () => {
          await carregar();
          definirStatus('Acesso encerrado.');
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) tituloLista.current?.focus();
          });
        })
        .catch((erro: unknown) => {
          if (descartarAcesso(erro)) return;
          definirStatus(
            acessoFamiliarNaoLiberado(erro)
              ? AVISO_NAO_LIBERADO
              : falhaDeConexao(erro)
                ? AVISO_SEM_CONEXAO
                : 'Não foi possível encerrar o acesso agora. Tente de novo.',
          );
        })
        .finally(() => {
          idEmCursoRef.current = null;
          definirIdEmCurso(null);
        });
    },
    [carregar, descartarAcesso],
  );

  if (descartada) return null;

  return (
    <section className="grid min-w-0 gap-sistema-4">
      <h2 ref={tituloLista} tabIndex={-1} className="m-0 font-sans text-secao">
        Acesso da família
      </h2>
      <p className="m-0 max-w-texto text-corpo text-sistema-texto-secundario">
        Quem a equipe autorizou a acompanhar este caso. Encerrar um acesso tem efeito imediato.
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: `role="status"` em `<p>` é o gancho que as telas e as provas já usam. */}
      <p
        role="status"
        aria-live="polite"
        className={status ? 'm-0 max-w-texto text-controle text-sistema-texto' : 'sr-only'}
      >
        {status}
      </p>
      <Esqueleto ocupado={carregandoLista}>
        <ul className="m-0 grid min-w-0 list-none gap-sistema-4 p-0">
          {itens.map((item) => (
            <ItemAcessoFamilia
              key={item.convite_id}
              item={item}
              desabilitado={idEmCurso === item.convite_id}
              aoCancelar={cancelar}
            />
          ))}
        </ul>
      </Esqueleto>
    </section>
  );
}

/**
 * Lista os acessos de familiares autorizados no caso e permite encerrar cada um.
 * Encerrar aqui fecha o acesso na hora, inclusive para quem já entrou.
 */
