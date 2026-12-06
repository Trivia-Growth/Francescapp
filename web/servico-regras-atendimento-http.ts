import { contratosRotas } from '../packages/contracts/src/rotas.ts';
import type { ItemComoFunciona } from '../packages/contracts/src/regras-atendimento.ts';
import { erroRespostaSchema, sucessoRespostaSchema } from '../packages/contracts/src/comum.ts';
import { buscarProtegido, FalhaApi } from './api.ts';

type Identidade = { usuario_id: string; session_id: string };

export type ServicoRegrasAtendimento = { consultar(): Promise<ItemComoFunciona[]> };

/** Serviço da tela de regras (FR-041). Leitura para qualquer sessão autenticada; o banco
 * confere sessão e devolve só as chaves de exposição 'publica'. */
export function criarServicoRegrasAtendimentoHttp(
  identidadeAtual: () => Identidade | null,
): ServicoRegrasAtendimento {
  const identidade = identidadeAtual();
  if (!identidade) throw new FalhaApi('nao_autenticado', 401);
  return {
    consultar: async () => {
      const rota = contratosRotas.consultarRegrasAtendimento;
      const atual = identidadeAtual();
      if (
        !atual ||
        atual.usuario_id !== identidade.usuario_id ||
        atual.session_id !== identidade.session_id
      )
        throw new FalhaApi('nao_autenticado', 401);
      const headers = new Headers({ Accept: 'application/json', 'x-sessao': atual.session_id });
      let modo: string | null;
      let fluxo: string | null;
      try {
        modo = sessionStorage.getItem('modo-acesso');
        // Única leitura desta família de serviços HTTP aberta à família (FR-041: "qualquer
        // sessão autenticada", e o comentário acima promete "profissional, paciente e
        // familiar") — por isso, diferente das demais, também aceita o fluxo familiar.
        fluxo = sessionStorage.getItem(
          modo === 'interno'
            ? 'fluxo-interno'
            : modo === 'tecnica'
              ? 'fluxo-tecnico'
              : modo === 'familiar'
                ? 'fluxo-familiar'
                : 'fluxo-google',
        );
      } catch {
        throw new FalhaApi('nao_autenticado', 401);
      }
      if (
        (modo !== 'google' && modo !== 'interno' && modo !== 'tecnica' && modo !== 'familiar') ||
        !fluxo ||
        !/^[A-Za-z0-9_-]{22}$/.test(fluxo)
      )
        throw new FalhaApi('nao_autenticado', 401);
      headers.set('x-fluxo', fluxo);
      try {
        const resposta = await buscarProtegido(`${rota.caminho}?acolhimento=1`, {
          method: 'GET',
          headers,
          credentials: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(20_000),
        });
        if (!resposta.headers.get('content-type')?.includes('application/json')) throw new Error();
        const envelope: unknown = await resposta.json();
        const depois = identidadeAtual();
        if (
          !depois ||
          depois.usuario_id !== identidade.usuario_id ||
          depois.session_id !== identidade.session_id
        )
          throw new FalhaApi('nao_autenticado', 401, true);
        if (!resposta.ok) {
          const erro = erroRespostaSchema.safeParse(envelope);
          if (!erro.success) throw new Error();
          throw new FalhaApi(erro.data.erro.codigo, resposta.status);
        }
        return sucessoRespostaSchema(rota.saida).parse(envelope).dados;
      } catch (erro) {
        if (erro instanceof FalhaApi) throw erro;
        throw new FalhaApi('servico_indisponivel');
      }
    },
  };
}
