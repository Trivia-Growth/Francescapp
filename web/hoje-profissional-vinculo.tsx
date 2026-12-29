import { useEffect, useState } from 'react';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import {
  type CompromissosCaso,
  type FiltrosCompromissosCaso,
  rotuloTipoCompromisso,
} from '../packages/contracts/src/compromisso-caso.js';
import {
  HojeProfissional,
  type EncerrarTurnoDoHoje,
  type PropsHojeProfissional,
} from './hoje-profissional.js';
import { type AbrirContatoRapido, RegistroRapido } from './registro-rapido.js';
import { criarServicoDiarioHttp } from './servico-diario-http.js';
import { criarServicoTranscricaoHttp } from './servico-transcricao-http.js';
import type { PaginaCarteira } from './home-profissional.js';

type Pessoa = Pick<PacienteLista, 'id' | 'nome' | 'nome_preferencia'>;

export type PropsHoje = Pick<
  PropsHojeProfissional,
  | 'usuarioId'
  | 'nome'
  | 'lerAgenda'
  | 'acessoPerdido'
  | 'compromissos'
  | 'meusCasos'
  | 'minhasTarefas'
  | 'lembretesDeRevisao'
> & {
  abrirContato?: AbrirContatoRapido;
  identidadeAtual(): { usuario_id: string; session_id: string } | null;
  listarCasos(cursor: string | undefined, sinal: AbortSignal): Promise<PaginaCarteira>;
  lerCasoDoTurno(id: string, sinal: AbortSignal): Promise<Pessoa | undefined>;
  aoAbrir(
    pessoa: Pessoa,
    destino: 'meu-turno' | 'registrar-evolucao' | EncerrarTurnoDoHoje,
    confirmar?: boolean,
  ): Promise<void>;
  aoRegistrar(pacienteId: string): void;
  /** J5: compromissos do caso; interruptor desligado ou falha deixam o Hoje só com turnos. */
  lerCompromissos?(filtros: FiltrosCompromissosCaso, sinal: AbortSignal): Promise<CompromissosCaso>;
};

const diaCivil = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' });

function useCompromissosDaSemana(ler: PropsHoje['lerCompromissos']) {
  const [itens, definirItens] = useState<PropsHojeProfissional['compromissos']>();
  useEffect(() => {
    if (!ler) return;
    const controle = new AbortController();
    const agora = new Date();
    const hoje = diaCivil.format(agora);
    const fim = new Date(`${hoje}T00:00:00-03:00`);
    fim.setUTCDate(fim.getUTCDate() + 7);
    void ler({ inicio: agora.toISOString(), fim: fim.toISOString() }, controle.signal).then(
      (dados) => {
        if (controle.signal.aborted) return;
        definirItens(
          dados.itens
            .filter((item) => item.situacao === 'previsto')
            .map(({ id, tipo, inicio }) => ({ id, tipo: rotuloTipoCompromisso[tipo], inicio })),
        );
      },
      () => undefined,
    );
    return () => controle.abort();
  }, [ler]);
  return itens;
}

export function TelaHoje({
  identidadeAtual,
  listarCasos,
  lerCasoDoTurno,
  aoAbrir,
  aoRegistrar,
  abrirContato,
  lerCompromissos,
  ...props
}: PropsHoje) {
  const compromissos = useCompromissosDaSemana(lerCompromissos);
  return (
    <HojeProfissional
      key={props.usuarioId}
      {...props}
      compromissos={props.compromissos ?? compromissos}
      aoTurno={(item, acao) =>
        aoAbrir(
          { id: item.paciente_id, nome: item.paciente_nome, nome_preferencia: null },
          acao === 'encerrar' ? { turnoParaEncerrar: item.id } : 'meu-turno',
          item.tipo === 'previsto',
        )
      }
      registro={(controle) => (
        <RegistroRapido
          {...controle}
          {...(abrirContato ? { abrirContato } : {})}
          listarCasos={listarCasos}
          lerCasoDoTurno={lerCasoDoTurno}
          acessoPerdido={props.acessoPerdido}
          aoCompleto={(pessoa) => aoAbrir(pessoa, 'registrar-evolucao')}
          criarTranscricao={() => criarServicoTranscricaoHttp(identidadeAtual, 25_000)}
          gravar={async (pacienteId, entrada, chave) => {
            const registro = await criarServicoDiarioHttp(identidadeAtual).salvar(
              pacienteId,
              entrada,
              chave,
            );
            if (identidadeAtual()) aoRegistrar(pacienteId);
            return registro;
          }}
        />
      )}
    />
  );
}
