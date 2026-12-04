import { criarRotaEdicaoPaciente } from './_shared/rota-edicao-paciente.ts';

// A rota por ID saiu da Netlify junto com `resumo` e `casos` (passo 1 da agregadora `api`, E11):
// o rewrite com `force` vence `config.path`, e os três vão juntos para não haver captura.
export default criarRotaEdicaoPaciente(process.env);
