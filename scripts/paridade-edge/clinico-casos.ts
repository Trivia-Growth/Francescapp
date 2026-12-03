import { type Caso, type Lote, sessao } from './tipos.ts';

/** Casos do lote 5 (conteúdo clínico, tasks.md 7.x), um arquivo por função porque a pilha serve
 * uma Edge Function por vez. Fixture em `clinico.sql`: pessoas como em `sessao.sql` (1 adm., 2
 * profissional com acesso só a P1, 3 sem concessão, 4 sessão encerrada, 5 inativo), família por
 * acesso gerenciado (6 fundamento vigente em P1, 7 revogado, 8 sem) e pacientes P1/P2 fictícios.
 *
 * Fases: `ligada` (interruptor ligado nos dois lados: leitura, identidade e entrada), `desligada`
 * (interruptor desligado nos dois lados). O status esperado é âncora: paridade sem expectativa
 * esconderia dois lados errados do mesmo jeito. */

export const paciente = (n: number) => `60000000-0000-4000-8000-00000000000${n}`;
const P1 = paciente(1);
const comSessao = (n: number) => ({ 'x-sessao': sessao(n) });

type Opcoes = Readonly<{
  funcao: string;
  /** Sufixo do recurso por paciente, ex. `saude`, `anamnese/historico`. */
  recursos: readonly string[];
  /** Caminho de disponibilidade, se a função tiver um. */
  disponibilidade?: string;
  /** Status da leitura autorizada (200 quando a rota lê sem corpo). */
  leitura?: number;
  /** Matriz de audiência (7.3): status da leitura para a família com fundamento vigente em P1.
   * Revogado e sem fundamento são sempre recusa. Padrão: sem trilha familiar. O profissional
   * sem vínculo com o caso (P2) é sempre recusado (`especificacoes-para-joao.md`, linha 58). */
  familia?: number;
  /** Administrador sem vínculo individual em P2. Padrão: lê, como na regra do dono. A anamnese
   * ainda exige vínculo do administrador (decisão de 17/11/2026) e informa 403. */
  administradorOutroCaso?: number;
  /** Casos próprios do domínio, por fase. */
  extras?: Readonly<Record<string, readonly Caso[]>>;
}>;

export function loteClinico(opcoes: Opcoes): Lote {
  const leitura = opcoes.leitura ?? 200;
  const ligada: Caso[] = [];
  const desligada: Caso[] = [];
  for (const recurso of opcoes.recursos) {
    const c = `/api/pacientes/${P1}/${recurso}`;
    ligada.push(
      {
        nome: `${recurso}: administrador lê`,
        caminho: c,
        pessoa: 1,
        cabecalhos: comSessao(1),
        esperado: leitura,
      },
      {
        nome: `${recurso}: profissional lê`,
        caminho: c,
        pessoa: 2,
        cabecalhos: comSessao(2),
        esperado: leitura,
      },
      {
        nome: `${recurso}: profissional em outro caso`,
        caminho: `/api/pacientes/${paciente(2)}/${recurso}`,
        pessoa: 2,
        cabecalhos: comSessao(2),
        esperado: 403,
      },
      {
        nome: `${recurso}: administrador sem vínculo individual`,
        caminho: `/api/pacientes/${paciente(2)}/${recurso}`,
        pessoa: 1,
        cabecalhos: comSessao(1),
        esperado: opcoes.administradorOutroCaso ?? leitura,
      },
      {
        nome: `${recurso}: familiar com fundamento vigente`,
        caminho: c,
        pessoa: 6,
        cabecalhos: comSessao(6),
        esperado: opcoes.familia ?? 403,
      },
      {
        nome: `${recurso}: familiar com fundamento revogado`,
        caminho: c,
        pessoa: 7,
        cabecalhos: comSessao(7),
        esperado: 403,
      },
      {
        nome: `${recurso}: familiar sem fundamento`,
        caminho: c,
        pessoa: 8,
        cabecalhos: comSessao(8),
        esperado: 403,
      },
      { nome: `${recurso}: sem x-sessao`, caminho: c, pessoa: 1, esperado: 401 },
      { nome: `${recurso}: sem cookie`, caminho: c, cabecalhos: comSessao(1), esperado: 401 },
      {
        nome: `${recurso}: JWT de outro emissor`,
        caminho: c,
        pessoa: 'jwt_forjado',
        cabecalhos: comSessao(1),
        esperado: 401,
      },
      {
        nome: `${recurso}: JWT expirado`,
        caminho: c,
        pessoa: 'jwt_expirado',
        cabecalhos: comSessao(1),
        esperado: 401,
      },
      {
        nome: `${recurso}: sem concessão`,
        caminho: c,
        pessoa: 3,
        cabecalhos: comSessao(3),
        esperado: 401,
      },
      {
        nome: `${recurso}: sessão encerrada`,
        caminho: c,
        pessoa: 4,
        cabecalhos: comSessao(4),
        esperado: 401,
      },
      {
        nome: `${recurso}: usuário inativo`,
        caminho: c,
        pessoa: 5,
        cabecalhos: comSessao(5),
        esperado: 401,
      },
      {
        nome: `${recurso}: x-sessao de outra pessoa`,
        caminho: c,
        pessoa: 1,
        cabecalhos: comSessao(2),
        esperado: 401,
      },
      {
        nome: `${recurso}: paciente malformado`,
        caminho: `/api/pacientes/nao-e-uuid/${recurso}`,
        pessoa: 1,
        cabecalhos: comSessao(1),
        esperado: 422,
      },
      {
        nome: `${recurso}: consulta na URL`,
        caminho: `${c}?x=1`,
        pessoa: 1,
        cabecalhos: comSessao(1),
        esperado: 422,
      },
      {
        nome: `${recurso}: método não previsto`,
        caminho: c,
        metodo: 'DELETE',
        pessoa: 1,
        cabecalhos: comSessao(1),
        esperado: 404,
      },
    );
    desligada.push({
      nome: `${recurso}: interruptor desligado`,
      caminho: c,
      pessoa: 1,
      cabecalhos: comSessao(1),
      esperado: 503,
    });
  }
  if (opcoes.disponibilidade) {
    const d = opcoes.disponibilidade;
    ligada.push(
      { nome: 'disponibilidade', caminho: d, esperado: 200 },
      { nome: 'disponibilidade com consulta', caminho: `${d}?x=1`, esperado: 503 },
      { nome: 'disponibilidade por POST', caminho: d, metodo: 'POST', esperado: 503 },
    );
    desligada.push({ nome: 'disponibilidade desligada', caminho: d, esperado: 200 });
  }
  return {
    funcao: opcoes.funcao,
    modulo: `netlify/functions/${opcoes.funcao}.ts`,
    casos: {
      ligada: [...ligada, ...(opcoes.extras?.ligada ?? [])],
      desligada: [...desligada, ...(opcoes.extras?.desligada ?? [])],
    },
  };
}
