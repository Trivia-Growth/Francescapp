import { createChunks, stringToBase64URL } from '@supabase/ssr';
import { describe, expect, it } from 'vitest';
import { lerTokensDoCookie, nomeCookieSessao } from './sessao-cookie.ts';

const nome = nomeCookieSessao(new URL('https://projeto.supabase.co'), 'AAAAAAAAAAAAAAAAAAAAAA');

function gravado(sessao: unknown): Map<string, string> {
  const valor = `base64-${stringToBase64URL(JSON.stringify(sessao))}`;
  return new Map(createChunks(nome, valor).map(({ name, value }) => [name, value]));
}

describe('leitura inerte do cookie de sessão', () => {
  it('remonta cookie partido em pedaços (sessão Google com metadados grandes)', async () => {
    const sessao = {
      access_token: 'a'.repeat(1200),
      refresh_token: 'r-ficticio',
      user: { user_metadata: { nome: 'x'.repeat(5000) } },
    };
    const cookies = gravado(sessao);
    expect(cookies.size).toBeGreaterThan(1);
    await expect(lerTokensDoCookie(cookies, nome)).resolves.toEqual({
      accessToken: sessao.access_token,
      refreshToken: 'r-ficticio',
    });
  });

  it('cookie ausente, de outro fluxo, ilegível ou sem refresh vira null', async () => {
    const outro = nomeCookieSessao(
      new URL('https://projeto.supabase.co'),
      'BBBBBBBBBBBBBBBBBBBBBB',
    );
    await expect(lerTokensDoCookie(new Map(), nome)).resolves.toBeNull();
    await expect(lerTokensDoCookie(new Map([[outro, 'base64-e30']]), nome)).resolves.toBeNull();
    await expect(lerTokensDoCookie(new Map([[nome, 'base64-%%%']]), nome)).resolves.toBeNull();
    await expect(lerTokensDoCookie(gravado({ access_token: 'a' }), nome)).resolves.toBeNull();
  });

  it('nome sem fluxo segue o padrão do SDK', () => {
    expect(nomeCookieSessao(new URL('https://abc.supabase.co'), null)).toBe('sb-abc-auth-token');
  });
});
