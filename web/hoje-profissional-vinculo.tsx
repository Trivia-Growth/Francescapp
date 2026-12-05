import type { PortasContato } from './contato-coordenacao.js';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import { HojeProfissional, type PropsHojeProfissional } from './hoje-profissional.js';
import { RegistroRapido } from './registro-rapido.js';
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
  | 'lembretesDeRevisao'
> & {
  contato?: PortasContato;
  identidadeAtual(): { usuario_id: string; session_id: string } | null;
  listarCasos(cursor: string | undefined, sinal: AbortSignal): Promise<PaginaCarteira>;
  aoAbrir(
    pessoa: Pessoa,
    destino: 'meu-turno' | 'registrar-evolucao',
    confirmar?: boolean,
  ): Promise<void>;
  aoRegistrar(pacienteId: string): void;
};

export function TelaHoje({
  identidadeAtual,
  listarCasos,
  aoAbrir,
  aoRegistrar,
  contato,
  ...props
}: PropsHoje) {
  return (
    <HojeProfissional
      {...props}
      aoTurno={(item) =>
        aoAbrir(
          { id: item.paciente_id, nome: item.paciente_nome, nome_preferencia: null },
          'meu-turno',
          item.tipo === 'previsto',
        )
      }
      registro={(aoRecusarCaso) => (
        <RegistroRapido
          {...(contato ? { contato } : {})}
          aoRecusarCaso={aoRecusarCaso}
          listarCasos={listarCasos}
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
