import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
  confirmarAbaDaDisputa,
  criarContexto,
  trocarSessao,
} from './cadastro-relato-portal-abas.mjs';

const origem = 'https://fixture.invalid';
const titular = '11111111-0000-4000-8000-000000000001';
const idCaso = '11111111-0000-4000-8000-000000000002';
const sidAtual = '11111111-0000-4000-8000-000000000003';
const sessao = `${origem}/api/familiar/sessao`;
const ficha = `${origem}/api/familiar/pacientes/${idCaso}/cadastro-relato`;

function credencial(sid, fluxo) {
  return { sid, fluxo, modo: 'familiar', cookies: [{ name: `ffcm-auth-${fluxo}`, value: sid }] };
}

const antiga = credencial('11111111-0000-4000-8000-000000000004', 'fluxo-antigo');
const atual = credencial(sidAtual, 'fluxo-atual');

function navegadorInerte() {
  return {
    async newContext() {
      let cookies = [];
      let init;
      return {
        route: async () => {},
        setDefaultTimeout() {},
        addCookies: async (novos) => {
          cookies = novos;
        },
        clearCookies: async () => {
          cookies = [];
        },
        addInitScript: async (...script) => {
          init = script;
        },
        async newPage() {
          const valores = new Map();
          const executar = (fn, arg) => {
            vi.stubGlobal('sessionStorage', {
              getItem: (chave) => valores.get(chave),
              setItem: (chave, valor) => valores.set(chave, valor),
            });
            try {
              fn(arg);
            } finally {
              vi.unstubAllGlobals();
            }
          };
          const ler = () => {
            const fluxo = valores.get('fluxo-familiar');
            const sid = valores.get('sessao-familiar');
            return {
              fluxo,
              sid,
              cookieConfere: cookies.some(
                ({ name, value }) => name === `ffcm-auth-${fluxo}` && value === sid,
              ),
            };
          };
          return {
            evaluate: async (...args) => executar(...args),
            reload: async () => {
              executar(...init);
              return ler();
            },
          };
        },
      };
    },
  };
}

function redeInerte() {
  const pagina = new EventEmitter();
  pagina.waitForResponse = (predicado) =>
    new Promise((resolver) => {
      const observar = (evento) => {
        if (!predicado(evento)) return;
        pagina.off('response', observar);
        resolver(evento);
      };
      pagina.on('response', observar);
    });
  const solicitar = (url, headers = {}, metodo = 'GET') => {
    const pedido = { url: () => url, method: () => metodo, headers: () => headers };
    pagina.emit('request', pedido);
    return pedido;
  };
  const responder = (pedido, status, dados) =>
    pagina.emit('response', {
      request: () => pedido,
      status: () => status,
      json: async () => ({ dados, request_id: '11111111-0000-4000-8000-000000000010' }),
    });
  const registrar = vi.fn();
  const dadosSessao = {
    session_id: sidAtual,
    usuario: { id: titular, perfil: 'familia', ativo: true, versao: 1 },
    capacidades: [],
  };
  const iniciar = (opcoes = {}) =>
    confirmarAbaDaDisputa(pagina, {
      origem,
      idCaso,
      titular,
      credencial: atual,
      registrar,
      abrirFicha: async () =>
        responder(solicitar(sessao, { 'x-fluxo': atual.fluxo }), 200, dadosSessao),
      abrirRelato: async () =>
        responder(solicitar(ficha, { 'x-fluxo': atual.fluxo, 'x-sessao': atual.sid }), 200, {
          estado: 'inicial',
          paciente_id: idCaso,
        }),
      ...opcoes,
    });
  return { iniciar, solicitar, responder, registrar, pagina, dadosSessao };
}

describe('abas da disputa Chromium 2A', () => {
  it('reproduz o init antigo na nova aba compartilhada e inicializa o contexto isolado com a sessão vigente', async () => {
    const navegador = navegadorInerte();
    const original = await criarContexto(navegador, origem, 1440, antiga);
    const pagina = await original.newPage();
    await pagina.reload();
    await trocarSessao(original, pagina, atual);
    const abaAntiga = await original.newPage();
    expect(await abaAntiga.reload()).toEqual({
      fluxo: antiga.fluxo,
      sid: antiga.sid,
      cookieConfere: false,
    });

    const isolado = await criarContexto(navegador, origem, 1440, atual);
    const abaDisputa = await isolado.newPage();
    const esperado = { fluxo: atual.fluxo, sid: atual.sid, cookieConfere: true };
    expect(await abaDisputa.reload()).toEqual(esperado);
    expect(await pagina.reload()).toEqual(esperado);
  });

  it('autoriza a disputa somente após a confirmação da sessão e do GET protegido', async () => {
    const d = redeInerte();
    await expect(d.iniciar()).resolves.toBeUndefined();
    expect(d.registrar).toHaveBeenCalledExactlyOnceWith('OK', {
      status_sessao: 200,
      status_ficha: 200,
      perfil_confere: true,
      titular_confere: true,
      sessao_confere: true,
      ficha_visivel: true,
    });
    expect(d.pagina.listenerCount('request')).toBe(0);
  });

  it('mantém o primeiro GET recusado mesmo quando uma requisição posterior termina antes', async () => {
    const d = redeInerte();
    await expect(
      d.iniciar({
        abrirFicha: async () => {
          const primeiro = d.solicitar(sessao, { 'x-fluxo': antiga.fluxo });
          d.responder(d.solicitar(sessao, { 'x-fluxo': atual.fluxo }), 200, d.dadosSessao);
          d.responder(primeiro, 401, { erroBruto: '[TESTE] fora da evidência' });
        },
      }),
    ).rejects.toThrow('A aba não confirmou a sessão e a ficha antes da disputa.');
    expect(d.registrar).toHaveBeenCalledExactlyOnceWith('FALHOU', {
      status_sessao: 401,
      status_ficha: 200,
      perfil_confere: false,
      titular_confere: false,
      sessao_confere: false,
      ficha_visivel: true,
    });
  });

  it('recusa o GET protegido com cabeçalhos da sessão antiga mesmo se a sessão e a tela responderem', async () => {
    const d = redeInerte();
    await expect(
      d.iniciar({
        abrirRelato: async () =>
          d.responder(
            d.solicitar(ficha, { 'x-fluxo': antiga.fluxo, 'x-sessao': antiga.sid }),
            200,
            {
              estado: 'inicial',
              paciente_id: idCaso,
            },
          ),
      }),
    ).rejects.toThrow('A aba não confirmou a sessão e a ficha antes da disputa.');
    expect(d.registrar).toHaveBeenCalledExactlyOnceWith('FALHOU', {
      status_sessao: 200,
      status_ficha: 200,
      perfil_confere: true,
      titular_confere: true,
      sessao_confere: false,
      ficha_visivel: true,
    });
  });

  it('recusa um GET protegido negado mesmo com titular correto', async () => {
    const d = redeInerte();
    await expect(
      d.iniciar({
        abrirRelato: async () =>
          d.responder(
            d.solicitar(ficha, { 'x-fluxo': atual.fluxo, 'x-sessao': atual.sid }),
            403,
            {},
          ),
      }),
    ).rejects.toThrow('A aba não confirmou a sessão e a ficha antes da disputa.');
    expect(d.registrar).toHaveBeenCalledExactlyOnceWith('FALHOU', {
      status_sessao: 200,
      status_ficha: 403,
      perfil_confere: true,
      titular_confere: true,
      sessao_confere: false,
      ficha_visivel: true,
    });
  });
});
