// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { RespostaAnamnese } from '../packages/contracts/src/anamnese.js';
import { secaoRelatoFamiliar } from '../packages/contracts/src/pre-anamnese.js';
import { PainelPreAnamnese, type OperarPreAnamnese } from './painel-pre-anamnese.js';

const id = '41000000-0000-4000-8000-000000000024';
const recebido_em = '2026-12-14T13:32:00Z';
const rotinaDoRelato = '[TESTE] Rotina narrada pela família.';
const fonte = 'Entrevista fictícia';
const data = '2026-12-13';
const funcionalidade = [
  ['Organização', '[TESTE] Organiza a mochila antes da escola.'],
  ['Autonomia', '[TESTE] Prepara o lanche por conta própria.'],
  ['Suporte necessário', '[TESTE] Usa lembretes para sair no horário.'],
] as const;

afterEach(cleanup);

it.each([
  ['informado', 'Com companhia'],
  ['desconhecido', 'Desconhecido'],
  ['nao_se_aplica', 'Não se aplica'],
] as const)(
  'mantém o contexto de Funcionalidade junto de Rotina em estado %s',
  async (estado, valor) => {
    const operar: OperarPreAnamnese = vi.fn(async (pedido) => {
      if (pedido.acao === 'listar')
        return {
          links: [
            {
              id,
              recebido_em,
              emitido_em: recebido_em,
              expira_em: recebido_em,
              revogado_em: null,
              destinatario: 'familia',
            },
          ],
        };
      if (pedido.acao === 'ler') {
        return {
          id,
          recebido_em,
          versao: 1,
          campos_revisados: [],
          relato: {
            informante: { nome: 'Familiar Teste', vinculo: 'familiar' },
            respostas: { identificacao: '[TESTE] Identificação', rotina: rotinaDoRelato },
          },
        };
      }
      throw new Error('Operação inesperada.');
    });
    const orientada: RespostaAnamnese = {
      campo: 'Rotina',
      fonte,
      data,
      pergunta: { versao: 1, tipo: 'unica', opcoes: ['Com companhia', 'Por conta própria'] },
      ...(estado === 'informado' ? { estado, valor, escolhas: [0] } : { estado }),
    };
    render(
      <PainelPreAnamnese
        operar={operar}
        acessoPerdido={() => false}
        clinica={{
          versao: 1,
          podeRevisar: true,
          aoIncorporar: vi.fn(),
          aoRecarregar: vi.fn(),
          emRevisao: vi.fn(),
          secoes: [
            { id: secaoRelatoFamiliar, camposEsperados: [], respostas: [orientada] },
            {
              id: 'Funcionalidade',
              camposEsperados: [],
              respostas: funcionalidade.map(([campo, valor]) => ({
                campo,
                estado: 'informado',
                valor,
                fonte,
                data,
              })),
            },
          ],
        }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Relato de/ }));
    fireEvent.change(await screen.findByLabelText('Resposta para revisar'), {
      target: { value: 'rotina' },
    });

    expect(screen.getByText(rotinaDoRelato, { selector: 'p' })).toBeTruthy();
    expect(screen.getByText('Rotina', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText(valor)).toBeTruthy();
    for (const [campo, texto] of funcionalidade) {
      expect(screen.getByText(campo)).toBeTruthy();
      expect(screen.getByText(texto)).toBeTruthy();
    }
  },
);

it('abre a emissão sob demanda na ficha e mantém visível a falha da consulta inicial', async () => {
  const operar: OperarPreAnamnese = vi
    .fn()
    .mockResolvedValueOnce({ links: [] })
    .mockRejectedValueOnce(new Error('Falha simulada'));
  const painel = <PainelPreAnamnese recolhivel operar={operar} acessoPerdido={() => false} />;
  const tela = render(painel);
  const sumario = await tela.findByText(/Pré-anamnese · 0 relatos/);
  expect(sumario.closest('details')?.open).toBe(false);
  fireEvent.click(sumario);
  expect(tela.getByRole('button', { name: 'Gerar link para a família' })).toBeTruthy();
  expect(operar).toHaveBeenCalledTimes(1);
  tela.unmount();
  render(painel);
  expect(
    (await screen.findByText('Não foi possível consultar os relatos.')).closest('details')?.open,
  ).toBe(true);
});
