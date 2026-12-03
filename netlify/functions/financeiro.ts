import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaFinanceiro } from './_shared/rota-financeiro.ts';

export const config = {
  path: [
    '/api/financeiro/disponibilidade',
    '/api/financeiro/audiencia',
    '/api/financeiro/concessoes',
    '/api/financeiro/valores-acordados',
    '/api/financeiro/profissionais/:profissional_usuario_id/valores-acordados',
    '/api/financeiro/despesas',
    '/api/financeiro/despesas/:despesa_id/retificacoes',
    '/api/financeiro/casos/:paciente_id/despesas',
    '/api/financeiro/casos/:paciente_id/despesas/:despesa_id/comprovante',
    '/api/financeiro/apuracoes',
  ],
};

export default criarRotaFinanceiro(process.env, configurarDependenciasNativas);
