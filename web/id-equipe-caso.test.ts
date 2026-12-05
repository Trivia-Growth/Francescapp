import { expect, it } from 'vitest';
import { derivarIdEquipeCaso } from './id-equipe-caso.ts';

// J4b: o banco só aceita, no caminho do CM, ids derivados por `cadastro.cm_id_derivado`. O mesmo
// vetor está em supabase/tests/equipe_caso_local.sql: se um lado mudar, os dois testes acusam.
it('deriva o mesmo id que o banco confere', async () => {
  await expect(
    derivarIdEquipeCaso([
      'acesso',
      '10000000-0000-4000-8000-000000000002',
      '40000000-0000-4000-8000-000000000031',
      '10000000-0000-4000-8000-000000000004',
      'chave-ficticia',
    ]),
  ).resolves.toBe('26d42ad8-178b-8a8d-99f3-f45b631a5bc3');
  await expect(
    derivarIdEquipeCaso(['comando', '10000000-0000-4000-8000-000000000002', '3', '']),
  ).resolves.toBe('bff13f67-5256-84ba-a572-6124c881f364');
});
