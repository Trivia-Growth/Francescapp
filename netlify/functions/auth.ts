import { criarRotaAuth } from './_shared/rota-auth.ts';

// Netlify Functions v2: rotas explícitas, sem expor módulos experimentais.
export default criarRotaAuth(process.env);
