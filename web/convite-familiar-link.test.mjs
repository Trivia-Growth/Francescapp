import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { afterEach, expect, it, vi } from 'vitest';

// Página pública do convite aberta pelo link copiável (`#c=<token>`): o token sai da barra de
// endereço na hora, vai só no corpo de um POST da mesma origem e, recusado, não deixa rastro.
const pasta = new URL('./public/convite-familiar/', import.meta.url);
const documento = readFileSync(new URL('index.html', pasta), 'utf8');
const tela = readFileSync(new URL('tela.js', pasta), 'utf8');
const token = `${'A'.repeat(42)}b`;
const publicada = 'https://ffcmapp.example.test';
const abas = [];

function abrir(responder, hash = `#c=${token}`) {
  const aba = new JSDOM(documento, {
    url: `${publicada}/convite-familiar/${hash}`,
    runScripts: 'outside-only',
  });
  abas.push(aba);
  aba.window.fetch = responder;
  runInContext(tela, aba.getInternalVMContext());
  return aba.window;
}

afterEach(() => {
  for (const aba of abas.splice(0)) aba.window.close();
});

it('troca o token pelo ticket fora da URL e abre a criação de senha no endereço publicado', async () => {
  const prova = { convite_id: 'convite-ficticio', modo: 'nova', selo: { c: 'ficticio' } };
  const responder = vi.fn(async () => Response.json({ dados: { prova } }));
  const janela = abrir(responder);
  expect(janela.location.hash).toBe('');
  expect(janela.location.href).not.toContain(token);
  await vi.waitFor(() =>
    expect(janela.document.getElementById('confirmar-convite').hidden).toBe(false),
  );
  const [url, opcoes] = responder.mock.calls[0];
  expect(url).toBe('/api/auth/familiar/convite-link');
  expect(opcoes.method).toBe('POST');
  expect(opcoes.referrerPolicy).toBe('no-referrer');
  expect(JSON.parse(opcoes.body)).toEqual({ token });
  expect(janela.document.getElementById('convite-indisponivel').hidden).toBe(true);
});

it('conta existente guarda só o ticket na aba e segue para a entrada habitual', async () => {
  const prova = {
    convite_id: 'convite-ficticio',
    modo: 'existente',
    entrada: 'familiar',
    selo: {},
  };
  const janela = abrir(vi.fn(async () => Response.json({ dados: { prova } })));
  await vi.waitFor(() =>
    expect(janela.document.getElementById('convite-entrar').hidden).toBe(false),
  );
  expect(JSON.parse(janela.sessionStorage.getItem('convite-familiar-prova'))).toEqual(prova);
  expect(janela.document.getElementById('convite-senha-campo').hidden).toBe(true);
  expect(JSON.stringify(Object.entries(janela.sessionStorage))).not.toContain(token);
});

it('link recusado mostra a mesma orientação, sem guardar nada', async () => {
  for (const status of [403, 503]) {
    const janela = abrir(vi.fn(async () => Response.json({}, { status })));
    await vi.waitFor(() =>
      expect(janela.document.getElementById('convite-indisponivel').hidden).toBe(false),
    );
    expect(janela.document.getElementById('convite-indisponivel-texto').textContent).toContain(
      'vencido',
    );
    expect(janela.document.getElementById('convite-bancada').hidden).toBe(true);
    expect(janela.sessionStorage.length).toBe(0);
  }
});

it('token malformado não chega ao servidor; limite pede para esperar', async () => {
  const responder = vi.fn();
  const janela = abrir(responder, '#c=curto');
  expect(responder).not.toHaveBeenCalled();
  expect(janela.document.getElementById('convite-indisponivel').hidden).toBe(false);

  const limitada = abrir(vi.fn(async () => Response.json({}, { status: 429 })));
  await vi.waitFor(() =>
    expect(limitada.document.getElementById('convite-indisponivel-texto').textContent).toContain(
      'Espere um minuto',
    ),
  );
});
