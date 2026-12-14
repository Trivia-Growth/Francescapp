import { base64UrlSchema, campoCifradoSchema, uuidSchema } from '../../contracts/src/comum.ts';
import { criarConcessaoEquipeSchema } from '../../contracts/src/identidade.ts';
import type { AdaptadorCifra } from '../../contracts/src/rpc.ts';

/** Prepara campos protegidos; não autoriza nem persiste a concessão. */
export async function prepararConcessaoEquipe(
  solicitacao: { concessaoId: unknown; corpo: unknown },
  cifra: Pick<AdaptadorCifra, 'cifrar'>,
  /** HMAC com a chave de e-mail que o banco confere na admissão; não a chave HMAC geral. */
  hmacEmail: (email: string) => Promise<string>,
) {
  const concessao_id = uuidSchema.parse(solicitacao.concessaoId).toLowerCase();
  const dados = criarConcessaoEquipeSchema.parse(solicitacao.corpo);
  const email = dados.email.toLowerCase();
  const aad = {
    tabela: 'identidade.concessao_equipe' as const,
    registro_id: concessao_id,
    formato: 1 as const,
  };
  return {
    concessao_id,
    email: campoCifradoSchema.parse(await cifra.cifrar(email, { ...aad, campo: 'email' })),
    email_hmac: base64UrlSchema.parse(await hmacEmail(email)),
    perfil: dados.perfil,
    metodo: dados.metodo,
    motivo: campoCifradoSchema.parse(await cifra.cifrar(dados.motivo, { ...aad, campo: 'motivo' })),
    nome: campoCifradoSchema.parse(await cifra.cifrar(dados.nome, { ...aad, campo: 'nome' })),
  };
}
