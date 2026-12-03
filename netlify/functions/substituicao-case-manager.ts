import { configurarDependenciasNativas } from './_shared/configurar-dependencias-nativas.ts';
import { criarRotaSubstituicaoCaseManager } from './_shared/rota-substituicao-case-manager.ts';

export const config = {
  path: [
    '/api/pacientes/substituicao-case-manager/disponibilidade',
    '/api/pacientes/:paciente_id/substituicao-case-manager',
    '/api/pacientes/:paciente_id/substituicao-case-manager/encerramento',
  ],
};

export default criarRotaSubstituicaoCaseManager(process.env, configurarDependenciasNativas);
