import { ArrowRight, CalendarDays, MessageSquareText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AcompanhamentoFamilia } from '../packages/contracts/src/portal-familia.js';
import { FalhaApi } from './api.js';
import { Botao } from './componentes/ui/botao.js';
import { Esqueleto } from './componentes/ui/esqueleto.js';
import { hashFicha } from './ficha-paciente.js';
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

export function CompromissosFamilia({
  itens,
  resumo = false,
}: {
  itens: AcompanhamentoFamilia['compromissos'];
  resumo?: boolean;
}) {
  if (!itens.length) return <p>Nenhum compromisso futuro compartilhado.</p>;
  return (
    <ul className="portal-familia-lista portal-familia-eventos portal-familia-compromissos">
      {itens.map(({ id, titulo, inicio, fim, profissional }) => (
        <li key={id}>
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
  if (!mensagens.length) return <p>Nenhuma mensagem compartilhada por enquanto.</p>;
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

export function FotoPublicada({ base64 }: { base64: string }) {
  const [origem, definirOrigem] = useState<string>();
  const [falhou, definirFalhou] = useState(false);
  useEffect(() => {
    const bytes = Uint8Array.from(atob(base64), (letra) => letra.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }));
    definirOrigem(url);
    return () => URL.revokeObjectURL(url);
  }, [base64]);
  return origem && !falhou ? (
    <img
      className="portal-familia-foto"
      width="56"
      height="56"
      src={origem}
      alt=""
      onError={() => definirFalhou(true)}
    />
  ) : null;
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
}: {
  tipo: 'agenda-familiar' | 'mensagens-familia';
  pacienteId: string;
  consultar: (sinal: AbortSignal) => Promise<AcompanhamentoFamilia>;
  diarioLiberado: boolean;
  aoPerderAcesso: (erro: unknown) => void;
}) {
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
            <CompromissosFamilia itens={dados.compromissos} />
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
            <p role="alert">Não foi possível consultar esta seção.</p>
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
        {estado === 'indisponivel' ? <p>Seção indisponível para este acesso.</p> : null}
      </Esqueleto>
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
