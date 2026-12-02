// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const casoId = '10000000-0000-4000-8000-00000000000d';
const sessaoProfissional = '20000000-0000-4000-8000-00000000000d';
const sessaoAdministrador = '20000000-0000-4000-8000-00000000000e';
const envelope = (dados: unknown) => Response.json({ dados, request_id: casoId });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
  window.history.replaceState(null, '', '/');
});

/* Revisão de segurança do #136 (B1): a leitura antecipada que a tela não adotou (aqui, a
 * disponibilidade da edição, que o Profissional não usa) fica até 15 s esperando adoção. Sair
 * dentro dessa janela apaga o que sobrou: a conta que entra em seguida faz as próprias
 * consultas, nada é herdado da anterior. */
it('saída dentro da janela de adoção descarta as leituras antecipadas da conta anterior', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  window.history.replaceState(null, '', `/#paciente/${casoId}/visao`);
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessaoProfissional);
  let atual = {
    session_id: sessaoProfissional,
    usuario: {
      id: '30000000-0000-4000-8000-00000000000d',
      perfil: 'profissional',
      ativo: true,
      versao: 1,
    },
    capacidades: [] as string[],
  };
  const disponibilidades: (string | null)[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    if (url.pathname === '/api/sessao' || url.pathname === '/api/auth/tecnica')
      return envelope(atual);
    if (url.pathname === '/api/sessao/sair')
      return envelope({ encerrada_localmente: true, pendencia_externa: false });
    if (url.pathname === '/api/pacientes/edicao/disponibilidade') {
      disponibilidades.push(new Headers(init.headers).get('x-sessao'));
      return envelope({ disponivel: true });
    }
    if (url.pathname === '/api/pacientes')
      return envelope({
        itens: [{ id: casoId, nome: 'Pessoa Fictícia', nome_preferencia: null, versao: 1 }],
        proximo_cursor: null,
      });
    return new Response(null, { status: 404 });
  });
  await montarCascaParaTeste();
  const elemento = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  await vi.waitFor(() => expect(elemento('patients-view').hidden).toBe(false));
  // Saiu com a leitura antecipada da conta anterior ainda não adotada.
  expect(disponibilidades).toEqual([sessaoProfissional]);
  elemento('logout').click();
  await vi.waitFor(() => expect(elemento('login-view').hidden).toBe(false));
  atual = {
    session_id: sessaoAdministrador,
    usuario: {
      id: '30000000-0000-4000-8000-00000000000e',
      perfil: 'administrador',
      ativo: true,
      versao: 1,
    },
    capacidades: ['administrar_cadastro', 'consultar_carteira_integral'],
  };
  await vi.waitFor(() =>
    expect(elemento<HTMLFieldSetElement>('login-fields').disabled).toBe(false),
  );
  elemento<HTMLInputElement>('email').value = 'tecnica@example.test';
  elemento<HTMLInputElement>('password').value = 'senha-ficticia';
  elemento('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(elemento('home-view').hidden).toBe(false));
  expect(disponibilidades).toEqual([sessaoProfissional]);
  window.history.pushState(null, '', '#carteira');
  window.dispatchEvent(new PopStateEvent('popstate'));
  // O Administrador consulta a própria disponibilidade, com a própria sessão.
  await vi.waitFor(() =>
    expect(disponibilidades).toEqual([sessaoProfissional, sessaoAdministrador]),
  );
});
