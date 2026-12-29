// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ObjetivoAtual } from './plano-cuidado.js';
import { RelatorioPlanoFamilia } from './relatorio-plano-familia.js';
import { TarefaDoObjetivo } from './tarefa-do-objetivo.js';

afterEach(cleanup);

function meta(id: string, publica = false): ObjetivoAtual {
  return {
    objetivo_id: id,
    versao: 1,
    visibilidade: publica ? 'publica' : 'interna',
    objetivo: {
      descricao: id,
      area: 'Rotina',
      responsavel: 'Equipe',
      situacaoInicial: 'Inicial',
      observacaoProgresso: 'Descrição',
      dataRevisao: '2027-01-15',
      estado: 'proposto',
    },
  };
}
const opcoes = { itens: [meta('Privada')], parcial: true, pacienteId: 'abc', perder: vi.fn() };

it('reúne as páginas do Portal e descarta metas internas mesmo se o servidor as devolver', async () => {
  const consultarObjetivos = vi
    .fn()
    .mockResolvedValueOnce({ itens: [meta('Privada')], proximo_cursor: '2' })
    .mockResolvedValueOnce({ itens: [meta('Para a família', true)], proximo_cursor: null });
  render(<RelatorioPlanoFamilia {...opcoes} familia servico={{ consultarObjetivos }} />);
  fireEvent.click(screen.getByText('Relatório do plano'));
  await screen.findByText('Para a família');
  expect(consultarObjetivos).toHaveBeenLastCalledWith('abc', '2', expect.any(AbortSignal));
  expect(screen.queryByText('Privada')).toBeNull();
  expect(screen.queryByText(/Simular/)).toBeNull();
});

it('separa prévia interna e compartilhamento, descarta a prévia ao fechar e rejeita paginação repetida', async () => {
  const consultarObjetivos = vi
    .fn()
    .mockResolvedValueOnce({ itens: opcoes.itens, proximo_cursor: null })
    .mockResolvedValue({ itens: [meta('Visível', true)], proximo_cursor: 'ciclo' });
  render(<RelatorioPlanoFamilia {...opcoes} familia={false} servico={{ consultarObjetivos }} />);
  const abrir = screen.getByText('Relatório para a família');
  fireEvent.click(abrir);
  await screen.findByText(/Nenhum objetivo está visível/);
  expect(screen.queryByText('Privada')).toBeNull();
  fireEvent.click(screen.getByText('Simular com metas internas'));
  expect(screen.getByText('Privada')).toBeTruthy();
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Fechar'));
  fireEvent.click(abrir);
  await screen.findByText(/Não foi possível conferir/);
  expect(screen.queryByText('Privada')).toBeNull();
  expect(screen.queryByText('Visível')).toBeNull();
});

it('abre uma tarefa editável no objetivo, cancela sem criar e permite nova tentativa', async () => {
  const compor = vi.fn(
    async (texto: string, _id: string, _confirmar: () => void, cancelar: () => void) => (
      <button type="button" onClick={cancelar}>
        {texto}
      </button>
    ),
  );
  const aoAlterar = vi.fn();
  render(
    <TarefaDoObjetivo
      registro={meta('Ler em dupla')}
      catalogo={[]}
      compor={compor}
      aoAlterar={aoAlterar}
      bloqueado={false}
    />,
  );
  fireEvent.click(screen.getByText('Criar tarefa deste objetivo'));
  fireEvent.click(await screen.findByText('Objetivo do plano · Ler em dupla'));
  expect(aoAlterar).toHaveBeenLastCalledWith(false);
  fireEvent.click(screen.getByText('Criar tarefa deste objetivo'));
  await screen.findByText('Objetivo do plano · Ler em dupla');
  expect(compor.mock.calls[0]?.[1]).not.toBe(compor.mock.calls[1]?.[1]);
});

it('traduz somente a assinatura binária reconhecida e preserva valores clínicos livres', async () => {
  const assinatura = meta('[TESTE] Combinar o plano', true);
  assinatura.objetivo.situacaoInicial = '0';
  assinatura.objetivo.observacaoProgresso = 'Plano assinado (0 ou 1) · Valor atual informado: 1';
  assinatura.objetivo.medida = { resultadoEsperado: '1' };
  const leitura = meta('Ler em casa', true);
  leitura.objetivo.situacaoInicial = '0';
  leitura.objetivo.observacaoProgresso = 'Dias com leitura · Valor atual na fonte: 1';
  leitura.objetivo.medida = { resultadoEsperado: '1 vez ao dia' };
  const consultarObjetivos = vi
    .fn()
    .mockResolvedValue({ itens: [assinatura, leitura], proximo_cursor: null });
  render(<RelatorioPlanoFamilia {...opcoes} familia servico={{ consultarObjetivos }} />);
  fireEvent.click(screen.getByText('Relatório do plano'));
  await screen.findByText('Combinar o plano');
  expect(screen.getByText('Aguardando assinatura')).toBeTruthy();
  expect(screen.getAllByText('Assinado')).toHaveLength(2);
  expect(screen.getByText('0')).toBeTruthy();
  expect(screen.getByText('1')).toBeTruthy();
  expect(screen.getByText('1 vez ao dia')).toBeTruthy();
  expect(assinatura.objetivo.descricao).toBe('[TESTE] Combinar o plano');
});
