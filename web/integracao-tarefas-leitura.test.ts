// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { montarCascaParaTeste } from './teste-casca.js';

const id = '10000000-0000-4000-8000-000000000001';
const sessao = '20000000-0000-4000-8000-000000000001';
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });

afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('abre tarefas somente leitura e reconfirma vínculo e audiência sem consultar a página', async () => {
  document.documentElement.innerHTML = readFileSync('web/index.html', 'utf8');
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao);
  let foraDaPagina = false;
  let leiturasNaRevalidacao = 0;
  let pedidosDaListaNaRevalidacao = 0;
  let vinculos = 0;
  const laterais: string[] = [];
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const caminho = new URL(url, location.origin).pathname;
    if (caminho === '/api/sessao')
      return envelope({
        session_id: sessao,
        usuario: { id, perfil: 'profissional', ativo: true, versao: 1 },
        capacidades: [],
      });
    if (caminho === '/api/pacientes') {
      if (foraDaPagina) pedidosDaListaNaRevalidacao++;
      return envelope({
        itens: foraDaPagina
          ? []
          : [{ id, nome: 'Paciente fictício', nome_preferencia: null, versao: 1 }],
        proximo_cursor: foraDaPagina ? 'outra-pagina' : null,
      });
    }
    if (caminho === `/api/pacientes/${id}/vinculo`) {
      vinculos++;
      return envelope({ paciente_id: id });
    }
    if (caminho === `/api/pacientes/${id}/tarefas`) {
      if (foraDaPagina) leiturasNaRevalidacao++;
      return envelope([
        {
          tarefa_id: id,
          versao: 1,
          ator_usuario_id: id,
          data: '2026-01-01T00:00:00Z',
          tarefa: {
            descricao: 'Ligar para família',
            responsavel: 'Equipe',
            prazo: '2026-12-01',
            prioridade: 'alta',
            estado: 'pendente',
          },
        },
      ]);
    }
    if (foraDaPagina && caminho.startsWith(`/api/pacientes/${id}/`)) laterais.push(caminho);
    throw new Error('Rota inesperada');
  });
  await montarCascaParaTeste('#carteira');
  await vi.waitFor(() => expect(document.querySelector('button[data-paciente-id]')).not.toBeNull());
  document.querySelector<HTMLButtonElement>('button[data-paciente-id]')?.click();
  document.getElementById('ficha-aba-tarefas')?.click();
  const raiz = document.querySelector('[data-secao="tarefas"]');
  await vi.waitFor(() => expect(raiz?.textContent).toContain('Ligar para família'));
  expect(raiz?.textContent).toContain('Criação e edição ainda indisponíveis');
  expect(raiz?.querySelector('form')).toBeNull();
  for (const filtro of ['responsavel', 'prazo', 'estado', 'prioridade']) {
    expect(raiz?.querySelector(`#tarefas-filtro-${filtro}`)).not.toBeNull();
  }

  foraDaPagina = true;
  document.dispatchEvent(new Event('visibilitychange'));
  const pacientes = document.getElementById('patients-view');
  expect(pacientes?.hidden).toBe(true);
  await vi.waitFor(() => expect(pacientes?.hidden).toBe(false));
  expect(leiturasNaRevalidacao).toBe(1);
  expect(vinculos).toBe(1);
  expect(pedidosDaListaNaRevalidacao).toBe(0);
  expect(laterais).toEqual([]);
  expect(raiz?.textContent).toContain('Ligar para família');
});
