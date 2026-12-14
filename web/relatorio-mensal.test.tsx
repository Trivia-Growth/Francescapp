// @vitest-environment jsdom
// J11: a tela só oferece publicar depois da revisão. A regra que vale é a do banco
// (supabase/tests/relatorio_mensal_familia_local.sql); aqui se prova que a interface não
// induz a publicar um rascunho e que a família sem relatório entende o estado.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ListaRelatorioMensal } from '../packages/contracts/src/relatorio-mensal.js';
import {
  LembretesRelatorioMensal,
  RelatorioMensalEquipe,
  RelatorioMensalFamilia,
} from './relatorio-mensal.js';

const paciente = '44000000-0000-4000-8000-000000000001';
const rascunho: ListaRelatorioMensal = {
  pode_gerar: true,
  competencia_atual: '2026-12-01',
  relatorios: [
    {
      relatorio_id: '55000000-0000-4000-8000-000000000001',
      competencia: '2026-11-01',
      versao: 1,
      estado: 'rascunho',
      origem: 'ia',
      modelo: 'anthropic/claude-opus-5.5',
      itens: 4,
      atualizado_em: '2026-12-05T12:00:00+00:00',
      texto: 'Rascunho fictício.',
    },
  ],
};

afterEach(cleanup);

it('rascunho não oferece publicar; a revisão envia o texto editado', async () => {
  const gravar = vi.fn(async () => ({}));
  render(
    createElement(RelatorioMensalEquipe, {
      pacienteId: paciente,
      servico: { listar: async () => rascunho, gravar },
    }),
  );
  const campo = await screen.findByLabelText(
    'Texto do relatório de novembro de 2026',
    {},
    { timeout: 5000 },
  );
  expect(screen.queryByRole('button', { name: /Publicar para a família/ })).toBeNull();
  expect(screen.getByText(/escrito por IA a partir de 4 itens publicados/)).toBeTruthy();
  // O campo aparece antes do efeito que copia o texto da versão vigente; sob carga, editar antes
  // disso deixava o efeito sobrescrever a edição com o rascunho.
  await waitFor(() => expect((campo as HTMLTextAreaElement).value).toBe('Rascunho fictício.'), {
    timeout: 5000,
  });
  fireEvent.change(campo, { target: { value: 'Texto revisado pela case manager.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Marcar como revisado' }));
  await waitFor(() => expect(gravar).toHaveBeenCalledOnce(), { timeout: 5000 });
  expect(gravar.mock.calls[0]?.[1]).toEqual({
    acao: 'revisar',
    competencia: '2026-11-01',
    versao: 1,
    texto: 'Texto revisado pela case manager.',
  });
});

// 14/12/2026 (#366): a Administradora gera, revisa e publica porque o servidor devolve
// `pode_gerar = true` para quem gere o caso (CM responsável ou Administradora, `cadastro.gere_caso`).
// A tela não decide pelo perfil: com `pode_gerar = false` nenhuma ação de gravação aparece.
it('sem pode_gerar do servidor, a tela só mostra o texto, sem gerar, revisar nem publicar', async () => {
  const gravar = vi.fn(async () => ({}));
  render(
    createElement(RelatorioMensalEquipe, {
      pacienteId: paciente,
      servico: { listar: async () => ({ ...rascunho, pode_gerar: false }), gravar },
    }),
  );
  expect(await screen.findByText('Rascunho fictício.', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.queryByLabelText('Texto do relatório de novembro de 2026')).toBeNull();
  for (const nome of [/Gerar/, /Marcar como revisado/, /Salvar revisão/, /Publicar para a família/])
    expect(screen.queryByRole('button', { name: nome })).toBeNull();
  expect(gravar).not.toHaveBeenCalled();
});

it('perfil sem CM vê a explicação, e a família sem relatório vê o estado vazio', async () => {
  const { FalhaApi } = await import('./api.js');
  render(
    createElement(RelatorioMensalEquipe, {
      pacienteId: paciente,
      servico: {
        listar: async () => {
          throw new FalhaApi('sem_permissao', 403);
        },
        gravar: vi.fn(),
      },
    }),
  );
  expect(await screen.findByText('Relatório disponível para o case manager do caso')).toBeTruthy();
  cleanup();
  render(
    createElement(RelatorioMensalFamilia, {
      pacienteId: paciente,
      servico: { listar: async () => [] },
    }),
  );
  expect(await screen.findByText('Ainda não há relatório publicado')).toBeTruthy();
});

it('lembrete do início do mês gera o rascunho com um clique e abre a Ficha', async () => {
  const gravar = vi.fn(async () => ({}));
  const navegar = vi.fn();
  render(
    createElement(LembretesRelatorioMensal, {
      navegar,
      servico: {
        lembretes: async () => [
          {
            paciente_id: paciente,
            nome: 'Gabriel Fictício',
            competencia: '2026-11-01',
            estado: null,
          },
        ],
        gravar,
      },
    }),
  );
  expect(await screen.findByText(/Relatório de novembro de 2026 pronto para gerar/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Gerar o relatório de novembro de 2026/ }));
  await waitFor(() =>
    expect(navegar).toHaveBeenCalledWith(`#paciente/${paciente}/relatorio-mensal`),
  );
  expect(gravar.mock.calls[0]?.[1]).toEqual({
    acao: 'gerar',
    competencia: '2026-11-01',
    versao: 0,
  });
});
