// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { RegistroDiario } from '../packages/contracts/src/diario.ts';
import { TelaDiario } from './diario.js';
import { EvolucoesPeriodo } from './evolucoes-periodo.js';

afterEach(cleanup);

function evolucao(id: string, data: string, atividade: string): RegistroDiario {
  return {
    diario_registro_id: id,
    registro_id: id,
    tipo: 'evolucao_profissional',
    versao: 1,
    autor_usuario_id: 'profissional',
    estado: 'publicado',
    audiencia: 'equipe',
    atencao: false,
    retorno_solicitado: false,
    origem_conteudo: 'texto',
    responde_registro_id: null,
    tarefa_id: null,
    criado_em: '2025-01-10T01:00:00Z',
    consultas: 0,
    conteudo: { data, area: 'Fisioterapia', atividade },
  };
}

async function abrir() {
  fireEvent.click(await screen.findByText('Evoluções por período'));
  return within(await screen.findByRole('region', { name: 'Síntese interna das evoluções' }));
}

it('usa as datas civis inclusivas, a versão vigente e os campos registrados sem concluir pela equipe', async () => {
  const anterior = evolucao('corrigida', '2024-12-30', 'Descrição antiga');
  const vigente = {
    ...anterior,
    registro_id: 'nova',
    estado: 'retificado' as const,
    justificativa: 'Correção de registro',
    versao: 2,
    origem_conteudo: 'audio_transcrito' as const,
    conteudo: {
      ...anterior.conteudo,
      atividade: 'Revisão da atividade',
      objetivoRelacionado: 'Usar o corrimão',
      progresso: 'Percorreu dois degraus',
      orientacao: 'Apoiar o braço',
      observacoesCompartilhaveis: 'Fez duas pausas',
      proximoPasso: 'Rever o apoio',
    },
  };
  const abrirRegistro = vi.fn();
  render(
    <EvolucoesPeriodo
      registros={[
        evolucao('domingo', '2025-01-05', 'Último dia'),
        vigente,
        anterior,
        evolucao('anterior', '2024-12-29', 'Fora da semana'),
      ]}
      abrirRegistro={abrirRegistro}
    />,
  );
  const tela = await abrir();
  expect(tela.getByText('30/12/2024 a 05/01/2025 · 2 evoluções')).toBeTruthy();
  const itens = tela.getAllByRole('listitem');
  expect(itens[0]?.textContent).toContain('Revisão da atividade');
  expect(itens[1]?.textContent).toContain('Último dia');
  expect(tela.getByText(/Retificada · Versão 2 · Áudio transcrito/)).toBeTruthy();
  for (const trecho of [
    'Usar o corrimão',
    'Percorreu dois degraus',
    'Apoiar o braço',
    'Fez duas pausas',
    'Rever o apoio',
  ])
    expect(tela.getByText(trecho)).toBeTruthy();
  expect(tela.queryByText(/Descrição antiga|Fora da semana|Dificuldades/)).toBeNull();
  fireEvent.click(
    tela.getAllByRole('button', { name: 'Ver registro no Diário' })[0] as HTMLElement,
  );
  expect(abrirRegistro).toHaveBeenCalledWith('corrigida');
  fireEvent.click(tela.getByRole('button', { name: 'Mês' }));
  expect(tela.getByText('01/01/2025 a 31/01/2025 · 1 evolução')).toBeTruthy();
  expect(tela.queryByText('Revisão da atividade')).toBeNull();
});

it('exclui rascunhos, relatos, contatos e entradas inválidas e trata datas incompletas e fevereiro bissexto', async () => {
  const base = evolucao('base', '2024-02-29', 'Sessão válida');
  const contato = evolucao('contato', '2024-02-29', 'Assunto privado');
  render(
    <EvolucoesPeriodo
      registros={[
        base,
        { ...evolucao('rascunho', '2024-02-29', 'Rascunho privado'), estado: 'rascunho' },
        { ...evolucao('relato', '2024-02-29', 'Relato privado'), tipo: 'relato_familiar' },
        {
          ...contato,
          conteudo: {
            ...contato.conteudo,
            area: 'Coordenação do caso',
            contatoCoordenacao: {
              quando: '2024-02-29T14:00:00Z',
              comQuem: 'Pessoa fictícia',
              meio: 'ligacao',
            },
          },
        },
        evolucao('invalida', '2024-02-30', 'Inválida'),
        evolucao('inicio', '2024-02-01', 'Primeiro dia'),
      ]}
      abrirRegistro={vi.fn()}
    />,
  );
  const tela = await abrir();
  fireEvent.click(tela.getByRole('button', { name: 'Mês' }));
  expect(tela.getByText('01/02/2024 a 29/02/2024 · 2 evoluções')).toBeTruthy();
  expect(tela.getByText('Sessão válida')).toBeTruthy();
  expect(tela.queryByText(/privad|Inválida/)).toBeNull();
  const data = tela.getByRole('textbox', { name: 'Data de referência' });
  fireEvent.change(data, { target: { value: '31022024' } });
  expect(tela.getByText(/Informe uma data válida/)).toBeTruthy();
  expect(tela.queryByText('Sessão válida')).toBeNull();
  fireEvent.change(data, { target: { value: '01032024' } });
  expect(tela.getByText('01/03/2024 a 31/03/2024 · 0 evoluções')).toBeTruthy();
  expect(tela.getByText(/Nenhuma evolução publicada/)).toBeTruthy();
});

it('mantém a consulta fora do Portal e da leitura retida e consulta só o Diário original', async () => {
  const dados = [evolucao('fonte', '2024-02-03', 'Atendimento de teste')];
  const consultar = vi.fn(async () => dados);
  const salvar = vi.fn();
  const props = {
    pacienteId: 'caso',
    usuarioId: 'profissional',
    servico: { consultar, salvar },
    obterAreas: () => [],
    acessoPerdido: vi.fn(),
    alteracaoPendente: vi.fn(),
  };
  const familia = render(<TelaDiario {...props} ehFamilia />);
  await screen.findByText('Atendimento de teste');
  expect(screen.queryByText('Evoluções por período')).toBeNull();
  familia.unmount();
  consultar.mockClear();
  render(<TelaDiario {...props} ehFamilia={false} retidos={dados} />);
  expect(screen.queryByText('Evoluções por período')).toBeNull();
  const tela = await abrir();
  fireEvent.click(tela.getByRole('button', { name: 'Mês' }));
  fireEvent.click(tela.getByRole('button', { name: 'Ver registro no Diário' }));
  expect(document.activeElement?.id).toBe('diario-registro-fonte');
  expect(consultar).toHaveBeenCalledOnce();
  expect(salvar).not.toHaveBeenCalled();
});
