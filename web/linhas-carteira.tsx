import { ChevronRight } from 'lucide-react';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import { type ResponsavelOpcao, rotulosSituacao } from './acompanhamento-caso.js';
import { BarreiraDaLinha, mensagemFalhaLinha } from './componentes/ui/barreira-da-linha.js';
import { MarcaEstado } from './componentes/ui/marca-estado.js';
import { ListaRotulada } from './componentes/ui/tabela.js';
import { hashFicha, iniciais } from './ficha-paciente.js';
import { SinalCarteira } from './filtros-carteira.js';

function LinhaCaso({
  paciente,
  aoAbrir,
  administrador,
  nomesResponsaveis,
  aoAbrirPendencias,
  acaoPessoa = 'Abrir ficha de',
}: {
  paciente: PacienteLista;
  aoAbrir: (paciente: PacienteLista) => void;
  administrador: boolean;
  nomesResponsaveis: ReadonlyMap<string, string>;
  aoAbrirPendencias?: (paciente: PacienteLista) => void;
  acaoPessoa?: string;
}) {
  const nome = paciente.nome_preferencia || paciente.nome;
  const { sinal, situacao, responsavel_usuario_id: responsavel } = paciente;
  return (
    <>
      <td>
        <button
          type="button"
          className="francescato-caso-pessoa"
          data-paciente-id={paciente.id}
          onClick={() => aoAbrir(paciente)}
        >
          <span className="francescato-avatar" aria-hidden="true">
            {iniciais(nome)}
          </span>
          <span>
            <span className="sr-only">{acaoPessoa} </span>
            <strong>{nome}</strong>
            {nome !== paciente.nome ? <small>{paciente.nome}</small> : null}
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </td>
      <td className="francescato-caso-motivo">
        {sinal?.estado === 'atencao_operacional' && aoAbrirPendencias ? (
          <a
            className="francescato-caso-pendencias"
            href={hashFicha(paciente.id, 'pendencias')}
            data-pendencias-paciente-id={paciente.id}
            onClick={(evento) => {
              if (
                evento.button !== 0 ||
                evento.ctrlKey ||
                evento.metaKey ||
                evento.shiftKey ||
                evento.altKey
              )
                return;
              evento.preventDefault();
              aoAbrirPendencias(paciente);
            }}
          >
            <span className="sr-only">Abrir pendências de {nome}. </span>
            <SinalCarteira sinal={sinal} />
            <ChevronRight size={18} aria-hidden="true" />
          </a>
        ) : sinal ? (
          <SinalCarteira sinal={sinal} />
        ) : (
          'Motivo indisponível'
        )}
      </td>
      {administrador ? (
        <>
          <td className="francescato-caso-dado">
            <span className="francescato-coluna-movel" aria-hidden="true">
              Responsável
            </span>
            <span>
              {responsavel === null
                ? 'Sem responsável indicado'
                : ((responsavel && nomesResponsaveis.get(responsavel)) ?? 'Nome indisponível')}
            </span>
          </td>
          <td className="francescato-caso-dado">
            <span className="francescato-coluna-movel" aria-hidden="true">
              Situação
            </span>
            <MarcaEstado
              className="francescato-caso-situacao"
              tom={situacao === 'ativo' ? 'padrao' : 'suave'}
            >
              {situacao === null
                ? 'A completar'
                : situacao === undefined
                  ? 'Situação indisponível'
                  : rotulosSituacao[situacao]}
            </MarcaEstado>
          </td>
        </>
      ) : null}
    </>
  );
}

