import { z } from 'zod';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { lerPilotoImportacaoAgenda } from './agenda-google-importacao-piloto.ts';

const subject = z.string().min(1).max(255).regex(/^\S+$/);
const geracao = z.string().regex(/^[1-9]\d*$/);
const vinculo = { usuarioId: z.uuid(), concessaoId: z.uuid() };
const evidencias = z.strictObject({
  inscricao: z.strictObject({
    ...vinculo,
    inscricaoId: z.uuid(),
    ativa: z.literal(true),
    origem: z.string(),
    subject,
  }),
  sessao: z.strictObject({
    ...vinculo,
    sessaoId: z.uuid(),
    perfil: z.literal('profissional'),
    vigente: z.literal(true),
    vinculada: z.literal(true),
  }),
  conta: z.strictObject({ subject, geracao }).nullable(),
});

const contexto = { usuarioId: z.uuid(), sessaoId: z.uuid(), inscricaoId: z.uuid() };
const pedido = z.discriminatedUnion('etapa', [
  z.strictObject({ ...contexto, etapa: z.literal('inicio') }),
  z.strictObject({ ...contexto, etapa: z.literal('listar'), geracao: geracao.nullable() }),
  z.strictObject({ ...contexto, etapa: z.literal('retorno'), subjectVerificado: subject }),
  z.strictObject({ ...contexto, etapa: z.enum(['previa', 'conferir', 'aceitar']), geracao }),
]);

/**
 * Somente bancada. O contexto vem da sessão, state ou comprovante autenticado.
 * A fonte é interna e relê autorização e conta a cada chamada. A decisão em
 * listar vale apenas para a disponibilidade de importação, nunca para itens locais.
 */
export async function autorizarPilotoLocal(
  fonte: FonteDeConfiguracao,
  operacao: z.infer<typeof pedido>,
  lerEvidencias: () => Promise<unknown>,
): Promise<boolean> {
  try {
    const origem = fonte.FFCM_APP_ORIGIN;
    if (!origem) return false;
    const alvo = lerPilotoImportacaoAgenda(fonte, origem);
    if (alvo.estado !== 'configurado' || !alvo.local) return false;

    const ponto = pedido.parse(operacao);
    const { inscricao, sessao, conta } = evidencias.parse(await lerEvidencias());
    if (
      inscricao.origem !== origem ||
      inscricao.inscricaoId !== ponto.inscricaoId ||
      inscricao.usuarioId !== ponto.usuarioId ||
      sessao.usuarioId !== ponto.usuarioId ||
      sessao.sessaoId !== ponto.sessaoId ||
      sessao.concessaoId !== inscricao.concessaoId ||
      (conta !== null && conta.subject !== inscricao.subject)
    )
      return false;

    switch (ponto.etapa) {
      case 'inicio':
        return true;
      case 'listar':
        return (conta?.geracao ?? null) === ponto.geracao;
      case 'retorno':
        return ponto.subjectVerificado === inscricao.subject;
      case 'previa':
      case 'conferir':
      case 'aceitar':
        return conta !== null && conta.geracao === ponto.geracao;
    }
  } catch {
    return false;
  }
}

// O ID de inscrição é obtido exclusivamente da RPC interna. Na segunda
// leitura da mesma operação ele deve continuar igual ao primeiro.
export async function conferirInscricao(
  fonte: FonteDeConfiguracao,
  titular: { usuarioId: string; sessaoId: string },
  operacao:
    | { etapa: 'inicio' }
    | { etapa: 'retorno'; subjectVerificado: string }
    | { etapa: 'listar'; geracao: string | null }
    | { etapa: 'previa' | 'aceitar' | 'conferir'; geracao?: string },
  ler: () => Promise<unknown>,
  anterior?: string,
): Promise<string | null> {
  const lido = evidencias.safeParse(await ler());
  if (!lido.success) return null;
  const { inscricao, conta } = lido.data;
  const contexto = {
    usuarioId: titular.usuarioId,
    sessaoId: titular.sessaoId,
    inscricaoId: anterior ?? inscricao.inscricaoId,
  };
  const ponto = pedido.safeParse({
    ...contexto,
    ...operacao,
    ...(operacao.etapa === 'previa' || operacao.etapa === 'aceitar' || operacao.etapa === 'conferir'
      ? { geracao: operacao.geracao ?? conta?.geracao }
      : {}),
  });
  if (!ponto.success || !(await autorizarPilotoLocal(fonte, ponto.data, async () => lido.data)))
    return null;
  return contexto.inscricaoId;
}
