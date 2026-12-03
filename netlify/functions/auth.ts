import { criarRotaAuth } from './_shared/rota-auth.ts';

// Netlify Functions v2: rotas explícitas, sem expor módulos experimentais.
export const config = {
  path: [
    '/api/auth/google',
    '/api/auth/tecnica',
    '/api/auth/interno',
    '/api/auth/interno/confirmacao/solicitar',
    '/api/auth/interno/confirmacao/verificar',
    '/api/auth/familiar',
    '/api/auth/familiar/ativar',
    '/api/auth/callback',
    '/api/sessao/sair',
    '/api/familiar/sessao',
    '/api/familiar/sessao/sair',
  ],
};

export default criarRotaAuth(process.env);
