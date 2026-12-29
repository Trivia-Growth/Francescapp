// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PublicacaoPlano } from './publicacao-plano.js';
import type { ObjetivoAtual, ServicoPlanoCuidado } from './plano-cuidado.js';
import { confirmar } from './confirmacao.js';
vi.mock('./confirmacao.js', () => ({ confirmar: vi.fn(async () => true) }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function montar(estado: 'disponivel' | 'legado' | 'compartilhado', pode = true) {
  const itens: ObjetivoAtual[] = ['a', 'b', 'c'].map((id) => ({
    registro_id: id,
    objetivo_id: `meta-${id}`,
    versao: 3,
    visibilidade: 'interna',
    objetivo: {
      descricao: `Meta ${id}`,
      area: 'Rotina',
      responsavel: 'Equipe',
      situacaoInicial: 'Inicial',
      observacaoProgresso: 'Teste',
      dataRevisao: '2027-01-20',
      estado: 'proposto',
    },
    aprovacoes: [
      {
        registro_id: id === 'c' ? 'anterior' : id,
        aprovador_usuario_id: 'equipe',
        aprovado_em: '2026-12-29',
      },
    ],
  }));
  const preparar = vi.fn().mockResolvedValue({ estado: 'preparando', pode_publicar: true });
  const publicar = vi.fn().mockResolvedValue(undefined);
  const aprovar = vi.fn(async (registro_id: string) => ({
    registro_id,
    aprovador_usuario_id: 'equipe',
    aprovado_em: '2026-12-29',
  }));
  const atualizar = vi.fn();
  const servico = {
    prepararPrimeiroCompartilhamento: preparar,
    compartilharObjetivo: publicar,
    aprovarObjetivo: aprovar,
  } as unknown as ServicoPlanoCuidado;
  const tela = render(
    <PublicacaoPlano
      pacienteId="caso"
      previa={(i) => i.objetivo.area}
      ocupado={false}
      aoOcupar={vi.fn()}
      aoAtualizar={atualizar}
      descartarAcesso={() => false}
      servico={servico}
      itens={itens}
      primeiroPlano={{ estado, pode_publicar: pode }}
    />,
  );
  const marcar = (nome: RegExp) => fireEvent.click(tela.getByRole('checkbox', { name: nome }));
  const enviar = () =>
    fireEvent.click(tela.getByRole('button', { name: /Publicar para a família/ }));
  return { tela, marcar, enviar, publicar, preparar, aprovar, atualizar };
}
it.each(['disponivel', 'legado', 'compartilhado'] as const)(
  'publica só a seleção confirmada em caso %s',
  async (estado) => {
    const p = montar(estado);
    p.marcar(/Meta b/);
    p.enviar();
    await waitFor(() => expect(p.atualizar).toHaveBeenCalledTimes(1));
    expect(p.preparar).toHaveBeenCalledTimes(estado === 'disponivel' ? 1 : 0);
    expect(p.publicar).toHaveBeenCalledTimes(1);
    expect(p.publicar).toHaveBeenCalledWith('caso', 'meta-b', 3, 'b', expect.any(AbortSignal));
  },
);
it('exige outra aprovação na revisão e separa quem aprova de quem publica', async () => {
  const p = montar('legado', false);
  p.marcar(/Selecionar todas/);
  p.enviar();
  fireEvent.click(p.tela.getByRole('button', { name: /Aprovar selecionadas/ }));
  await waitFor(() => expect(p.aprovar).toHaveBeenCalledWith('c'));
  expect(p.publicar).not.toHaveBeenCalled();
});
it('informa até onde chegou quando falha, sem repetir a primeira meta', async () => {
  const p = montar('compartilhado');
  p.marcar(/Meta a/);
  p.marcar(/Meta b/);
  p.publicar.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error());
  p.enviar();
  await waitFor(() => expect(p.atualizar).toHaveBeenCalledWith(expect.stringContaining('1 de 2')));
  expect(p.publicar).toHaveBeenCalledTimes(2);
});
it('cancelar mantém o plano intocado', async () => {
  vi.mocked(confirmar).mockResolvedValueOnce(false);
  const p = montar('disponivel');
  p.marcar(/Meta b/);
  p.enviar();
  await waitFor(() => expect(confirmar).toHaveBeenCalledTimes(1));
  expect(p.preparar).not.toHaveBeenCalled();
  expect(p.publicar).not.toHaveBeenCalled();
});
