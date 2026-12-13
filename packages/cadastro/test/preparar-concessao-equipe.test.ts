import { expect, it } from 'vitest';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { prepararConcessaoEquipe } from '../src/preparar-concessao-equipe.ts';

it('protege nome, email e motivo e normaliza índice de concessão', async () => {
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'v1',
    chavesDeCifra: { v1: new Uint8Array(32).fill(1) },
    chaveHmac: new Uint8Array(32).fill(2),
  });
  const id = 'a0000000-0000-4000-8000-000000000001';
  const emailsHmac: string[] = [];
  const resultado = await prepararConcessaoEquipe(
    {
      concessaoId: id,
      corpo: {
        nome: ' Pessoa  Fictícia [TESTE] ',
        email: ' Pessoa@Example.test ',
        perfil: 'profissional',
        metodo: 'google_workspace',
        motivo: 'Admissão fictícia',
      },
    },
    cifra,
    async (email) => {
      emailsHmac.push(email);
      return 'h'.repeat(43);
    },
  );
  expect(JSON.stringify(resultado)).not.toContain('Pessoa@Example.test');
  expect(JSON.stringify(resultado)).not.toContain('Fictícia');
  // O HMAC vem da chave de e-mail conferida pelo banco, não da chave HMAC geral do cofre.
  expect(emailsHmac).toEqual(['pessoa@example.test']);
  expect(resultado.email_hmac).toBe('h'.repeat(43));
  expect(resultado.email_hmac).not.toBe(
    await cifra.calcularHmac('email-concessao:pessoa@example.test'),
  );
  await expect(
    cifra.decifrar(resultado.email, {
      tabela: 'identidade.concessao_equipe',
      registro_id: id,
      campo: 'email',
      formato: 1,
    }),
  ).resolves.toBe('pessoa@example.test');
  await expect(
    cifra.decifrar(resultado.motivo, {
      tabela: 'identidade.concessao_equipe',
      registro_id: id,
      campo: 'motivo',
      formato: 1,
    }),
  ).resolves.toBe('Admissão fictícia');
  // Nome sob o AAD da própria concessão, já com os espaços limpos.
  await expect(
    cifra.decifrar(resultado.nome, {
      tabela: 'identidade.concessao_equipe',
      registro_id: id,
      campo: 'nome',
      formato: 1,
    }),
  ).resolves.toBe('Pessoa Fictícia [TESTE]');
});
