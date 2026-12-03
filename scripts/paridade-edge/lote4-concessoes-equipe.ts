import { chave, comando, fase, id, reservarNaBarreira } from './lote4-comum.ts';
import { type Lote, sessao } from './tipos.ts';

/** Lote 4 — `concessoes-equipe` (listagem administrativa da equipe e criação de concessão).
 * A criação reserva antes na barreira de equipe (lote 2, preparação pela Netlify) e usa a
 * idempotência cifrada de equipe (referência fictícia em `lote4.sql`). */

const caminho = '/api/admin/concessoes-equipe';
const geracao =
  fase === 'criar' ? await reservarNaBarreira('equipe', 1, { reserva_id: id(18) }) : 1;
const criar = JSON.stringify({
  entrada: {
    email: `equipe.netlify.${chave('x').slice(6, 14)}@example.test`,
    perfil: 'profissional',
    metodo: 'google_workspace',
    motivo: 'Motivo fictício da paridade de equipe',
  },
  reserva_id: id(18),
  geracao_reserva: geracao,
});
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
    // Criação positiva: Netlify primeiro, repetida idêntica na Edge (mesma chave, mesma reserva).
    criar: [
      {
        nome: 'criar concessão (repetido na Edge com a mesma chave)',
        caminho,
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'equipe'),
        corpo: criar,
        esperado: 200,
      },
    ],
  },
};
