import { ArrowRight, CalendarDays, MessageSquareText } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  type CompromissoFamilia,
  type PedirRemarcacao,
  rotuloModalidadeCompromisso,
} from '../packages/contracts/src/compromisso-caso.js';
import { AreaTexto } from './componentes/ui/area-texto.js';
import { Campo } from './componentes/ui/campo.js';
import { Dialogo } from './componentes/ui/dialogo.js';
import { FotoPublicada } from './foto-publicada.tsx';
export { FotoPublicada };
import type { AcompanhamentoFamilia } from '../packages/contracts/src/portal-familia.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { hashFicha, lerRotaFicha, tomarDestaqueAgendaFamilia } from './ficha-paciente.js';
import './estilos/portal-familia.css';

const dataHora = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const hora = new Intl.DateTimeFormat('pt-BR', {
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const diaDoCompromisso = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'America/Sao_Paulo',
});

const anoDoCompromisso = new Intl.DateTimeFormat('pt-BR', {
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
});

export function compararInstantes(a: string, b: string): number {
  const diferencaMs = Date.parse(a) - Date.parse(b);
  if (diferencaMs !== 0) return diferencaMs;
  // A projeção pode vir com microssegundos e offsets distintos.
  const fracao = (valor: string) => valor.match(/\.(\d+)/)?.[1]?.replace(/0+$/, '') ?? '';
  const primeira = fracao(a);
  const segunda = fracao(b);
  return primeira === segunda ? 0 : primeira < segunda ? -1 : 1;
}

export function Instante({ valor }: { valor: string }) {
  return <time dateTime={valor}>{dataHora.format(new Date(valor))}</time>;
}

const estadoPedido: Record<NonNullable<CompromissoFamilia['pedido']>['estado'], string> = {
  aberto: 'Pedido de remarcação enviado. A equipe vai responder por aqui.',
  aceito: 'Remarcação aceita. O horário acima já é o novo.',
  recusado: 'A equipe não conseguiu remarcar.',
  expirado: 'A equipe mudou este compromisso depois do seu pedido. Confira o horário.',
  sem_resposta: 'Seu pedido de remarcação expirou sem resposta da equipe.',
};

function DetalheCompromissoCaso({
  caso,
  aoPedir,
}: {
  caso: CompromissoFamilia;
  aoPedir?: (caso: CompromissoFamilia) => void;
}) {
  return (
    <div className="portal-familia-compromisso-caso">
      <span className="portal-familia-meta">
        {caso.situacao === 'cancelado' ? 'Cancelado · ' : ''}
        {rotuloModalidadeCompromisso[caso.modalidade]}
        {caso.local ? ` · ${caso.local}` : ''}
      </span>
      {caso.pedido ? (
        <p className="portal-familia-pedido" data-estado={caso.pedido.estado}>
          {estadoPedido[caso.pedido.estado]}
          {caso.pedido.estado === 'recusado' && caso.pedido.motivo_decisao
            ? ` Motivo: ${caso.pedido.motivo_decisao}`
            : ''}
        </p>
      ) : null}
      {aoPedir &&
      !caso.pode_pedir &&
      caso.pedido?.estado !== 'aberto' &&
      caso.situacao === 'previsto' &&
      Date.parse(caso.inicio) - Date.now() < 24 * 3_600_000 ? (
        <p className="portal-familia-meta">
          Faltam menos de 24 horas. Para mudar este horário, fale com a equipe pelo Diário.
        </p>
      ) : null}
      {aoPedir && caso.pode_pedir ? (
        <button type="button" className="portal-familia-link" onClick={() => aoPedir(caso)}>
          Pedir remarcação
        </button>
      ) : null}
    </div>
  );
}

