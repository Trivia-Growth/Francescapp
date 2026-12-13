import { describe, expect, it } from 'vitest';
import { criarCifraAutenticada } from '../../../../supabase/functions/_shared/cifra-autenticada.ts';
import { abrirProvaConviteFamiliar, selarProvaConviteFamiliar } from './prova-convite-familiar.ts';

const agora = Date.parse('2026-12-13T13:00:00Z');
const dados = {
  convite_id: '40000000-0000-4000-8000-000000000059',
  tentativa_id: '40000000-0000-4000-8000-000000000060',
  usuario_id: '40000000-0000-4000-8000-000000000061',
  modo: 'nova' as const,
  token_tipo: 'invite' as const,
  expira_em: '2026-12-13T14:00:00Z',
  token_hash: 'f'.repeat(56),
};
const cifra = criarCifraAutenticada({
  keyIdAtiva: 'fixture',
  chavesDeCifra: { fixture: new Uint8Array(32).fill(17) },
  chaveHmac: new Uint8Array(32).fill(59),
});

describe('ticket da caixa de convites', () => {
  it('confere a tentativa vigente sem expor a credencial nativa', async () => {
    const ticket = await selarProvaConviteFamiliar(cifra, dados);
    expect(JSON.stringify(ticket)).not.toContain(dados.token_hash);
    expect(JSON.stringify(ticket)).not.toContain(dados.usuario_id);
    await expect(abrirProvaConviteFamiliar(cifra, ticket, agora)).resolves.toEqual(dados);
  });

  it('sela convite de conta confirmada sem OTP e recusa alterar o método da entrada', async () => {
    const { token_hash: _hash, token_tipo: _tipo, ...vinculo } = dados;
    const conta = { ...vinculo, modo: 'existente' as const, entrada: 'interno' as const };
    const ticket = await selarProvaConviteFamiliar(cifra, conta);
    await expect(abrirProvaConviteFamiliar(cifra, ticket, agora)).resolves.toEqual(conta);
    await expect(
      abrirProvaConviteFamiliar(cifra, { ...ticket, entrada: 'familiar' }, agora),
    ).resolves.toBeNull();
  });

  it('recusa outro convite, troca de modo, selo adulterado e expiração', async () => {
    const ticket = await selarProvaConviteFamiliar(cifra, dados);
    await expect(
      abrirProvaConviteFamiliar(cifra, { ...ticket, convite_id: dados.usuario_id }, agora),
    ).resolves.toBeNull();
    await expect(
      abrirProvaConviteFamiliar(cifra, { ...ticket, modo: 'existente' }, agora),
    ).resolves.toBeNull();
    const tag = ticket.selo.tag;
    const trocada = (tag.startsWith('A') ? 'B' : 'A') + tag.slice(1);
    await expect(
      abrirProvaConviteFamiliar(
        cifra,
        { ...ticket, selo: { ...ticket.selo, tag: trocada } },
        agora,
      ),
    ).resolves.toBeNull();
    await expect(
      abrirProvaConviteFamiliar(cifra, ticket, Date.parse(dados.expira_em)),
    ).resolves.toBeNull();
  });
});
