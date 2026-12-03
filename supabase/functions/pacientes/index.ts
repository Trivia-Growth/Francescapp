import { criarRotaRegistroTurno } from '../_shared/registro-turno-edge.ts';
import { criarRotaPacientes } from '../../../netlify/functions/_shared/rota-pacientes.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';

/** Edge Function de domínio (D7), lote 4. A rota é a mesma que a função Netlify monta, com a
 * fotografia do isolate no lugar de `process.env` e a conexão por operação ao Supavisor (D8) no lugar do pool: composição importada, não copiada (D3). */

export const nome = 'pacientes';
export const caminhos = [
  '/api/pacientes/:paciente_id/turnos/:turno_id/registro',
  '/api/pacientes/:paciente_id/ultimo-turno-compartilhado',
  '/api/pacientes',
  '/api/pacientes/resumo',
  '/api/casos/:paciente_id/etapa',
  '/api/casos/:paciente_id/etapa/historico',
  '/api/casos/:paciente_id/andamento',
  '/api/carteira/etapas',
  '/api/carteira/distribuicao-etapas',
  '/api/pacientes/:paciente_id/vinculo',
  '/api/familiar/pacientes',
  '/api/familiar/pacientes/:paciente_id/portal',
  '/api/familiar/pacientes/:paciente_id/acompanhamento',
  '/api/pacientes/:paciente_id/publicacoes-familia',
  '/api/cadastro/barreira',
  '/api/cadastro/barreira/reservar',
  '/api/cadastro/barreira/encerrar',
  '/api/cadastro/barreira/reconhecer',
  '/api/pacientes/casos',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaPacientes(fonte, configurarDependenciasEdge);
const registroTurno = criarRotaRegistroTurno(fonte);

export const atender = criarFuncaoEdge(
  {
    nome,
    caminhos,
    atender: (request, { caminho, parametros }) =>
      caminho.endsWith('/registro') || caminho.endsWith('/ultimo-turno-compartilhado')
        ? registroTurno(request, parametros)
        : rota(request),
  },
  fonte,
);

// A pilha de paridade pode usar uma porta própria no loopback (`pilha-edge-local.sh servir`).
const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
