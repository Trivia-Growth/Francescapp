// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ComponentProps, createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { PainelPreAnamnese } from '../../web/painel-pre-anamnese.tsx';

const motivo = '[TESTE] Relato somente do link público.';
const id = '10000000-0000-4000-8000-000000000001';
const recebido = '2026-12-14T03:53:00-03:00';

afterEach(cleanup);

it('mostra o mesmo motivo no parágrafo da família e na edição controlada', async () => {
  const link = {
    id,
    recebido_em: recebido,
    emitido_em: recebido,
    expira_em: recebido,
    revogado_em: null,
    destinatario: 'familia' as const,
  };
  const relato = {
    id,
    recebido_em: recebido,
    versao: 1 as const,
    campos_revisados: [],
    relato: {
      informante: { nome: '[TESTE] Informante do link', vinculo: 'familiar' as const },
      respostas: { identificacao: '[TESTE] Pessoa', motivo },
    },
  };
  const operar = vi.fn<ComponentProps<typeof PainelPreAnamnese>['operar']>(async (pedido) =>
    pedido.acao === 'ler' ? relato : { links: [link] },
  );
  render(
    createElement(PainelPreAnamnese, {
      operar,
      acessoPerdido: () => false,
      clinica: {
        versao: 1,
        secoes: [],
        podeRevisar: true,
        emRevisao: () => {},
        aoIncorporar: () => {},
        aoRecarregar: () => {},
      },
    }),
  );
  const painel = within(await screen.findByRole('region', { name: 'Pré-anamnese', exact: true }));
  fireEvent.click(painel.getByRole('button', { name: /^Relato de/ }));
  fireEvent.change(await painel.findByLabelText('Resposta para revisar'), {
    target: { value: 'motivo' },
  });
  const origem = painel.getByText('Família', { exact: true }).parentElement;
  if (!origem) throw new Error('Coluna familiar ausente.');
  const paragrafo = within(origem)
    .getAllByRole('paragraph')
    .filter((elemento) => elemento.textContent === motivo);
  const editar = painel.getByLabelText<HTMLTextAreaElement>('Texto a incorporar');
  expect(paragrafo).toHaveLength(1);
  expect(editar.value).toBe(motivo);
  expect(editar.textContent).toBe(motivo);
  expect(operar.mock.calls.map(([pedido]) => pedido)).toEqual([
    { acao: 'listar' },
    { acao: 'ler', id },
  ]);
});
