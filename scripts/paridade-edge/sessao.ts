import { type Lote, sessao } from './tipos.ts';

/** Lote da sessão (tasks.md 3b): só a leitura `GET /api/sessao`. Fixture em `sessao.sql`:
 * pessoas 1 (administrador) e 2 (profissional) vigentes, 3 sem concessão, 4 com sessão
 * encerrada no banco, 5 inativa. Todas fictícias, `@example.test`. */
export const lote: Lote = {
  funcao: 'auth',
  modulo: 'netlify/functions/auth.ts',
  casos: {
    vigente: [
      { nome: 'administrador vigente', caminho: '/api/sessao', pessoa: 1, esperado: 200 },
      { nome: 'profissional vigente', caminho: '/api/sessao', pessoa: 2, esperado: 200 },
      {
        nome: 'x-sessao da própria sessão',
        caminho: '/api/sessao',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 200,
      },
      { nome: 'sem cookie', caminho: '/api/sessao', esperado: 401 },
      {
        nome: 'cookie malformado',
        caminho: '/api/sessao',
        pessoa: 'cookie_torto',
        esperado: 401,
      },
      {
        nome: 'JWT de outro emissor',
        caminho: '/api/sessao',
        pessoa: 'jwt_forjado',
        esperado: 401,
      },
      { nome: 'JWT expirado', caminho: '/api/sessao', pessoa: 'jwt_expirado', esperado: 401 },
      { nome: 'sem concessão', caminho: '/api/sessao', pessoa: 3, esperado: 401 },
      { nome: 'sessão encerrada no banco', caminho: '/api/sessao', pessoa: 4, esperado: 401 },
      { nome: 'usuário inativo', caminho: '/api/sessao', pessoa: 5, esperado: 401 },
      {
        nome: 'x-sessao de outra pessoa',
        caminho: '/api/sessao',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(2) },
        esperado: 401,
      },
      {
        nome: 'método não previsto',
        caminho: '/api/sessao',
        metodo: 'POST',
        pessoa: 1,
        esperado: 422,
      },
      { nome: 'consulta na URL', caminho: '/api/sessao?x=1', pessoa: 1, esperado: 422 },
    ],
    // Depois de revogar no Auth a sessão da pessoa 2 (efeito imediato, sem esperar o JWT expirar).
    revogada: [
      { nome: 'sessão revogada no Auth', caminho: '/api/sessao', pessoa: 2, esperado: 401 },
      { nome: 'outra pessoa segue vigente', caminho: '/api/sessao', pessoa: 1, esperado: 200 },
    ],
    // Com FFCM_AUTH_ATIVADO desligado nos dois lados.
    desligada: [
      { nome: 'interruptor desligado', caminho: '/api/sessao', pessoa: 1, esperado: 503 },
    ],
  },
};
