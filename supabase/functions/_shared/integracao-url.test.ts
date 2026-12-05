import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { IntegracaoExternaBloqueada, resolverUrlIntegracao } from './integracao-url.ts';

const ambiente = (valores: Record<string, string>) => (nome: string) => valores[nome];
const local = 'http://127.0.0.1:55421';
const stub = 'http://127.0.0.1:55428';

/** Toda URL de integração que o código chama hoje, com caminho e consulta representativos. */
const urlsReais = [
  'https://oauth2.googleapis.com/token',
  'https://oauth2.googleapis.com/revoke',
  'https://www.googleapis.com/oauth2/v3/certs',
  'https://www.googleapis.com/calendar/v3/calendars/primary/events',
  'https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-12-01T00%3A00%3A00.000Z&singleEvents=true',
  'https://www.googleapis.com/calendar/v3/calendars/primary/events/evento%2Fcom%20barra',
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id',
  'https://www.googleapis.com/drive/v3/files/abc/permissions',
  'https://accounts.google.com/o/oauth2/v2/auth?client_id=x&state=y&scope=openid%20email',
  'https://openrouter.ai/api/v1/audio/transcriptions',
];

describe('resolverUrlIntegracao', () => {
  it('sem variáveis locais, cada URL resolvida é byte a byte a de hoje', () => {
    for (const real of urlsReais) {
      expect(resolverUrlIntegracao(real, ambiente({})).href).toBe(real);
    }
  });

  it('em produção (Supabase remoto) o stub é ignorado: a URL segue a real', () => {
    const producao = ambiente({
      FFCM_SUPABASE_URL: 'https://exemploexemploexemplo.supabase.co',
      FFCM_INTEGRACOES_STUB_URL: stub,
      FFCM_INTEGRACOES_REAIS_LOCAL: '1',
    });
    for (const real of urlsReais) expect(resolverUrlIntegracao(real, producao).href).toBe(real);
  });

  it('na pilha local com stub, troca só a origem e prefixa a integração', () => {
    const ler = ambiente({ FFCM_SUPABASE_URL: local, FFCM_INTEGRACOES_STUB_URL: stub });
    expect(resolverUrlIntegracao('https://oauth2.googleapis.com/token', ler).href).toBe(
      `${stub}/google-oauth/token`,
    );
    expect(resolverUrlIntegracao(urlsReais[4] ?? '', ler).href).toBe(
      `${stub}/google-apis/calendar/v3/calendars/primary/events?timeMin=2026-12-01T00%3A00%3A00.000Z&singleEvents=true`,
    );
    expect(
      resolverUrlIntegracao('https://openrouter.ai/api/v1/audio/transcriptions', ler).href,
    ).toBe(`${stub}/openrouter/api/v1/audio/transcriptions`);
  });

  it('contraprova: na pilha local sem stub, recusa antes de qualquer chamada', () => {
    const ler = ambiente({ FFCM_SUPABASE_URL: local });
    for (const real of urlsReais) {
      expect(() => resolverUrlIntegracao(real, ler)).toThrow(IntegracaoExternaBloqueada);
    }
  });

  it('stub fora de loopback, com credencial, caminho ou consulta nunca é aceito', () => {
    for (const ruim of [
      'http://127.0.0.1@exemplo.com:55428',
      'http://localhost.exemplo.com:55428',
      'http://10.0.0.5:55428',
      'http://exemplo.com',
      'http://usuario:senha@127.0.0.1:55428',
      'http://127.0.0.1:55428/caminho',
      'http://127.0.0.1:55428/?x=1',
      'ftp://127.0.0.1:55428',
      'nao-e-url',
    ]) {
      const ler = ambiente({ FFCM_SUPABASE_URL: local, FFCM_INTEGRACOES_STUB_URL: ruim });
      expect(() => resolverUrlIntegracao('https://oauth2.googleapis.com/token', ler), ruim).toThrow(
        IntegracaoExternaBloqueada,
      );
    }
  });

  it('só Supabase em loopback é pilha local; host parecido não engana', () => {
    for (const quase of ['http://127.0.0.1.exemplo.com:55421', 'http://localhost@exemplo.com']) {
      const ler = ambiente({ FFCM_SUPABASE_URL: quase, FFCM_INTEGRACOES_STUB_URL: stub });
      expect(resolverUrlIntegracao('https://oauth2.googleapis.com/token', ler).href).toBe(
        'https://oauth2.googleapis.com/token',
      );
    }
  });

  it('host fora da lista de integrações é erro, não desvio', () => {
    expect(() => resolverUrlIntegracao('https://exemplo.com/x', ambiente({}))).toThrow(TypeError);
    expect(() => resolverUrlIntegracao('http://oauth2.googleapis.com/token', ambiente({}))).toThrow(
      TypeError,
    );
  });

  it('o módulo não grava ref nem URL de projeto Supabase', () => {
    const fonte = readFileSync(new URL('./integracao-url.ts', import.meta.url), 'utf8');
    expect(fonte).not.toMatch(/supabase\.co/);
    expect(fonte).not.toMatch(/\b[a-z]{20}\b/);
  });

  it('a CSP da casca segue com connect-src próprio e form-action só para Supabase e Google', () => {
    const html = readFileSync(new URL('../../../web/index.html', import.meta.url), 'utf8');
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1] ?? '';
    const diretiva = (nome: string) =>
      csp
        .split(';')
        .map((parte) => parte.trim())
        .find((parte) => parte.startsWith(`${nome} `));
    expect(diretiva('connect-src')).toBe("connect-src 'self'");
    expect(diretiva('form-action')).toMatch(
      /^form-action 'self' https:\/\/[a-z]{20}\.supabase\.co https:\/\/accounts\.google\.com$/,
    );
  });
});
