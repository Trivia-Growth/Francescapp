import { expect, it } from 'vitest';
import {
  abrirProvaComToken,
  cifrarProvaComToken,
  digestTokenLink,
  gerarTokenLink,
} from './link-convite-familiar.ts';

// O banco guarda o ticket só cifrado com o token do link (revisão do #375, achado 1): sem o
// token, quem lê a tabela não tem o que reapresentar à ativação.
const convite = '10000000-0000-4000-8000-000000000059';
const prova = {
  convite_id: convite,
  modo: 'nova' as const,
  selo: {
    formato: 1 as const,
    key_id: 'fixture',
    nonce: 'nnnnnnnnnnnnnnnn',
    ciphertext: 'c2VsbyBmaWN0aWNpbw',
    tag: 'tttttttttttttttttttttt',
  },
};

it('só o token do link abre o ticket guardado, e só para o próprio convite', async () => {
  const token = gerarTokenLink();
  const envelope = await cifrarProvaComToken(token, prova);
  expect(JSON.stringify(envelope)).not.toContain('selo');
  expect(JSON.stringify(envelope)).not.toContain(token);
  expect(JSON.stringify(envelope)).not.toContain(await digestTokenLink(token));
  expect(await abrirProvaComToken(token, convite, envelope)).toEqual(prova);
  expect(await abrirProvaComToken(gerarTokenLink(), convite, envelope)).toBeNull();
  expect(
    await abrirProvaComToken(token, '10000000-0000-4000-8000-000000000060', envelope),
  ).toBeNull();
  expect(
    await abrirProvaComToken(token, convite, { ...envelope, ciphertext: 'A'.repeat(40) }),
  ).toBeNull();
  expect(await abrirProvaComToken(token, convite, null)).toBeNull();
});
