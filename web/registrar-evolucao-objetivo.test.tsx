// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  type RegistroDiario,
  registroDiarioSchema,
  type SalvarRegistroDiario,
} from '../packages/contracts/src/diario.js';
import { EvolucoesObjetivos } from './registrar-evolucao-objetivo.js';
import { ProgressoVisao } from './progresso-visao.js';

afterEach(cleanup);

const caso = '30000000-0000-4000-8000-000000000001';
const id = '40000000-0000-4000-8000-000000000001';
const alvo = {
  objetivo_id: id,
  objetivo: {
    descricao: 'Caminhar com apoio',
    situacaoInicial: '3',
    area: 'Rotina',
    responsavel: 'Equipe',
    estado: 'em andamento',
    dataRevisao: '2027-02-01',
    observacaoProgresso: 'minutos · Valor atual informado: 4',
    medida: { resultadoEsperado: '12' },
  },
} as const;
it('registra pelo título, atualiza a medida e recupera o último valor ao reabrir a visão', async () => {
  const salvar = vi.fn(async (_paciente: string, entrada: SalvarRegistroDiario) => {
    const { versao_esperada: _versao, ...resto } = entrada;
    return registroDiarioSchema.parse({
      ...resto,
      diario_registro_id: crypto.randomUUID(),
      registro_id: crypto.randomUUID(),
      autor_usuario_id: id,
      versao: 1,
      criado_em: '2026-12-22T10:00:00Z',
      responde_registro_id: null,
      tarefa_id: null,
      consultas: 0,
    });
  });
  const fonte = {
    obterAreas: async () => [],
    servico: { consultar: vi.fn(async (): Promise<RegistroDiario[]> => []), salvar },
  };
  const montar = () =>
    render(
      <EvolucoesObjetivos pacienteId={caso} fonte={fonte} aoPerderAcesso={vi.fn()}>
        {(abrir, mapa) => (
          <>
            {abrir ? (
              <button type="button" onClick={() => abrir(alvo)}>
                {alvo.objetivo.descricao}
              </button>
            ) : null}
            <ProgressoVisao objetivo={alvo.objetivo} observacao={mapa.get(id)} />
          </>
        )}
      </EvolucoesObjetivos>,
    );
  const primeira = montar();
  fireEvent.click(await screen.findByRole('button', { name: alvo.objetivo.descricao }));
  await screen.findByRole('dialog', { name: 'Registrar evolução' });
  const preencher = (rotulo: RegExp, valor: string) =>
    fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
  await screen.findByLabelText(/Área do atendimento/);
  preencher(/Área do atendimento/, 'Fisioterapia');
  preencher(/Valor observado/, '8');
  preencher(/Medida ou unidade/, 'minutos');
  preencher(/Detalhes da evolução/, 'Caminhou com apoio e fez uma pausa.');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar evolução' }));
  await screen.findByText('Evolução salva no Diário da equipe.');
  expect(salvar).toHaveBeenCalledTimes(1);
  expect(salvar).toHaveBeenCalledWith(
    caso,
    expect.objectContaining({
      audiencia: 'equipe',
      conteudo: expect.objectContaining({
        area: 'Fisioterapia',
        progresso: 'Valor observado: 8\nMedida: minutos',
      }),
    }),
    expect.any(String),
  );
  expect(screen.getByText('8')).toBeTruthy();
  expect(screen.getByText('12')).toBeTruthy();
  expect(document.body.textContent).not.toContain(id);
  primeira.unmount();
  const registro = await salvar.mock.results[0]?.value;
  if (!registro) throw new Error('O Diário não respondeu');
  fonte.servico.consultar.mockResolvedValue([registro]);
  montar();
  await waitFor(() => expect(screen.getByText('8')).toBeTruthy());
  expect(screen.getByText('Caminhou com apoio e fez uma pausa.')).toBeTruthy();
  expect(fonte.servico.consultar).toHaveBeenCalledTimes(2);
});