function PedidoRemarcacao({
  caso,
  aoFechar,
  pedir,
  aoPedido,
}: {
  caso: CompromissoFamilia | undefined;
  aoFechar: () => void;
  pedir: (compromissoId: string, entrada: PedirRemarcacao) => Promise<unknown>;
  aoPedido: () => void;
}) {
  const id = useId();
  const [motivo, definirMotivo] = useState('');
  const [sugestao, definirSugestao] = useState('');
  const [erro, definirErro] = useState('');
  const [enviando, definirEnviando] = useState(false);
  const [pedidoId, definirPedidoId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (!caso) return;
    definirMotivo('');
    definirSugestao('');
    definirErro('');
    definirPedidoId(crypto.randomUUID());
  }, [caso]);
  async function enviar() {
    if (!caso || enviando) return;
    if (!motivo.trim()) {
      definirErro('Conte por que precisa remarcar.');
      return;
    }
    const sugerido = sugestao ? new Date(sugestao) : null;
    if (sugerido && (Number.isNaN(sugerido.getTime()) || sugerido.getTime() <= Date.now())) {
      definirErro('A sugestão precisa ser um horário futuro.');
      return;
    }
    definirEnviando(true);
    definirErro('');
    try {
      await pedir(caso.id, {
        pedido_id: pedidoId,
        versao: caso.versao,
        motivo: motivo.trim(),
        sugestao_inicio: sugerido ? sugerido.toISOString() : null,
      });
      aoPedido();
      aoFechar();
    } catch (falha) {
      definirErro(
        falha instanceof FalhaApi && falha.codigo === 'conflito'
          ? 'Faltam menos de 24 horas ou já existe um pedido. Para mudar agora, fale com a equipe pelo Diário.'
          : falha instanceof FalhaApi && falha.codigo === 'conflito_versao'
            ? 'Este compromisso acabou de mudar. Feche e confira o novo horário.'
            : 'Não conseguimos enviar agora. Tente de novo em instantes.',
      );
    } finally {
      definirEnviando(false);
    }
  }
  return (
    <Dialogo
      aberto={Boolean(caso)}
      aoFechar={aoFechar}
      titulo="Pedir remarcação"
      descricao={
        caso
          ? `${dataHora.format(new Date(caso.inicio))}. Pedidos são aceitos com pelo menos 24 horas de antecedência; a equipe confirma ou explica.`
          : undefined
      }
      acoes={[
        { rotulo: 'Voltar', peso: 'discreto', marca: 'voltar' },
        {
          rotulo: enviando ? 'Enviando…' : 'Enviar pedido',
          peso: 'principal',
          marca: 'enviar-remarcacao',
          desligada: enviando,
          aoAtivar: () => {
            void enviar();
            return false;
          },
        },
      ]}
    >
      <AreaTexto
        id={`${id}-motivo`}
        rotulo="Por que precisa remarcar?"
        maxLength={500}
        value={motivo}
        onChange={(e) => definirMotivo(e.target.value)}
      />
      <Campo
        id={`${id}-sugestao`}
        rotulo="Melhor dia e horário para vocês"
        marcaRotulo="opcional"
        tipo="datetime-local"
        value={sugestao}
        onChange={(e) => definirSugestao(e.target.value)}
      />
      <p role="alert" className="portal-familia-erro-pedido">
        {erro}
      </p>
    </Dialogo>
  );
}

