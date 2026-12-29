// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { within } from '@testing-library/dom';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessionId = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('descarta o sinal retido ao confirmar um salvamento de Saúde cuja resposta se perdeu', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessionId);
  const pagina = (motivo: string) =>
    envelope({
      itens: [
        {
          id,
          nome: 'Pessoa fictícia',
          nome_preferencia: null,
          versao: 1,
          sinal: { estado: 'atencao_operacional', motivos: [motivo] },
        },
      ],
      proximo_cursor: null,
    });
  const registros = [
    {
      id: 'historico-ficticio',
      tipo: 'historico',
      descricao: 'Descrição fictícia',
      origem: 'Origem fictícia',
      natureza: 'documento',
      data: '2026-11-18',
      situacao: 'hipotese',
    },
  ];
  let chave: string | null = null;
  let confirmou = false;
  let responderLista: ((resposta: Response) => void) | undefined;
  vi.stubGlobal('fetch', async (url: URL | string, init: RequestInit) => {
    const caminho = new URL(url, location.origin).pathname;
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessionId,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes')
      return confirmou
        ? new Promise<Response>((resolver) => {
            responderLista = resolver;
          })
        : pagina('Sinal anterior de Saúde');
    if (caminho === `/api/pacientes/${id}/saude`) {
      if (init.method !== 'PATCH') return envelope({ versao: 1, registros });
      const enviada = new Headers(init.headers).get('x-chave-idempotencia');
      if (chave === null) {
        chave = enviada;
        throw new Error('Resposta perdida');
      }
      expect(enviada).toBe(chave);
      confirmou = true;
      return envelope({ versao: 2, registros });
    }
    return new Response(null, { status: 503 });
  });
  await montarCascaParaTeste('#carteira');
  const lista = document.getElementById('lista-view');
  const painel = document.getElementById('ficha-view');
  if (!lista || !painel) throw new Error('Casca indisponível');
  await vi.waitFor(() => expect(lista.textContent).toContain('Sinal anterior de Saúde'));
  within(lista).getByRole('button', { name: 'Abrir ficha de Pessoa fictícia' }).click();
  document.getElementById('ficha-aba-saude')?.click();
  const editar = await within(painel).findByRole(
    'button',
    { name: 'Editar histórico de saúde' },
    { timeout: 4000 },
  );
  editar.click();
  await vi.waitFor(() => expect(painel.querySelector('#saude-salvar')).not.toBeNull());
  painel.querySelector<HTMLButtonElement>('#saude-salvar')?.click();
  await vi.waitFor(() =>
    within(painel).getByRole('button', { name: 'Tentar confirmar salvamento' }).click(),
  );
  await vi.waitFor(() => expect(painel.textContent).toContain('Histórico de saúde salvo.'));
  document.getElementById('ficha-voltar')?.click();
  await vi.waitFor(() => expect(responderLista).toBeDefined());
  expect(lista.textContent).not.toContain('Sinal anterior de Saúde');
  responderLista?.(pagina('Sinal confirmado de Saúde'));
  await vi.waitFor(() => expect(lista.textContent).toContain('Sinal confirmado de Saúde'));
});
