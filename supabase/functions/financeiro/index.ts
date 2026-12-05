import { criarRotaFinanceiro } from '../../../netlify/functions/_shared/rota-financeiro.ts';
import { lerAmbienteDoIsolate } from '../_shared/edge/ambiente-isolate.ts';
import { configurarDependenciasEdge } from '../_shared/edge/dependencias-edge.ts';
import { criarFuncaoEdge } from '../_shared/edge/funcao-edge.ts';

export const nome = 'financeiro';
export const caminhos = [
  '/api/financeiro/disponibilidade',
  '/api/financeiro/audiencia',
  '/api/financeiro/concessoes',
  '/api/financeiro/concessoes/:concessao_id/conversao',
  '/api/financeiro/catalogo',
  '/api/financeiro/valores-acordados',
  '/api/financeiro/profissionais/:profissional_usuario_id/valores-acordados',
  '/api/financeiro/despesas',
  '/api/financeiro/despesas/:despesa_id/retificacoes',
  '/api/financeiro/casos/:paciente_id/despesas',
  '/api/financeiro/casos/:paciente_id/despesas/:despesa_id/comprovante',
  '/api/financeiro/apuracoes',
  '/api/financeiro/casos/:paciente_id/receita',
  '/api/financeiro/casos/:paciente_id/avulsos-sugeridos',
  '/api/financeiro/extrato',
  '/api/financeiro/contratos',
  '/api/financeiro/contratos/:contrato_id/retificacoes',
  '/api/financeiro/cobrancas',
  '/api/financeiro/cobrancas/:cobranca_id/retificacoes',
  '/api/financeiro/recebimentos',
  '/api/financeiro/recebimentos/:recebimento_id/retificacoes',
] as const;

const fonte = lerAmbienteDoIsolate();
const rota = criarRotaFinanceiro(fonte, configurarDependenciasEdge);

export const atender = criarFuncaoEdge({ nome, caminhos, atender: rota }, fonte);

const portaLocal = Deno.args[0] === '--porta-local' ? Deno.args[1] : undefined;
if (portaLocal === undefined) Deno.serve(atender);
else Deno.serve({ hostname: '127.0.0.1', port: Number(portaLocal) }, atender);