export function CompromissosFamilia({
  itens,
  resumo = false,
  aoPedir,
  destaque,
}: {
  itens: AcompanhamentoFamilia['compromissos'];
  resumo?: boolean;
  aoPedir?: (caso: CompromissoFamilia) => void;
  /** J14: compromisso vindo da busca global, destacado e focado. */
  destaque?: string;
}) {
  const marcado = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (destaque) marcado.current?.focus();
  }, [destaque]);
  if (!itens.length) return <p>Não há compromissos marcados por enquanto.</p>;
  return (
    <ul className="portal-familia-lista portal-familia-eventos portal-familia-compromissos">
      {itens.map(({ id, titulo, inicio, fim, profissional, caso }) => (
        <li
          key={id}
          ref={id === destaque ? marcado : undefined}
          tabIndex={id === destaque ? -1 : undefined}
          data-destaque={id === destaque || undefined}
          aria-current={id === destaque ? 'true' : undefined}
          data-cancelado={caso?.situacao === 'cancelado' || undefined}
        >
          <time className="portal-familia-data-compromisso" dateTime={inicio}>
            {diaDoCompromisso.format(new Date(inicio)).replace(' de ', ' ').replace('.', '')}
            {resumo ? null : <small>{anoDoCompromisso.format(new Date(inicio))}</small>}
          </time>
          <div>
            <strong>{titulo}</strong>
            <div className="portal-familia-meta">
              <time dateTime={inicio}>{hora.format(new Date(inicio))}</time>
              {fim ? (
                <>
                  {' '}
                  até <time dateTime={fim}>{hora.format(new Date(fim))}</time>
                </>
              ) : null}
              {profissional ? <> · {profissional}</> : null}
            </div>
            {caso && !resumo ? <DetalheCompromissoCaso caso={caso} aoPedir={aoPedir} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

type Mensagem = {
  id: string;
  instante: string;
  texto: string;
  rotulo: string;
  diario?: string;
};

export function MensagensFamilia({
  dados,
  apenasUltima,
  pacienteId,
  diarioLiberado,
}: {
  dados: Pick<AcompanhamentoFamilia, 'recados' | 'retorno'>;
  apenasUltima?: boolean;
  pacienteId: string;
  diarioLiberado: boolean;
}) {
  const mensagens: Mensagem[] = dados.recados.map(({ id, instante, texto }) => ({
    id,
    instante,
    texto,
    rotulo: 'Recado da equipe',
  }));
  if (dados.retorno)
    mensagens.push({
      id: `retorno:${dados.retorno.diario_registro_id}`,
      instante: dados.retorno.instante,
      texto: dados.retorno.trecho,
      rotulo: 'Retorno da equipe ao seu relato',
      diario: dados.retorno.diario_registro_id,
    });
  mensagens.sort((a, b) => compararInstantes(b.instante, a.instante));
  if (!mensagens.length) return <p>Ainda não há mensagens da equipe.</p>;
  return (
    <ul className="portal-familia-lista portal-familia-eventos">
      {(apenasUltima ? mensagens.slice(0, 1) : mensagens).map(
        ({ id, instante, texto, rotulo, diario }) => (
          <li key={id}>
            <strong>{rotulo}</strong>
            <span className="portal-familia-meta">
              <Instante valor={instante} />
            </span>
            <p className={apenasUltima ? 'portal-familia-resumo-recado' : undefined}>{texto}</p>
            {diario && diarioLiberado ? (
              <a
                className="portal-familia-link"
                href={hashFicha(pacienteId, 'diario')}
                data-atalho-do-portal
                data-registro-diario={diario}
              >
                Ler o retorno no Diário <ArrowRight size={16} aria-hidden="true" />
              </a>
            ) : null}
          </li>
        ),
      )}
    </ul>
  );
}

export function EtiquetasFamilia({
  identidade,
}: {
  identidade: NonNullable<AcompanhamentoFamilia['identidade']>;
}) {
  const { idade, condicao, modalidade } = identidade;
  return (
    <ul className="portal-familia-etiquetas" aria-label="Dados compartilhados">
      {idade === null ? null : (
        <li>
          {idade} {idade === 1 ? 'ano' : 'anos'}
        </li>
      )}
      {condicao ? <li>{condicao}</li> : null}
      {modalidade ? <li>{modalidade}</li> : null}
    </ul>
  );
}

export function SecaoAcompanhamentoFamilia({
  tipo,
  pacienteId,
  consultar,
  diarioLiberado,
  aoPerderAcesso,
  pedirRemarcacao,
}: {
  tipo: 'agenda-familiar' | 'mensagens-familia';
  pacienteId: string;
  consultar: (sinal: AbortSignal) => Promise<AcompanhamentoFamilia>;
  diarioLiberado: boolean;
  aoPerderAcesso: (erro: unknown) => void;
  /** J6: ausente, a Agenda da família só lê. */
  pedirRemarcacao?: (compromissoId: string, entrada: PedirRemarcacao) => Promise<unknown>;
}) {
  const [pedindo, definirPedindo] = useState<CompromissoFamilia>();
  const [destaque, definirDestaque] = useState(() => {
    lerRotaFicha(window.location.hash);
    return tomarDestaqueAgendaFamilia(pacienteId);
  });
  useEffect(() => {
    const aoMudar = () => {
      lerRotaFicha(window.location.hash);
      const novo = tomarDestaqueAgendaFamilia(pacienteId);
      if (novo) definirDestaque(novo);
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, [pacienteId]);
  const [dados, definirDados] = useState<AcompanhamentoFamilia>();
  const [estado, definirEstado] = useState<'lendo' | 'erro' | 'indisponivel' | 'pronta'>('lendo');
  const [tentativa, definirTentativa] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const tentar = useRef<HTMLButtonElement>(null);
  const agenda = tipo === 'agenda-familiar';
  const rotulo = agenda ? 'Agenda' : 'Mensagens da equipe';
  const Icone = agenda ? CalendarDays : MessageSquareText;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a tentativa é a ação explícita de reler.
  useEffect(() => {
    const controle = new AbortController();
    definirEstado('lendo');
    void consultar(controle.signal).then(
      (resultado) => {
        if (controle.signal.aborted) return;
        definirDados(resultado);
        definirEstado('pronta');
      },
      (falha: unknown) => {
        if (controle.signal.aborted) return;
        if (falha instanceof FalhaApi && (falha.status === 401 || falha.status === 403)) {
          aoPerderAcesso(falha);
          definirEstado('indisponivel');
        } else
          definirEstado(
            falha instanceof FalhaApi && falha.status === 404 ? 'indisponivel' : 'erro',
          );
      },
    );
    return () => controle.abort();
  }, [consultar, aoPerderAcesso, tentativa]);
  return (
    <section className="portal-familia-cartao" aria-labelledby="secao-acompanhamento">
      <h2 id="secao-acompanhamento" ref={titulo} tabIndex={-1}>
        <Icone size={21} aria-hidden="true" /> {rotulo}
      </h2>
      <Esqueleto ocupado={estado === 'lendo'} className="portal-familia-esqueleto">
        {estado === 'pronta' && dados ? (
          agenda ? (
            <CompromissosFamilia
              itens={dados.compromissos}
              destaque={destaque}
              aoPedir={pedirRemarcacao ? definirPedindo : undefined}
            />
          ) : (
            <MensagensFamilia
              dados={dados}
              pacienteId={pacienteId}
              diarioLiberado={diarioLiberado}
            />
          )
        ) : null}
        {estado === 'erro' ? (
          <>
            <p role="alert">Não conseguimos abrir esta parte agora. Tente de novo em instantes.</p>
            <Botao
              ref={tentar}
              peso="secundario"
              className="justify-self-start"
              aoAtivar={() => {
                // O botão sai durante a releitura. O título da região recebe o foco.
                if (document.activeElement === tentar.current)
                  titulo.current?.focus({ preventScroll: true });
                definirTentativa((valor) => valor + 1);
              }}
            >
              Tentar novamente
            </Botao>
          </>
        ) : null}
        {estado === 'indisponivel' ? (
          <p>Esta parte não está disponível para o seu acesso.</p>
        ) : null}
      </Esqueleto>
      {pedirRemarcacao ? (
        <PedidoRemarcacao
          caso={pedindo}
          aoFechar={() => definirPedindo(undefined)}
          pedir={pedirRemarcacao}
          aoPedido={() => definirTentativa((valor) => valor + 1)}
        />
      ) : null}
      {/* O Diário tem disponibilidade própria e continua acessível se esta leitura falhar. */}
      {!agenda && diarioLiberado ? (
        <a
          className="portal-familia-link"
          href={hashFicha(pacienteId, 'diario')}
          data-atalho-do-portal
        >
          Ver conversas no Diário
        </a>
      ) : null}
    </section>
  );
}
