import type { operarAnamneseNativa } from './anamnese-nativa.ts';
import type { criarContextoAuthNativo } from './auth-nativo/cliente.ts';

type TransporteAnamnese = Parameters<Parameters<typeof operarAnamneseNativa>[2]['executar']>[1];

/** Usa o cliente autenticado da mesma requisição e o transporte atestado. */
export async function executarAnamneseNativa(
  cliente: ReturnType<typeof criarContextoAuthNativo>['cliente'],
  transporte: TransporteAnamnese,
  historico = false,
): Promise<unknown> {
  try {
    const resultado = await cliente
      .schema('api')
      .rpc(historico ? 'consultar_historico_anamnese_privado' : 'anamnese_privada', transporte);
    if (resultado.error) throw new Error();
    return resultado.data;
  } catch {
    throw new Error('Não foi possível executar a anamnese.');
  }
}
