import { useCallback } from 'react';
import type { PacienteLista } from '../packages/contracts/src/cadastro.js';
import { HojeProfissional, type PropsHojeProfissional } from './hoje-profissional.js';
import { RegistroRapido } from './registro-rapido.js';
import { criarServicoDiarioHttp } from './servico-diario-http.js';
import { criarServicoTranscricaoHttp } from './servico-transcricao-http.js';
import type { PaginaCarteira } from './home-profissional.js';

type Pessoa = Pick<PacienteLista, 'id' | 'nome' | 'nome_preferencia'>;

export type PropsHoje = Pick<
  PropsHojeProfissional,
  'usuarioId' | 'nome' | 'lerAgenda' | 'acessoPerdido' | 'compromissos'
> & {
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
  ...props
}: PropsHoje) {
  const consultarPassagem = useCallback<PropsHojeProfissional['consultarPassagem']>(
    async (item, sinal) => {
      const { criarServicoTurnoHttp } = await import('./servico-turno-http.js');
      sinal.throwIfAborted();
      const passagem = await criarServicoTurnoHttp(identidadeAtual).consultarPassagem(
        item.paciente_id,
        item.id,
        sinal,
      );
      return Boolean(passagem.anterior && !passagem.anterior.ciencia);
    },
    [identidadeAtual],
  );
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
      consultarPassagem={consultarPassagem}
      registro={
        <RegistroRapido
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
      }
    />
  );
}
