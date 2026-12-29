// @vitest-environment jsdom
import { fireEvent, render, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { TelaAnamnese } from './anamnese.js';

it('consulta a versão salva e retoma o texto em edição sem nova consulta', async () => {
  const consultarAnamnese = vi.fn().mockResolvedValue({
    versao: 1,
    secoes: [
      {
        id: 'História',
        camposEsperados: ['Relato', 'Outro'],
        respostas: [
          {
            campo: 'Relato',
            estado: 'informado',
            valor: 'Relato salvo',
            fonte: 'Família',
            data: '2026-01-01',
          },
          { campo: 'Outro', estado: 'pendente' },
        ],
      },
    ],
  });
  const tela = render(
    <TelaAnamnese
      pacienteId="paciente"
      servico={{ consultarAnamnese, salvarAnamnese: vi.fn() }}
      acessoPerdido={vi.fn()}
      alteracaoPendente={vi.fn()}
    />,
  );
  const leitura = await tela.findByRole('region', { name: 'Respostas salvas' });
  expect(leitura.textContent).toContain('Relato salvo');
  expect(leitura.textContent).not.toContain('Outro');
  expect(tela.queryByRole('textbox')).toBeNull();
  fireEvent.click(tela.getByRole('button', { name: 'Editar respostas' }));
  const campo = tela.getByDisplayValue('Relato salvo');
  fireEvent.input(campo, { target: { value: 'Rascunho' } });
  fireEvent.click(tela.getByRole('button', { name: 'Ver respostas salvas' }));
  expect(tela.getByRole('region', { name: 'Respostas salvas' }).textContent).toContain(
    'Relato salvo',
  );
  fireEvent.click(tela.getByRole('button', { name: 'Continuar preenchimento' }));
  expect(tela.getByDisplayValue('Rascunho')).toBe(campo);
  expect(consultarAnamnese).toHaveBeenCalledTimes(1);
});

it('navega sem criar rascunho e abre a seção correta para edição', async () => {
  const alteracaoPendente = vi.fn();
  const resposta = { estado: 'informado', valor: 'Exemplo', fonte: 'Equipe', data: '2026-01-01' };
  const consultarAnamnese = vi.fn().mockResolvedValue({
    versao: 1,
    secoes: [
      {
        id: 'Identificação e contexto',
        camposEsperados: [],
        respostas: [{ ...resposta, campo: 'Demanda' }],
      },
      { id: 'Outra seção', camposEsperados: [], respostas: [{ ...resposta, campo: 'Demanda' }] },
    ],
  });
  const tela = render(
    <TelaAnamnese
      pacienteId="paciente"
      servico={{ consultarAnamnese, salvarAnamnese: vi.fn() }}
      acessoPerdido={vi.fn()}
      alteracaoPendente={alteracaoPendente}
    />,
  );
  const leitura = await tela.findByRole('region', { name: 'Respostas salvas' });
  expect([...leitura.querySelectorAll('dt')].map((no) => no.textContent)).toEqual([
    'O que motivou a busca por acompanhamento neste momento?',
    'Demanda',
  ]);
  expect(leitura.querySelector('details')?.open).toBe(false);
  fireEvent.click(tela.getAllByText('Fontes e datas')[0] as HTMLElement);
  expect(leitura.querySelector('details')?.textContent).toContain('Equipe');
  fireEvent.change(tela.getByRole('combobox', { name: 'Ir para uma seção das respostas salvas' }), {
    target: { value: '1' },
  });
  expect(document.activeElement?.textContent).toBe('Outra seção');
  expect(alteracaoPendente).not.toHaveBeenCalledWith(true);
  fireEvent.click(tela.getByRole('button', { name: 'Editar esta seção · Outra seção' }));
  expect(document.activeElement?.textContent).toBe('Outra seção');
  expect(document.activeElement?.closest('details')?.open).toBe(true);
});

it(
  'abre uma seção por vez pelo índice e permite comparar todas sem alterar respostas',
  { timeout: 15000 },
  async () => {
    const alteracaoPendente = vi.fn();
    const consultarAnamnese = vi.fn().mockResolvedValue({
      versao: 2,
      secoes: ['Contexto', 'Rotina', 'Rede', 'Prioridades'].map((id) => ({
        id,
        camposEsperados: [],
        respostas: [
          {
            campo: 'Relato',
            estado: 'informado',
            valor: `Informação de ${id}`,
            fonte: 'Equipe',
            data: '2026-01-01',
          },
        ],
      })),
    });
    const tela = render(
      <TelaAnamnese
        pacienteId="teste"
        servico={{ consultarAnamnese, salvarAnamnese: vi.fn() }}
        acessoPerdido={vi.fn()}
        alteracaoPendente={alteracaoPendente}
      />,
    );
    const contexto = await tela.findByRole('button', { name: 'Contexto' });
    const rede = tela.getByRole('button', { name: 'Rede' });
    expect(contexto.getAttribute('aria-expanded')).toBe('true');
    expect(rede.getAttribute('aria-expanded')).toBe('false');
    fireEvent.change(
      tela.getByRole('combobox', { name: 'Ir para uma seção das respostas salvas' }),
      {
        target: { value: '2' },
      },
    );
    expect(rede.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.textContent).toBe('Rede');
    fireEvent.click(tela.getByRole('button', { name: 'Abrir todas' }));
    const respostas = within(tela.getByRole('region', { name: 'Respostas salvas' }));
    expect(respostas.getAllByRole('definition')).toHaveLength(4);
    fireEvent.click(tela.getByRole('button', { name: 'Recolher seções' }));
    expect(respostas.queryAllByRole('definition')).toHaveLength(0);
    fireEvent.click(contexto);
    expect(respostas.getAllByRole('definition')).toHaveLength(1);
    expect(consultarAnamnese).toHaveBeenCalledOnce();
    expect(alteracaoPendente).not.toHaveBeenCalledWith(true);
  },
);

it(
  'leva ao plano somente a necessidade salva e bloqueia a saída com rascunho',
  { timeout: 15000 },
  async () => {
    const criar = vi.fn();
    const visiveis = ['plano'];
    const salvarAnamnese = vi.fn();
    const tela = render(
      <TelaAnamnese
        pacienteId="teste"
        caminhosDoCaso={{ assinar: () => () => {}, ler: () => visiveis, abrir: vi.fn() }}
        aoCriarObjetivo={criar}
        servico={{
          consultarAnamnese: vi.fn().mockResolvedValue({
            versao: 1,
            secoes: [
              {
                id: 'Síntese e prioridades',
                camposEsperados: ['Necessidades prioritárias'],
                respostas: [
                  {
                    campo: 'Necessidades prioritárias',
                    estado: 'informado',
                    valor: 'Preparar o lanche',
                    fonte: 'Pessoa',
                    data: '2026-01-01',
                  },
                ],
              },
            ],
          }),
          salvarAnamnese,
        }}
        acessoPerdido={vi.fn()}
        alteracaoPendente={vi.fn()}
      />,
    );
    try {
      const painel = within(tela.container);
      const botao = await painel.findByRole('button', { name: /Criar objetivo a partir/ });
      fireEvent.click(botao);
      expect(criar).toHaveBeenCalledWith('Preparar o lanche');
      fireEvent.click(painel.getByRole('button', { name: 'Editar respostas' }));
      fireEvent.input(painel.getByDisplayValue('Preparar o lanche'), {
        target: { value: 'Mudança local' },
      });
      fireEvent.click(painel.getByRole('button', { name: 'Ver respostas salvas' }));
      const bloqueado = painel.getByRole('button', { name: /Criar objetivo a partir/ });
      expect(bloqueado.hasAttribute('disabled')).toBe(true);
      fireEvent.click(bloqueado);
      expect(criar).toHaveBeenCalledOnce();
      expect(salvarAnamnese).not.toHaveBeenCalled();
    } finally {
      tela.unmount();
    }
  },
);
