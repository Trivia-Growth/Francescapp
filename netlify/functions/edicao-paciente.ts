import { criarRotaEdicaoPaciente } from './_shared/rota-edicao-paciente.ts';

// A rota por ID fica na Netlify enquanto `resumo` e `casos` estiverem aqui: o rewrite com
// `force` vence `config.path` e capturaria os dois (medido no corte do lote 4, 03/12/2026).
export const config = {
  excludedPath: ['/api/pacientes/resumo', '/api/pacientes/casos'],
  path: ['/api/pacientes/:paciente_id'],
};

export default criarRotaEdicaoPaciente(process.env);
