import { expect, it } from 'vitest';
import { assinaturaTelaLista, chaveTelaLista } from './tela-lista-chave.js';

it('a chave da tela da Lista separa sessões da mesma pessoa e recortes diferentes', () => {
  const usuario = { id: '10000000-0000-4000-8000-000000000001' };
  const a = assinaturaTelaLista(
    { session_id: '20000000-0000-4000-8000-00000000000a', usuario },
    'administrador',
  );
  const b = assinaturaTelaLista(
    { session_id: '20000000-0000-4000-8000-00000000000b', usuario },
    'administrador',
  );
  expect(a).not.toBe(b);
  expect(chaveTelaLista(a, undefined)).not.toBe(chaveTelaLista(b, undefined));
  expect(chaveTelaLista(a, { situacao: 'ativo' })).not.toBe(chaveTelaLista(a, undefined));
  expect(chaveTelaLista(a, {})).toBe(chaveTelaLista(a, undefined));
});
