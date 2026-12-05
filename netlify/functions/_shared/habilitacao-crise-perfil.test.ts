import { expect, it } from 'vitest';
import { respostaHabilitacaoPrivadaSchema } from '../../../packages/contracts/src/habilitacao-plano-crise.ts';

/** Revisão independente do PR #219: a lista de habilitação de crise agrega todas as
 * concessões, e uma conta do Financeiro (pendente ou vinculada) não pode invalidar a página. */
it('a lista privada de habilitação aceita concessões do perfil financeiro', () => {
  const envelope = {
    formato: 1,
    key_id: 'k',
    nonce: 'aaaaaaaaaaaaaaaa',
    ciphertext: 'YQ',
    tag: 'aaaaaaaaaaaaaaaaaaaaaa',
  };
  const linha = (id: string, estado: 'pendente' | 'vinculada') => ({
    concessao_id: id,
    usuario_id: estado === 'pendente' ? null : 'b0000000-0000-4000-8000-000000000001',
    email: envelope,
    perfil: 'financeiro',
    estado,
    habilitado: false,
    versao: 0,
  });
  expect(
    respostaHabilitacaoPrivadaSchema.safeParse({
      ok: true,
      dados: [
        linha('a0000000-0000-4000-8000-000000000001', 'pendente'),
        linha('a0000000-0000-4000-8000-000000000002', 'vinculada'),
      ],
      request_id: 'c0000000-0000-4000-8000-000000000001',
    }).success,
  ).toBe(true);
});
