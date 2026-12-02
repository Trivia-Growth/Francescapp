import { type Caso, sessao } from './tipos.ts';

/** Identificadores e montagem de casos comuns ao lote 3 (plano e coordenação). Fixture única
 * em `plano.sql`; um arquivo de casos por função, porque a pilha serve uma função por vez. */

/** Pacientes fictícios em dois casos distintos. */
export const paciente = '40000000-0000-4000-8000-000000000031';
export const outroPaciente = '40000000-0000-4000-8000-000000000032';
/** UUID válido que não existe no banco (5.2: identificador inexistente). */
export const inexistente = '40000000-0000-4000-8000-0000000000ff';
/** Segmento que não é UUID (5.2: identificador malformado). */
export const malformado = 'nao-e-uuid';

/** Caso autenticado: cookie do Auth da pessoa `n` e `x-sessao` da própria sessão. */
export function de(
  n: number,
  nome: string,
  caminho: string,
  esperado: number,
  extra: Partial<Caso> = {},
): Caso {
  return {
    nome,
    caminho,
    pessoa: n,
    ...(n === 6 || n === 7 ? { metodoAuth: 'password' as const } : {}),
    esperado,
    ...extra,
    cabecalhos: { 'x-sessao': sessao(n), ...extra.cabecalhos },
  };
}

/** Negativos de identidade que toda rota autenticada do lote precisa recusar igual nos dois
 * lados: sem credencial, sessão de outra pessoa, sem concessão, sessão encerrada, inativo,
 * JWT forjado e JWT expirado. */
export function negativosDeIdentidade(
  caminho: string,
  pedido: Pick<Caso, 'metodo' | 'corpo' | 'cabecalhos'> = {},
): Caso[] {
  const metodo = pedido.metodo ?? 'GET';
  return [
    { nome: `${metodo} sem cookie nem x-sessao`, caminho, ...pedido, esperado: 401 },
    de(1, `${metodo} sem x-sessao`, caminho, 401, {
      ...pedido,
      cabecalhos: { ...pedido.cabecalhos, 'x-sessao': '' },
    }),
    de(1, `${metodo} x-sessao de outra pessoa`, caminho, 401, {
      ...pedido,
      cabecalhos: { ...pedido.cabecalhos, 'x-sessao': sessao(2) },
    }),
    de(3, `${metodo} sem concessão`, caminho, 401, pedido),
    de(4, `${metodo} sessão encerrada no banco`, caminho, 401, pedido),
    de(5, `${metodo} usuário inativo`, caminho, 401, pedido),
    {
      nome: `${metodo} JWT de outro emissor`,
      caminho,
      ...pedido,
      pessoa: 'jwt_forjado',
      cabecalhos: { ...pedido.cabecalhos, 'x-sessao': sessao(1) },
      esperado: 401,
    },
    {
      nome: `${metodo} JWT expirado`,
      caminho,
      ...pedido,
      pessoa: 'jwt_expirado',
      cabecalhos: { ...pedido.cabecalhos, 'x-sessao': sessao(1) },
      esperado: 401,
    },
  ];
}
