import { criarRotaVinculosProfissionais } from './_shared/rota-vinculos-profissionais.ts';

export const config = { path: '/api/pacientes/:paciente_id/vinculos-profissionais' };

export default criarRotaVinculosProfissionais(process.env);
