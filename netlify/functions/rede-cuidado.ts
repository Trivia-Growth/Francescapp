import { criarRotaRedeCuidado } from './_shared/rota-documento-paciente.ts';

export const config = { path: ['/api/pacientes/:paciente_id/rede-cuidado'] };

export default criarRotaRedeCuidado(process.env);
