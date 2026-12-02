import { type Lote, sessao } from './tipos.ts';

/** Reutiliza as pessoas fictícias de sessao.sql. */
export const lote: Lote = {
  funcao: 'regras-atendimento',
  modulo: 'netlify/functions/regras-atendimento.ts',
  casos: {
    vigente: [
      {
        nome: 'administrador vigente',
        caminho: '/api/regras-atendimento',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 200,
      },
      {
        nome: 'profissional vigente',
        caminho: '/api/regras-atendimento',
        pessoa: 2,
        cabecalhos: { 'x-sessao': sessao(2) },
        esperado: 200,
      },
      { nome: 'sem sessão', caminho: '/api/regras-atendimento', esperado: 401 },
      {
        nome: 'sessão encerrada',
        caminho: '/api/regras-atendimento',
        pessoa: 4,
        cabecalhos: { 'x-sessao': sessao(4) },
        esperado: 401,
      },
      {
        nome: 'sem concessão',
        caminho: '/api/regras-atendimento',
        pessoa: 3,
        cabecalhos: { 'x-sessao': sessao(3) },
        esperado: 401,
      },
    ],
    sem_papel: [
      {
        nome: 'sessão válida sem papel Vault',
        caminho: '/api/regras-atendimento',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 503,
      },
    ],
  },
};
