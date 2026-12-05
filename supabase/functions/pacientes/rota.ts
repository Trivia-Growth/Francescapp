import { criarRotaPacientes } from '../../../netlify/functions/_shared/rota-pacientes.ts';
import {
  caminhoRegistroTurno,
  caminhoUltimoTurnoCompartilhado,
} from '../../../packages/contracts/src/registro-turno.ts';
import type { FonteDeConfiguracao } from '../_shared/configuracao.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import type { ContextoDeAtendimentoEdge } from '../_shared/edge/funcao-edge.ts';
import { criarRotaRegistroTurno } from '../_shared/registro-turno-edge.ts';

/** Mesmo despacho depois da validação de assinatura na função de domínio e na agregadora. */
export function criarRotaPacientesEdge(fonte: FonteDeConfiguracao) {
  const pacientes = criarRotaPacientes(fonte, configurarDependenciasEdge);
  const registroTurno = criarRotaRegistroTurno(fonte);

  return (request: Request, { padrao, parametros }: ContextoDeAtendimentoEdge) =>
    padrao === caminhoRegistroTurno || padrao === caminhoUltimoTurnoCompartilhado
      ? registroTurno(request, parametros)
      : pacientes(request);
}
