import { criarRotaContextoCuidado } from './_shared/rota-documento-paciente.ts';

export const config = { path: ['/api/pacientes/:paciente_id/contexto-cuidado'] };

export default criarRotaContextoCuidado(process.env);
