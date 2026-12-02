import { comando } from './lote4-comum.ts';
import { type Lote, sessao } from './tipos.ts';

/** Lote 4 — `concessoes-equipe` (listagem administrativa da equipe e criação de concessão).
 * A criação depende da barreira de equipe (lote 2) e da cifra de e-mail; aqui ficam os gates,
 * a listagem e as negativas, que não dependem de concessão válida previamente cifrada. */

const caminho = '/api/admin/concessoes-equipe';
const ler = (n: number) => ({ caminho, pessoa: n, cabecalhos: { 'x-sessao': sessao(n) } });

export const lote: Lote = {
  funcao: 'concessoes-equipe',
  modulo: 'netlify/functions/concessoes-equipe.ts',
  casos: {
    desligada: [{ nome: 'listagem desligada', ...ler(1), esperado: 503 }],
    vigente: [
      // A fixture comum grava e-mails de concessão com cifra fictícia (`ciphertext: "fixture"`):
      // a listagem não decifra e falha fechada nos dois lados. Prova a falha fechada, não a lista.
      { nome: 'administrador: lista falha fechada sem decifrar', ...ler(1), esperado: 503 },
      { nome: 'profissional não lista', ...ler(2), esperado: 403 },
      { nome: 'sessão encerrada', ...ler(4), esperado: 401 },
      { nome: 'sem cookie', caminho, esperado: 401 },
      {
        nome: 'criar sem chave de idempotência',
        caminho,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1),
        corpo: JSON.stringify({}),
        esperado: 422,
      },
      {
        nome: 'profissional não cria',
        caminho,
        metodo: 'POST',
        pessoa: 2,
        cabecalhos: comando(2, 'equipe_profissional'),
        corpo: JSON.stringify({}),
        esperado: 422,
      },
      { nome: 'método não previsto', ...ler(1), metodo: 'DELETE', esperado: 422 },
    ],
  },
};
