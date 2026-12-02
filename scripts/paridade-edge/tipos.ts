import type { CodigoErro } from '../../packages/contracts/src/erros.ts';

/** Tipos e identificadores fictícios compartilhados pelos lotes de paridade. */

export type Caso = Readonly<{
  nome: string;
  caminho: string;
  metodo?: string;
  pessoa?: number | 'jwt_forjado' | 'jwt_expirado' | 'cookie_torto';
  metodoAuth?: 'oauth' | 'password';
  cabecalhos?: Readonly<Record<string, string>>;
  /** Corpo enviado ao Edge e, por padrão, à Netlify. */
  corpo?: string;
  /** Comando equivalente, com chave própria, para a sequência Netlify. Quando usado na
   * fase, o runner executa todos os casos no Edge antes de executar na Netlify. */
  corpoNetlify?: string;
  /** Status que os dois lados precisam devolver. Paridade sem expectativa esconderia dois
   * lados errados do mesmo jeito. */
  esperado: number;
  /** Exige exatamente o envelope público deste erro, sem dados da operação. */
  erroEsperado?: CodigoErro;
  /** Estado retornado dentro de `dados`, para que um conflito com HTTP 200 falhe. */
  estadoEsperado?: string;
}>;

export type Plataforma = 'edge' | 'node';
export type ChamarCaso = (caso: Caso, plataforma: Plataforma) => Promise<Response>;

export type Lote = Readonly<{
  funcao: string;
  modulo: string;
  casos: Readonly<Record<string, readonly Caso[]>>;
  provas?: Readonly<Record<string, (chamar: ChamarCaso) => Promise<number>>>;
}>;

export const pessoa = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;
export const sessao = (n: number) => `20000000-0000-4000-8000-00000000000${n}`;
