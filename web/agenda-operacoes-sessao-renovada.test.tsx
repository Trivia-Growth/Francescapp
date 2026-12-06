// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Item 32 (R3-4): a recusa por token vencido acontece antes da reserva e do Google. Com a
// sessão renovada, o formulário fica aberto e preenchido, sem virar "resultado incerto".
const id = '10000000-0000-4000-8000-000000000001';
const sessao = {
  session_id: '20000000-0000-4000-8000-000000000001',
  usuario: { id, perfil: 'administrador', ativo: true, versao: 1 },
  capacidades: [],
};
const envelope = (dados: unknown) => Response.json({ dados, request_id: id });

beforeEach(() => {
  sessionStorage.setItem('modo-acesso', 'tecnica');
  sessionStorage.setItem('fluxo-tecnico', 'AAAAAAAAAAAAAAAAAAAAAA');
  sessionStorage.setItem('sessao-tecnica', sessao.session_id);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('escrita recusada e sessão renovada: formulário segue aberto e preenchido', async () => {
  const chamadas: string[] = [];
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit = {}) => {
    const caminho = new URL(String(url), 'https://app.example.test').pathname;
    chamadas.push(`${init.method ?? 'GET'} ${caminho}`);
    if (caminho === '/api/sessao') return envelope(sessao);
    if (caminho === '/api/auth/renovar')
      return envelope({ expira_em: Math.floor(Date.now() / 1000) + 900, renovado: true });
    if (caminho === '/api/agenda/google/operacoes')
      return Response.json(
        { erro: { codigo: 'nao_autenticado', mensagem: 'x', campos: [] }, request_id: id },
        { status: 401 },
      );
    return Response.json({ estado: 'nenhuma' });
  });
  const api = await import('./api.js');
  api.ligarRenovacaoSessao(true);
  const cliente = new api.ClienteFFCM();
  await cliente.consultarSessao();
  const { OperacoesAgenda } = await import('./agenda-operacoes.tsx');
  render(
    <OperacoesAgenda
      cabecalhos={() => new Headers({ 'x-sessao': sessao.session_id })}
      atualizar={() => {}}
      usuarioId={id}
      registrar={() => {}}
      abrirCriacao
    />,
  );
  const inicio = (await screen.findByLabelText('Início')) as HTMLInputElement;
  await vi.waitFor(() => expect(inicio.closest('form')?.hidden).toBe(false));
  const fim = screen.getByLabelText('Fim') as HTMLInputElement;
  fireEvent.change(inicio, { target: { value: '2026-12-10T09:00' } });
  fireEvent.change(fim, { target: { value: '2026-12-10T10:00' } });
  fireEvent.submit(inicio.closest('form') as HTMLFormElement);
  await screen.findByText('Sua sessão foi renovada, envie de novo.');
  expect(inicio.closest('form')?.hidden).toBe(false);
  expect(inicio.value).toBe('2026-12-10T09:00');
  expect(fim.value).toBe('2026-12-10T10:00');
  expect(localStorage.getItem(`ffcm-agenda-operacao-incerta:${id}`)).toBeNull();
  expect(chamadas.filter((c) => c === 'POST /api/agenda/google/operacoes')).toHaveLength(1);
  cliente.limpar();
});
