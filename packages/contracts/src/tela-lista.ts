import { z } from 'zod';
import { filtrosCarteiraSchema, resumoCarteiraSchema } from './cadastro.ts';
import { distribuicaoEtapasCasoSchema } from './etapas-caso.ts';
import { paginaListaCasosSchema } from './lista-casos.ts';

export { caminhoTelaLista } from './tela-lista-caminhos.ts';

/** Primeira dobra da Lista: sem busca, motivo ou cursor (esses seguem na rota rica). */
export const consultaTelaListaSchema = z.strictObject({
  limite: z.number().int().min(1).max(20).default(20),
  filtros: filtrosCarteiraSchema.optional(),
});
export type ConsultaTelaLista = z.output<typeof consultaTelaListaSchema>;

const blocoSemDados = z.strictObject({ estado: z.enum(['sem_permissao', 'indisponivel', 'erro']) });
function bloco<T extends z.ZodType>(dados: T) {
  return z.discriminatedUnion('estado', [
    z.strictObject({ estado: z.literal('ok'), dados }),
    blocoSemDados.extend({ estado: z.literal('sem_permissao') }),
    blocoSemDados.extend({ estado: z.literal('indisponivel') }),
    blocoSemDados.extend({ estado: z.literal('erro') }),
  ]);
}

export const telaListaSchema = z.strictObject({
  versao: z.literal(1),
  perfil: z.enum(['administrador', 'profissional']),
  pagina: bloco(paginaListaCasosSchema),
  resumo: bloco(resumoCarteiraSchema),
  distribuicao_etapas: bloco(distribuicaoEtapasCasoSchema),
  /** `consultar`: algum caso da página depende da agenda Google; complete pela rota rica. */
  agenda: z.enum(['nao_requer', 'consultar']),
});
export type TelaLista = z.output<typeof telaListaSchema>;
