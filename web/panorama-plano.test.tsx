// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PanoramaPlano } from './panorama-plano.js';
import type { ObjetivoAtual } from './plano-cuidado.js';
import { nomeConta } from './rotulo-exibicao.js';
function meta(
  id: string,
  estado: ObjetivoAtual['objetivo']['estado'],
  dia: string,
  responsavel: string,
  area = 'Rotina',
): ObjetivoAtual {
  return {
    objetivo_id: id,
    versao: 1,
    visibilidade: 'interna',
    objetivo: {
      descricao: `[TESTE] ${id}`,
      area,
      responsavel,
      situacaoInicial: 'Inicial',
      observacaoProgresso: 'Descrição',
      dataRevisao: `2027-01-${dia}`,
      estado,
    },
  };
}

it('mostra marcos por data, sem inventar fase nem confundir acesso com atribuição', async () => {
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

it('filtra só áreas declaradas nesta página e leva o foco ao objetivo datado', async () => {
  const tela = render(
    <>
      <PanoramaPlano
        pacienteId="abc"
        parcial={true}
        perder={vi.fn()}
        api={{ consultarEtapaDaEquipe: vi.fn().mockRejectedValue(new Error()) }}
        itens={[
          meta('Caminhar', 'proposto', '15', 'Lia', 'Funcional (PFI)'),
          meta('Treino funcional', 'proposto', '02', 'Bia', 'Não informado na fonte'),
          meta('Dormir', 'proposto', '03', 'Ana', 'Rotina'),
          meta('Inativo', 'encerrado', '01', 'Outra pessoa', 'Área anterior'),
        ]}
      />
      <article id="objetivo-plano-Caminhar" tabIndex={-1}>
        Detalhes
      </article>
    </>,
  );
  await tela.findByText('Etapa indisponível');
  const filtro = tela.getByRole('combobox', { name: 'Área nesta página' });
  expect(tela.queryByText('Área anterior')).toBeNull();
  fireEvent.change(filtro, { target: { value: 'area:Funcional (PFI)' } });
  const marco = tela.getByRole('button', { name: /Caminhar.*Funcional .*Lia/ });
  expect(tela.queryByText('Treino funcional')).toBeNull();
  const destino = tela.getByText('Detalhes');
  destino.scrollIntoView = vi.fn();
  fireEvent.click(marco);
  expect(document.activeElement).toBe(destino);
  expect(destino.scrollIntoView).toHaveBeenCalled();
  fireEvent.change(filtro, { target: { value: 'area:' } });
  expect(tela.getByRole('button', { name: /Treino funcional.*Sem área informada/ })).toBeTruthy();
  fireEvent.change(filtro, { target: { value: '' } });
  expect(tela.container.querySelectorAll('ol button')).toHaveLength(3);
});

it('destaca os combinados do plano individual só para campos ativos no catálogo', async () => {
  const item = meta('Participar da rotina', 'em andamento', '14', 'Equipe');
  item.objetivo.camposExtras = { acao: 'Orientar a sequência', antigo: 'Valor anterior' };
  const campo = { tipo: 'texto' as const, opcoes: null, ativo: true, versao: 1 };
  const tela = render(
    <PanoramaPlano
      api={{ consultarEtapaDaEquipe: vi.fn().mockRejectedValue(new Error()) }}
      pacienteId="abc"
      perder={vi.fn()}
      parcial={false}
      itens={[item]}
      visao="PFI"
      catalogo={[
        { ...campo, campo_id: 'sem-valor', nome: 'Qual intervenção foi combinada?' },
        { ...campo, campo_id: 'acao', nome: 'Qual intervenção foi combinada?' },
        { ...campo, campo_id: 'ritmo', nome: 'Com que frequência?' },
        { ...campo, campo_id: 'antigo', nome: 'Com que frequência?', ativo: false },
      ]}
    />,
  );
  await tela.findByText('Etapa indisponível');
  expect(tela.getByRole('heading', { name: 'Plano funcional individualizado (PFI)' })).toBeTruthy();
  expect(tela.getByText('Intervenção · Orientar a sequência')).toBeTruthy();
  expect(tela.queryByText('Intervenção · A definir')).toBeNull();
  expect(tela.getByText('Frequência · A definir')).toBeTruthy();
  expect(tela.queryByText(/Valor anterior/)).toBeNull();
});
