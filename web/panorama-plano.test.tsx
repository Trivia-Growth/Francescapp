// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PanoramaPlano } from './panorama-plano.js';
import type { ObjetivoAtual } from './plano-cuidado.js';
import { nomeConta } from './rotulo-exibicao.js';
it('mostra marcos por data, sem inventar fase nem confundir acesso com atribuição', async () => {
  const meta = (
    id: string,
    estado: ObjetivoAtual['objetivo']['estado'],
    dia: string,
    responsavel: string,
  ): ObjetivoAtual => ({
    objetivo_id: id,
    versao: 1,
    visibilidade: 'interna',
    objetivo: {
      descricao: `[TESTE] ${id}`,
      area: 'Rotina',
      responsavel,
      situacaoInicial: 'Inicial',
      observacaoProgresso: 'Descrição',
      dataRevisao: `2027-01-${dia}`,
      estado,
    },
  });
  const tela = render(
    <PanoramaPlano
      pacienteId="abc"
      parcial={true}
      perder={vi.fn()}
      api={{
        consultarEtapaDaEquipe: vi.fn(async () => ({
          etapa: null,
          versao: 0,
          motivos_atencao: [],
          pode_alterar: false,
        })),
      }}
      itens={[
        meta('Posterior', 'proposto', '15', 'Não informado na fonte'),
        meta('Primeiro', 'atingido', '02', '[TESTE] Lia'),
        meta('Inativo', 'encerrado', '01', 'Outra pessoa'),
      ]}
    />,
  );
  await tela.findByText('Etapa a definir');
  expect(tela.getByText('Lia')).toBeTruthy();
  expect(tela.getByText('1 objetivo sem responsável definido')).toBeTruthy();
  expect(tela.queryByRole('link')).toBeNull();
  expect(tela.getAllByRole('button').map((el) => el.querySelector('strong')?.textContent)).toEqual([
    'Primeiro',
    'Posterior',
  ]);
});
it('distingue contas de mesmo nome na atribuição sem alterar os nomes originais', () => {
  const a = { id: 'abc123', nome: '[Teste] Ana' };
  const b = { id: 'abc456', nome: 'Ana' };
  expect(nomeConta(a, [a, b])).not.toEqual(nomeConta(b, [a, b]));
  expect(nomeConta(a, [a])).toBe('Ana');
  expect(a.nome).toBe('[Teste] Ana');
});
