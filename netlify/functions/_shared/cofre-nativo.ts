import type { Pool, PoolClient, QueryResult } from 'pg';
import { criarCursorCarteira } from '../../../packages/cadastro/src/cursor-carteira.ts';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import {
  carregarMaterialCriptograficoDoCofre,
  ErroCofreIndisponivel,
  type ExecutorCofreInterno,
  lerChaveCofre,
  type ReferenciasCifraCofre,
} from '../../../supabase/functions/_shared/cofre-vault.ts';

const referenciaCifraValida = /^ffcmapp\.cifra\.[a-z0-9][a-z0-9_-]{0,63}$/;
const referenciaAtestadoValida = /^ffcmapp\.atestado\.[a-z0-9][a-z0-9_-]{0,63}$/;

/** O pool pertence ao chamador e exige identidade restrita, TLS verificado e prazos configurados. */
export async function carregarCofreNativo(
  pool: Pool,
  referencias: ReferenciasCifraCofre,
  keyIdAtestado: string,
  signal?: AbortSignal,
  referenciasIdempotencia?: Readonly<Record<string, string>>,
) {
  let cliente: PoolClient | undefined;
  let destruir = true;
  try {
    const verificarCancelamento = () => {
      if (signal?.aborted) throw new Error();
    };
    if (
      !pool ||
      typeof keyIdAtestado !== 'string' ||
      !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(keyIdAtestado)
    )
      throw new Error();
    verificarCancelamento();
    const entradas = Object.entries(referenciasIdempotencia ?? {});
    if (entradas.length > 16 || entradas.some(([id]) => !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)))
      throw new Error();
    const poolCancelavel = new Proxy(pool, {
      get(alvo, propriedade, receptor) {
        if (propriedade !== 'connect') return Reflect.get(alvo, propriedade, receptor);
        return async () => {
          verificarCancelamento();
          const conexao = await alvo.connect();
          if (signal?.aborted) {
            conexao.release(true);
            throw new Error();
          }
          return new Proxy(conexao, {
            get(clienteAlvo, chave, clienteReceptor) {
              if (chave === 'query')
                return (...args: unknown[]) => {
                  verificarCancelamento();
                  return Reflect.apply(clienteAlvo.query, clienteAlvo, args);
                };
              const valor = Reflect.get(clienteAlvo, chave, clienteReceptor);
              return typeof valor === 'function' ? valor.bind(clienteAlvo) : valor;
            },
          });
        };
      },
    });
    // Uma ida e volta só ao banco: as três leituras (cifra, HMAC e atestado, mais as versões de
    // idempotência quando pedidas) saem numa única mensagem do protocolo simples, dentro de uma
    // transação. Antes eram 3 transações de 5 comandos cada, todos em série — 15 idas e voltas,
    // ~750 ms entre Ohio e Oregon, para ~5 ms de banco (diagnóstico de 01/12/2026).
    //
    // O protocolo simples não aceita parâmetros, por isso as referências entram como literais.
    // Elas vêm da configuração do servidor (variáveis de ambiente), nunca da requisição, e só
    // chegam aqui depois de casar com a lista fechada `ffcmapp.(cifra|atestado).[a-z0-9_-]`;
    // `escapeLiteral` fica como segunda barreira. Os papéis, as funções do banco e a
    // transação são os mesmos de antes: nenhuma permissão muda.
    const referenciasCifra = [
      ...new Set([
        ...Object.values(referencias.referenciasCifra),
        referencias.referenciaHmac,
        ...entradas.map(([, referencia]) => referencia),
      ]),
    ];
    const referenciaAtestado = `ffcmapp.atestado.${keyIdAtestado}`;
    if (
      referenciasCifra.length === 0 ||
      referenciasCifra.length > 34 ||
      !referenciasCifra.every((referencia) => referenciaCifraValida.test(referencia)) ||
      !referenciaAtestadoValida.test(referenciaAtestado)
    )
      throw new Error();
    verificarCancelamento();
    cliente = await poolCancelavel.connect();
    const literal = (valor: string) => (cliente as PoolClient).escapeLiteral(valor);
    const resultados = (await cliente.query(
      [
        'BEGIN',
        "SET LOCAL statement_timeout = '10s'",
        'SET LOCAL ROLE ffcmapp_vault_executor',
        `select r as referencia, identidade.ler_chave_cifra_vault(r) as chave from unnest(array[${referenciasCifra.map(literal).join(', ')}]::text[]) as r`,
        'SET LOCAL ROLE ffcmapp_atestado_vault_executor',
        `select identidade.ler_chave_atestado_vault(${literal(referenciaAtestado)}::text) as chave`,
        'COMMIT',
      ].join(';\n'),
    )) as unknown as QueryResult[];
    if (!Array.isArray(resultados) || resultados.length !== 7) throw new Error();
    const [, , , leituraCifra, , resultado] = resultados;
    if (!leituraCifra || !resultado) throw new Error();
    const lidas = new Map<string, unknown>();
    for (const linha of leituraCifra.rows) {
      if (typeof linha.referencia !== 'string' || lidas.has(linha.referencia)) throw new Error();
      lidas.set(linha.referencia, linha.chave);
    }
    if (lidas.size !== referenciasCifra.length) throw new Error();
    // Executor em memória sobre o que já foi lido: decodificação, tamanho e recusa de
    // referência fora da lista continuam nas mesmas funções de antes.
    const executor: ExecutorCofreInterno = {
      async executar(_nome, { p_referencia }) {
        if (!lidas.has(p_referencia)) throw new Error();
        return lidas.get(p_referencia);
      },
    };
    const material = await carregarMaterialCriptograficoDoCofre(executor, referencias);
    verificarCancelamento();
    const chavesIdempotencia: Record<string, Uint8Array> = Object.create(null);
    const usados = [material.chaveHmac, ...Object.values(material.chavesDeCifra)];
    for (const [id, referencia] of entradas) {
      const anterior = await lerChaveCofre(executor, referencia);
      if (usados.some((existente) => existente.every((byte, indice) => byte === anterior[indice])))
        throw new Error();
      usados.push(anterior);
      chavesIdempotencia[id] = anterior;
    }
    verificarCancelamento();
    const chave = resultado.rows[0]?.chave;
    if (resultado.rows.length !== 1 || !(chave instanceof Uint8Array) || chave.length !== 32)
      throw new Error();
    if (
      entradas.length > 0 &&
      usados.some((existente) => existente.every((byte, indice) => byte === chave[indice]))
    )
      throw new Error();
    const cifra = criarCifraAutenticada(material);
    const atestador = criarAtestadorOperacao({ keyId: keyIdAtestado, chave });
    // HKDF separa o domínio da carteira da chave HMAC já mantida no Vault.
    // Rotacionar essa chave invalida cursores anteriormente emitidos.
    const cursor = await criarCursorCarteira(material.chaveHmac);
    destruir = false;
    return Object.freeze({
      cifra,
      atestador,
      cursor,
      chavesIdempotencia: Object.freeze(chavesIdempotencia),
    });
  } catch {
    throw new ErroCofreIndisponivel();
  } finally {
    cliente?.release(destruir);
  }
}
