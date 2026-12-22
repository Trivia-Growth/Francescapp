import { readFileSync } from 'node:fs';
import { runInContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { afterEach, expect, it, vi } from 'vitest';

const pasta = new URL('./public/convite-familiar/', import.meta.url);
const documento = readFileSync(new URL('index.html', pasta), 'utf8');
const tela = readFileSync(new URL('tela.js', pasta), 'utf8');
const origem = 'http://localhost';
const caso = '40000000-0000-4000-8000-000000000059';
const anterior = { modo: 'nova', convite_id: 'convite-ficticio' };
const reenvio = { ...anterior, selo: 'segunda-tentativa-ficticia' };
const abas = [];

function fragmento(prova) {
  return `#${new URLSearchParams({ prova: JSON.stringify(prova) })}`;
}

function abrirAba(prova, responder, endereco = origem) {
  const aba = new JSDOM(documento, {
    url: `${endereco}/convite-familiar/${fragmento(prova)}`,
    runScripts: 'outside-only',
  });
  abas.push(aba);
  const janela = aba.window;
  janela.fetch = responder;
  runInContext(tela, aba.getInternalVMContext());
  return janela;
}

function confirmar(janela) {
  janela.document.getElementById('convite-senha').value = 'senha-ficticia-59';
  janela.document
    .getElementById('confirmar-convite')
    .dispatchEvent(new janela.Event('submit', { bubbles: true, cancelable: true }));
}

async function abrirNaMesmaAba(janela, prova) {
  const mudanca = new Promise((resolve) =>
    janela.addEventListener('hashchange', resolve, { once: true }),
  );
  janela.location.hash = fragmento(prova);
  await mudanca;
}

const senhaDefinida = () =>
  Response.json({ dados: { paciente_id: caso, entrada: 'familiar', senha_definida: true } });

afterEach(() => {
  for (const aba of abas.splice(0)) aba.window.close();
});

it('abre o convite reenviado em outra aba e retoma na mesma aba após a recusa anterior', async () => {
  const responder = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockImplementation(async () => senhaDefinida());
  const janela = abrirAba(anterior, responder);
  confirmar(janela);
  const retorno = janela.document.getElementById('convite-retorno');
  await vi.waitFor(() => expect(retorno.textContent).toContain('peça um novo convite'));

  const nova = abrirAba(reenvio, vi.fn());
  expect(nova.location.hash).toBe('');
  expect(nova.document.getElementById('confirmar-convite').hidden).toBe(false);

  await abrirNaMesmaAba(janela, reenvio);
  expect(janela.location.hash).toBe('');
  expect(janela.document.getElementById('confirmar-convite').hidden).toBe(false);
  confirmar(janela);
  await vi.waitFor(() => expect(retorno.textContent).toContain('Senha definida'));
  expect(responder).toHaveBeenCalledTimes(2);
  expect(JSON.parse(responder.mock.calls[1][1].body).prova).toEqual(reenvio);
});

it('invalida a resposta anterior quando a pessoa abre outro convite na mesma aba', async () => {
  let concluirAnterior;
  const atrasada = new Promise((resolve) => {
    concluirAnterior = resolve;
  });
  const responder = vi.fn().mockReturnValue(atrasada);
  const janela = abrirAba(anterior, responder);
  confirmar(janela);
  const sinalAnterior = responder.mock.calls[0][1].signal;

  const contaConfirmada = { modo: 'existente', entrada: 'interno', convite_id: 'outro-ficticio' };
  await abrirNaMesmaAba(janela, contaConfirmada);
  expect(janela.location.hash).toBe('');
  expect(sinalAnterior.aborted).toBe(true);
  concluirAnterior(senhaDefinida());
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(janela.document.getElementById('convite-retorno').textContent).toContain('com seu e-mail');
  expect(janela.sessionStorage.getItem('convite-familiar-destino')).toBeNull();
  expect(JSON.parse(janela.sessionStorage.getItem('convite-familiar-prova'))).toEqual(
    contaConfirmada,
  );
});

it('limpa fragmentos no caminho publicado e mantém o acesso fechado', async () => {
  const responder = vi.fn();
  const janela = abrirAba(anterior, responder, 'https://ffcmapp.example.test');
  expect(janela.location.hash).toBe('');
  await abrirNaMesmaAba(janela, reenvio);
  expect(janela.location.hash).toBe('');
  expect(janela.document.getElementById('convite-bancada').hidden).toBe(true);
  expect(janela.sessionStorage.getItem('convite-familiar-prova')).toBeNull();
  expect(responder).not.toHaveBeenCalled();
});