export function TabelaCasos({
  pacientes,
  carregando,
  aoAbrir,
  aoFalharLinha,
  administrador,
  responsaveis,
  aoAbrirPendencias,
  acaoPessoa,
}: {
  pacientes: readonly PacienteLista[];
  carregando: boolean;
  administrador: boolean;
  aoAbrir: (paciente: PacienteLista) => void;
  aoFalharLinha?: (erro: unknown) => void;
  responsaveis?: readonly ResponsavelOpcao[];
  aoAbrirPendencias?: (paciente: PacienteLista) => void;
  acaoPessoa?: string;
}) {
  const nomesResponsaveis = new Map(
    responsaveis?.map(({ usuario_id, rotulo }) => [usuario_id, rotulo]),
  );
  return (
    // biome-ignore format: mantém a supressão no atributo de papel.
    // biome-ignore lint/a11y/noRedundantRoles: mantém a semântica quando o CSS empilha as células.
    // biome-ignore lint/a11y/useSemanticElements: mantém a semântica quando o CSS empilha as células.
    <table role="table" aria-label="Pessoas em acompanhamento" aria-busy={carregando || undefined} className="francescato-casos-tabela" data-projecao-administrativa={administrador || undefined}>
      <thead>
        <tr>
          <th scope="col">Pessoa acompanhada</th>
          <th scope="col">Motivo de atenção</th>
          {administrador ? <th scope="col">Responsável</th> : null}
          {administrador ? <th scope="col">Situação</th> : null}
        </tr>
      </thead>
      <tbody>
        {pacientes.map((paciente) => (
          <tr key={paciente.id}>
            <BarreiraDaLinha
              aoFalhar={aoFalharLinha}
              fallback={<td colSpan={administrador ? 4 : 2}>{mensagemFalhaLinha}</td>}
            >
              <LinhaCaso
                paciente={paciente}
                administrador={administrador}
                nomesResponsaveis={nomesResponsaveis}
                aoAbrir={aoAbrir}
                {...(acaoPessoa ? { acaoPessoa } : {})}
                {...(aoAbrirPendencias ? { aoAbrirPendencias } : {})}
              />
            </BarreiraDaLinha>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LinhasCarteira({
  pacientes,
  aoAbrir,
}: {
  pacientes: readonly PacienteLista[];
  aoAbrir: (paciente: PacienteLista) => void;
}) {
  return (
    <ListaRotulada
      itens={pacientes}
      chave={(paciente) => paciente.id}
      rotulo="Pacientes retornados pelo serviço para seu acesso atual"
      colunas={[
        {
          titulo: 'Pessoa',
          celula: (paciente) => (
            <button
              type="button"
              className="flex w-full min-w-0 min-h-14 cursor-pointer items-start gap-sistema-3 rounded-sistema-controle border-0 bg-transparent px-sistema-2 py-sistema-1 text-left text-sistema-texto hover:bg-sistema-hoje"
              data-paciente-id={paciente.id}
              onClick={() => aoAbrir(paciente)}
            >
              <span
                className="inline-grid size-10 shrink-0 place-items-center rounded-full bg-sistema-hoje text-meta font-semibold text-sistema-acao"
                aria-hidden="true"
              >
                {iniciais(paciente.nome)}
              </span>
              <span className="grid min-w-0 flex-1 justify-items-start gap-sistema-1 wrap-anywhere">
                <span className="text-lg leading-6 font-semibold">{paciente.nome}</span>
                <span className="text-meta font-normal text-sistema-texto-secundario">
                  {paciente.nome_preferencia
                    ? `Preferência: ${paciente.nome_preferencia}`
                    : 'Preferência não informada'}
                </span>
                {paciente.situacao === undefined ? null : (
                  <MarcaEstado
                    tom={paciente.situacao === null ? 'contorno' : 'padrao'}
                    className="text-meta font-semibold"
                    data-situacao={paciente.situacao ?? 'completar'}
                  >
                    {paciente.situacao === null
                      ? 'Situação a completar'
                      : `Situação: ${rotulosSituacao[paciente.situacao]}`}
                  </MarcaEstado>
                )}
                {paciente.sinal ? <SinalCarteira sinal={paciente.sinal} /> : null}
                <span className="sr-only">Abrir ficha</span>
              </span>
              <ChevronRight
                aria-hidden="true"
                size={16}
                className="mt-sistema-1 shrink-0 text-sistema-acao"
              />
            </button>
          ),
        },
      ]}
    />
  );
}
