import { comando, id, pacienteDaExecucao, valor } from './lote4-comum.ts';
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
// Paciente criado na fase `cadastro`; antes dela, um id que não existe.
const paciente = (await pacienteDaExecucao()) ?? id(99);
const leitura = (
  nome: string,
  caminho: string,
  n: number | 'jwt_forjado' | undefined,
  esperado: number,
  outra?: number,
) => ({
  nome,
  caminho,
  ...(n === undefined ? {} : { pessoa: n }),
  cabecalhos: { 'x-sessao': sessao(outra ?? (typeof n === 'number' ? n : 1)) },
  esperado,
});
const casos = (nome: string, n: number | undefined, esperado: number) => ({
  nome,
  caminho: '/api/pacientes/casos',
  metodo: 'POST',
  ...(n === undefined ? {} : { pessoa: n }),
  cabecalhos: comando(n ?? 1),
  corpo: JSON.stringify({ limite: 20 }),
  esperado,
});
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
    // Pilha subida com a fixture do lote: a carteira do administrador lista e decifra.
    conferencia: [
      { nome: 'carteira do administrador', ...carteira(1), esperado: 200 },
      { nome: 'carteira da pessoa 9 antes da concessão', ...carteira(9), esperado: 200 },
    ],
    // Leituras da Visão e de Seu dia que entram no passo 1 da agregadora (E11) e não tinham
    // prova Node×Edge (#193). `ffcm.etapas_caso.ativo` desligado, como em produção.
    leituras: [
      leitura('resumo do administrador', '/api/pacientes/resumo', 1, 200),
      leitura('resumo do profissional', '/api/pacientes/resumo', 2, 200),
      leitura('resumo sem cookie', '/api/pacientes/resumo', undefined, 401),
      leitura('resumo sem concessão', '/api/pacientes/resumo', 3, 401),
      leitura('resumo com x-sessao de outra pessoa', '/api/pacientes/resumo', 1, 401, 2),
      // A lista rica é POST (leitura com filtros no corpo), com `FFCM_LISTA_CASOS_RICA` ligado.
      casos('casos do administrador', 1, 200),
      casos('casos do profissional', 2, 200),
      casos('casos sem cookie', undefined, 401),
      casos('casos de sessão encerrada', 4, 401),
      leitura('casos por GET não existe', '/api/pacientes/casos', 1, 404),
      leitura('etapa com o serviço desligado', `/api/casos/${paciente}/etapa`, 1, 404),
      leitura('andamento com o serviço desligado', `/api/casos/${paciente}/andamento`, 1, 404),
    ],
    // O mesmo com `ffcm.etapas_caso.ativo` ligado no banco.
    etapas: [
      leitura('etapa do administrador', `/api/casos/${paciente}/etapa`, 1, 200),
      leitura('andamento do administrador', `/api/casos/${paciente}/andamento`, 1, 200),
      leitura('histórico do administrador', `/api/casos/${paciente}/etapa/historico`, 1, 200),
      leitura('histórico de caso sem vínculo', `/api/casos/${paciente}/etapa/historico`, 2, 403),
      leitura('distribuição do administrador', '/api/carteira/distribuicao-etapas', 1, 200),
      leitura('distribuição negada ao profissional', '/api/carteira/distribuicao-etapas', 2, 403),
      {
        nome: 'etapas em lote para administrador',
        caminho: '/api/carteira/etapas',
        metodo: 'POST',
        pessoa: 1,
        cabecalhos: comando(1),
        corpo: JSON.stringify({ paciente_ids: [paciente] }),
        esperado: 200,
      },
      {
        nome: 'etapas em lote sem cookie',
        caminho: '/api/carteira/etapas',
        metodo: 'POST',
        cabecalhos: comando(1),
        corpo: JSON.stringify({ paciente_ids: [paciente] }),
        esperado: 401,
      },
      leitura('vínculo do administrador', `/api/pacientes/${paciente}/vinculo`, 1, 200),
      leitura('vínculo ausente do profissional', `/api/pacientes/${paciente}/vinculo`, 2, 403),
      leitura('etapa sem acesso ao caso', `/api/casos/${paciente}/etapa`, 2, 403),
      leitura('andamento sem acesso ao caso', `/api/casos/${paciente}/andamento`, 2, 403),
      leitura('etapa de caso inexistente', `/api/casos/${id(98)}/etapa`, 1, 403),
      leitura('etapa sem cookie', `/api/casos/${paciente}/etapa`, undefined, 401),
      leitura(
        'andamento com JWT de outro emissor',
        `/api/casos/${paciente}/andamento`,
        'jwt_forjado',
        401,
      ),
    ],
    concedido: [
      { nome: 'carteira da pessoa 9 com o acesso', ...carteira(9), esperado: 200 },
      leitura('vínculo concedido ao profissional', `/api/pacientes/${paciente}/vinculo`, 9, 200),
    ],
    revogado: [
      { nome: 'carteira da pessoa 9 logo após a revogação', ...carteira(9), esperado: 200 },
      leitura('vínculo revogado do profissional', `/api/pacientes/${paciente}/vinculo`, 9, 403),
    ],
  },
};
