import { comando, id, valor } from './lote4-comum.ts';
import { type Lote, pessoa, sessao } from './tipos.ts';

/** Lote 4 — `pacientes` (carteira, cadastro e barreira de cadastro). Fixture: `sessao.sql` +
 * `lote4.sql`. Pessoa 1 administrador, 2 profissional, 3 sem concessão, 4 sessão encerrada,
 * 5 inativa. Fases em ordem: desligada → negativos → cadastro → conferencia. */

const epoca = Number(
  (await valor(
    'select coalesce((select epoca from operacao.barreira_cadastro where ator_usuario_id = $1), 1)',
    [pessoa(1)],
  )) ?? 1,
);
const entrada = {
  nome: 'Paciente fictício lote quatro',
  nome_preferencia: 'Fictício',
  data_nascimento: '2000-01-01',
  contatos: [{ tipo: 'email', valor: 'paciente.lote4@example.test' }],
  situacao: 'entrada',
  responsavel_id: pessoa(1),
};
const cadastro = { entrada, reserva_id: id(1), geracao_reserva: epoca };
const carteira = (n: number) => ({
  caminho: '/api/pacientes',
  pessoa: n,
  cabecalhos: { 'x-sessao': sessao(n) },
});

export const lote: Lote = {
  funcao: 'pacientes',
  modulo: 'netlify/functions/pacientes.ts',
  casos: {
    // Interruptores de ambiente desligados nos dois lados.
    desligada: [
      { nome: 'carteira desligada', caminho: '/api/pacientes', pessoa: 1, esperado: 503 },
      {
        nome: 'carteira familiar desligada',
        caminho: '/api/familiar/pacientes',
        pessoa: 1,
        esperado: 503,
      },
      {
        nome: 'barreira desligada',
        caminho: '/api/cadastro/barreira',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 503,
      },
    ],
    negativos: [
      {
        nome: 'sem cookie',
        caminho: '/api/pacientes',
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 401,
      },
      {
        nome: 'JWT de outro emissor',
        caminho: '/api/pacientes',
        pessoa: 'jwt_forjado',
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 401,
      },
      {
        nome: 'sem concessão',
        caminho: '/api/pacientes',
        pessoa: 3,
        cabecalhos: { 'x-sessao': sessao(3) },
        esperado: 401,
      },
      {
        nome: 'sessão encerrada no banco',
        caminho: '/api/pacientes',
        pessoa: 4,
        cabecalhos: { 'x-sessao': sessao(4) },
        esperado: 401,
      },
      {
        nome: 'usuário inativo',
        caminho: '/api/pacientes',
        pessoa: 5,
        cabecalhos: { 'x-sessao': sessao(5) },
        esperado: 401,
      },
      {
        nome: 'método não previsto',
        caminho: '/api/pacientes',
        metodo: 'DELETE',
        pessoa: 1,
        esperado: 404,
      },
      {
        nome: 'familiar desligada por ambiente',
        caminho: '/api/familiar/pacientes',
        pessoa: 1,
        esperado: 503,
      },
      {
        nome: 'reservar sem origem',
        caminho: '/api/cadastro/barreira/reservar',
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(1), 'content-type': 'application/json' },
        corpo: JSON.stringify({ epoca, reserva_id: id(9) }),
        esperado: 422,
      },
      {
        nome: 'profissional não reserva cadastro',
        caminho: '/api/cadastro/barreira/reservar',
        metodo: 'POST',
        pessoa: 2,
        cabecalhos: comando(2),
        corpo: JSON.stringify({ epoca, reserva_id: id(9) }),
        esperado: 403,
      },
      {
        nome: 'x-sessao de outra pessoa',
        caminho: '/api/cadastro/barreira',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(2) },
        esperado: 401,
      },
    ],
    // Cada comando vai à Netlify e, idêntico, à Edge: a segunda é a repetição após resposta
    // perdida. Paridade de corpo (com `request_id` normalizado) prova que a Edge devolve o
    // resultado gravado — mesmo `paciente_id` — e `conferencia` prova que não duplicou.
    cadastro: [
      {
        nome: 'consultar barreira',
        caminho: '/api/cadastro/barreira',
        pessoa: 1,
        cabecalhos: { 'x-sessao': sessao(1) },
        esperado: 200,
      },
      {
        nome: 'reservar (repetido na Edge)',
        caminho: '/api/cadastro/barreira/reservar',
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1),
        corpo: JSON.stringify({ epoca, reserva_id: id(1) }),
        esperado: 200,
      },
      {
        nome: 'cadastrar (repetido na Edge com a mesma chave)',
        caminho: '/api/pacientes',
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'cadastro'),
        corpo: JSON.stringify(cadastro),
        esperado: 200,
      },
      {
        nome: 'mesma chave, corpo diferente',
        caminho: '/api/pacientes',
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1, 'cadastro'),
        corpo: JSON.stringify({
          ...cadastro,
          entrada: { ...entrada, nome: 'Outro nome fictício' },
        }),
        esperado: 409,
      },
    ],
    // A carteira do administrador inclui pacientes de fixtures de outros lotes, gravados com cifra
    // fictícia: falha fechada nos dois lados. A prova positiva de leitura é a da pessoa 9.
    conferencia: [
      { nome: 'carteira do administrador falha fechada', ...carteira(1), esperado: 503 },
      { nome: 'carteira da pessoa 9 antes da concessão', ...carteira(9), esperado: 200 },
    ],
    concedido: [{ nome: 'carteira da pessoa 9 com o acesso', ...carteira(9), esperado: 200 }],
    revogado: [
      { nome: 'carteira da pessoa 9 logo após a revogação', ...carteira(9), esperado: 200 },
    ],
  },
};
