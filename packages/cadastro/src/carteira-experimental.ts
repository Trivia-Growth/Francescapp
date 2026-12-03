import { limitePaginaSchema, uuidSchema } from '../../contracts/src/comum.ts';
import { assinaturasRpc, type AdaptadorCifra } from '../../contracts/src/rpc.ts';
import { projetarPacienteBasicoExperimental } from './projetar-paciente-experimental.ts';

/** Somente servidor, após RPC autorizada e auditada. Não verifica identidade,
 * autorização nem auditoria; o cursor retornado é interno e deve ser selado
 * por identidade antes de qualquer resposta HTTP. Não conectar antes da S-02.
 * A situação do caso só atravessa quando o chamador a permite (lista do
 * Administrador); fora disso uma resposta que a traga é recusada. */
export async function processarCarteiraExperimental(
  respostaAutorizada: unknown,
  contexto: {
    requestId: string;
    limite: number;
    signal?: AbortSignal;
    situacaoPermitida?: boolean;
  },
  cifra: Pick<AdaptadorCifra, 'decifrar'>,
) {
  try {
    const requestId = uuidSchema.parse(contexto.requestId).toLowerCase();
    const limite = limitePaginaSchema.parse(contexto.limite);
    const resposta = assinaturasRpc.listarPacientes.saida.parse(respostaAutorizada);
    if (resposta.request_id.toLowerCase() !== requestId) throw new Error('Resposta incompatível.');
    if (!resposta.ok) return { ...resposta, request_id: requestId };
    if (resposta.dados.itens.length > limite) throw new Error('Página incompatível.');
    const cifraNoPrazo: Pick<AdaptadorCifra, 'decifrar'> = {
      async decifrar(envelope, aad) {
        if (contexto.signal?.aborted) throw new Error();
        return cifra.decifrar(envelope, aad);
      },
    };
    const itens = [];
    for (const { situacao, responsavel_usuario_id: responsavel, sinal, ...paciente } of resposta
      .dados.itens) {
      if (contexto.signal?.aborted) throw new Error();
      // Situação e responsável pertencem ao ramo do Administrador. Se vierem fora dele a
      // resposta é recusada inteira: deixar passar seria confiar no banco para um recorte
      // que esta camada também deve saber conferir.
      if (
        (situacao !== undefined || responsavel !== undefined) &&
        contexto.situacaoPermitida !== true
      )
        throw new Error();
      const basico = await projetarPacienteBasicoExperimental(paciente, cifraNoPrazo);
      itens.push({
        ...basico,
        ...(situacao === undefined ? {} : { situacao }),
        ...(responsavel === undefined ? {} : { responsavel_usuario_id: responsavel }),
        ...(sinal === undefined ? {} : { sinal }),
      });
    }
    return {
      ok: true as const,
      request_id: requestId,
      dados: { itens, proximo_cursor: resposta.dados.proximo_cursor },
    };
  } catch {
    throw new Error('Não foi possível consultar a carteira.');
  }
}
