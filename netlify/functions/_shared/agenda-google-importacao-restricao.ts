import { z } from 'zod';
import type { FonteDeConfiguracao } from '../../../supabase/functions/_shared/configuracao.ts';
import { lerPilotoImportacaoAgenda } from './agenda-google-importacao-piloto.ts';

const subject = z.string().min(1).max(255).regex(/^\S+$/);
const geracao = z.string().regex(/^[1-9]\d*$/);
const vinculo = { usuarioId: z.uuid(), concessaoId: z.uuid() };
export const evidenciasImportacao = z.strictObject({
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
export const etapaImportacao = z.discriminatedUnion('etapa', [
  z.strictObject({ ...contexto, etapa: z.enum(['inicio', 'callback']) }),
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
  operacao: z.infer<typeof etapaImportacao>,
  lerEvidencias: () => Promise<unknown>,
): Promise<boolean> {
  try {
    const origem = fonte.FFCM_APP_ORIGIN;
    if (!origem) return false;
    const alvo = lerPilotoImportacaoAgenda(fonte, origem);
    if (alvo.estado !== 'configurado' || !alvo.local) return false;

    const ponto = etapaImportacao.parse(operacao);
    return conferirTitular(origem, ponto, evidenciasImportacao.parse(await lerEvidencias()));
  } catch {
    return false;
  }
}

export function conferirTitular(
  origem: string,
  ponto: z.infer<typeof etapaImportacao>,
  dados: z.infer<typeof evidenciasImportacao>,
): boolean {
  const { inscricao, sessao, conta } = dados;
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
    case 'callback':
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
}

export type OperacaoImportacao =
  | { etapa: 'inicio' | 'callback' }
  | { etapa: 'retorno'; subjectVerificado: string }
  | { etapa: 'listar'; geracao: string | null }
  | { etapa: 'previa' | 'aceitar' | 'conferir'; geracao?: string };

export function prepararEtapaImportacao(
  titular: { usuarioId: string; sessaoId: string },
  operacao: OperacaoImportacao,
  dados: z.infer<typeof evidenciasImportacao>,
  anterior?: string,
) {
  const ponto = etapaImportacao.safeParse({
    usuarioId: titular.usuarioId,
    sessaoId: titular.sessaoId,
    inscricaoId: anterior ?? dados.inscricao.inscricaoId,
    ...operacao,
    ...(operacao.etapa === 'previa' || operacao.etapa === 'aceitar' || operacao.etapa === 'conferir'
      ? { geracao: operacao.geracao ?? dados.conta?.geracao }
      : {}),
  });
  return ponto.success ? ponto.data : null;
}

// A releitura da operação exige o mesmo ID que a primeira resposta da RPC.
export async function conferirInscricao(
  fonte: FonteDeConfiguracao,
  titular: { usuarioId: string; sessaoId: string },
  operacao: OperacaoImportacao,
  ler: () => Promise<unknown>,
  anterior?: string,
): Promise<string | null> {
  const lido = evidenciasImportacao.safeParse(await ler());
  if (!lido.success) return null;
  const ponto = prepararEtapaImportacao(titular, operacao, lido.data, anterior);
  if (!ponto || !(await autorizarPilotoLocal(fonte, ponto, async () => lido.data))) return null;
  return ponto.inscricaoId;
}
