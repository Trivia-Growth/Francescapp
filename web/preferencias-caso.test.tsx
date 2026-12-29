// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SinalOperacional } from '../packages/contracts/src/pendencia.js';
import type { RevisaoPlano } from '../packages/contracts/src/revisao-plano.js';
import { type ClienteFFCM, FalhaApi } from './api.js';
import { PreferenciasCaso } from './preferencias-caso.js';

afterEach(cleanup);

const pacienteId = '44000000-0000-4000-8000-000000000047';
const acordo = {
  versao: 2,
  dias_entre_atualizacoes: 9,
  dias_antecedencia_revisao: 4,
  dias_retorno_encaminhamento: 12,
  proxima_revisao_em: '2026-12-18',
};
const sinal: SinalOperacional = {
  paciente_id: pacienteId,
  estado: 'em_dia',
  acordo,
  pendencias: [],
  ultima_atualizacao_em: null,
  perfil_escrita_acordo: true,
};
const revisao: RevisaoPlano = {
  intervalo_dias: 32,
  cadencia_versao: 5,
  revisao_versao: 1,
  ultima_revisao: null,
  proxima_revisao: '2026-12-23',
  estado: 'proxima',
  pode_ajustar: true,
  pode_registrar: true,
};

function preparar() {
  const servico = {
    consultar: vi.fn(async () => sinal),
    acordar: vi.fn(async () => ({ ...sinal, acordo: { ...acordo, versao: 3 } })),
    tratar: vi.fn(),
  };
  const consultarRevisaoPlano = vi.fn(async () => revisao);
  const gravarRevisaoPlano = vi.fn(async () => ({
    ...revisao,
    cadencia_versao: 6,
    intervalo_dias: 40,
  }));
  const api = { consultarRevisaoPlano, gravarRevisaoPlano } as unknown as ClienteFFCM;
  const acessoPerdido = vi.fn();
  const secoes = ['acesso-familia', 'rede'];
  const abrir = () =>
    render(
      <PreferenciasCaso
        {...{ pacienteId, api, servico, acessoPerdido }}
        assinar={() => () => {}}
        lerSecoes={() => secoes}
      />,
    );
  return { abrir, servico, consultarRevisaoPlano, gravarRevisaoPlano, acessoPerdido };
}

it('reúne os valores gravados e salva os dois prazos com versões independentes', async () => {
  const { abrir, servico, gravarRevisaoPlano } = preparar();
  abrir();
  expect(screen.getByRole('heading', { name: 'Preferências do caso' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Acesso da família' }).getAttribute('href')).toBe(
    `#paciente/${pacienteId}/acesso-familia`,
  );
  expect(screen.queryByRole('link', { name: 'Equipe com acesso' })).toBeNull();
  const frequencia = (await screen.findByRole('spinbutton', {
    name: 'Frequência de atualização (dias)',
  })) as HTMLInputElement;
  expect(frequencia.value).toBe('9');
  expect(
    (screen.getByRole('spinbutton', { name: /Antecedência do aviso/ }) as HTMLInputElement).value,
  ).toBe('4');
  expect(
    (screen.getByRole('spinbutton', { name: /Prazo de retorno/ }) as HTMLInputElement).value,
  ).toBe('12');
  expect(screen.queryByText('Registrar revisão')).toBeNull();
  const intervalo = (await screen.findByRole('spinbutton', {
    name: 'Intervalo em dias',
  })) as HTMLInputElement;
  expect(intervalo.value).toBe('32');

  fireEvent.change(frequencia, { target: { value: '15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar periodicidade' }));
  await screen.findByText('Periodicidade atualizada.');
  expect(servico.acordar).toHaveBeenCalledWith(pacienteId, {
    versao_esperada: 2,
    dias_entre_atualizacoes: 15,
    dias_antecedencia_revisao: 4,
    dias_retorno_encaminhamento: 12,
    proxima_revisao_em: '2026-12-18',
  });
  expect(gravarRevisaoPlano).not.toHaveBeenCalled();

  fireEvent.change(intervalo, { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar intervalo' }));
  await screen.findByText('Cadência atualizada.');
  expect(gravarRevisaoPlano).toHaveBeenCalledWith(
    pacienteId,
    { acao: 'ajustar', versao: 5, intervalo_dias: 40 },
    expect.any(AbortSignal),
  );
  expect(servico.acordar).toHaveBeenCalledOnce();
});

it('uma recusa da revisão mantém a periodicidade disponível em leitura', async () => {
  const { abrir, servico, consultarRevisaoPlano, acessoPerdido } = preparar();
  servico.consultar.mockResolvedValue({ ...sinal, perfil_escrita_acordo: false });
  consultarRevisaoPlano.mockRejectedValue(new FalhaApi('sem_permissao', 403));
  abrir();
  expect((await screen.findByText('Atualizar o caso')).nextElementSibling?.textContent).toBe(
    'A cada 9 dias',
  );
  expect(screen.getByText('Avisar sobre a revisão').nextElementSibling?.textContent).toBe(
    '4 dias antes',
  );
  expect(screen.getByText('Cobrar retorno do encaminhamento').nextElementSibling?.textContent).toBe(
    'Em 12 dias',
  );
  expect(screen.getByText('Revisão do caso').nextElementSibling?.textContent).toBe('18/12/2026');
  await screen.findByText('Intervalo indisponível para este caso.');
  expect(screen.queryByRole('spinbutton')).toBeNull();
  expect(acessoPerdido).not.toHaveBeenCalled();
});

it.each([false, true])(
  'com o acordo em leitura, o intervalo segue a permissão do servidor (%s)',
  async (podeAjustar) => {
    const { abrir, servico, consultarRevisaoPlano } = preparar();
    servico.consultar.mockResolvedValue({ ...sinal, perfil_escrita_acordo: false });
    consultarRevisaoPlano.mockResolvedValue({ ...revisao, pode_ajustar: podeAjustar });
    abrir();
    expect((await screen.findByText('Atualizar o caso')).nextElementSibling?.textContent).toBe(
      'A cada 9 dias',
    );
    if (podeAjustar) {
      expect(await screen.findByRole('button', { name: 'Salvar intervalo' })).toBeTruthy();
    } else {
      await screen.findByText('A cada 32 dias.');
      expect(screen.queryByRole('button', { name: 'Salvar intervalo' })).toBeNull();
    }
    expect(screen.queryByRole('button', { name: 'Salvar periodicidade' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar revisão' })).toBeNull();
  },
);

it('um conflito de periodicidade busca a versão nova e retira os valores antigos', async () => {
  const { abrir, servico } = preparar();
  servico.consultar
    .mockResolvedValueOnce(sinal)
    .mockResolvedValue({ ...sinal, acordo: { ...acordo, versao: 6, dias_entre_atualizacoes: 26 } });
  servico.acordar.mockRejectedValueOnce(new FalhaApi('conflito', 409));
  abrir();
  fireEvent.click(await screen.findByRole('button', { name: 'Salvar periodicidade' }));
  await screen.findByText(/A periodicidade mudou em outra sessão/);
  const frequencia = screen.getByRole('spinbutton', {
    name: 'Frequência de atualização (dias)',
  }) as HTMLInputElement;
  expect(frequencia.value).toBe('26');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar periodicidade' }));
  await screen.findByText('Periodicidade atualizada.');
  expect(servico.acordar).toHaveBeenLastCalledWith(
    pacienteId,
    expect.objectContaining({ versao_esperada: 6, dias_entre_atualizacoes: 26 }),
  );
});

it('um conflito na revisão repõe o intervalo vigente sem escrever no acordo', async () => {
  const { abrir, servico, consultarRevisaoPlano, gravarRevisaoPlano } = preparar();
  consultarRevisaoPlano
    .mockResolvedValueOnce(revisao)
    .mockResolvedValue({ ...revisao, cadencia_versao: 7, intervalo_dias: 37 });
  gravarRevisaoPlano.mockRejectedValueOnce(new FalhaApi('conflito_versao', 409));
  abrir();
  fireEvent.change(await screen.findByRole('spinbutton', { name: 'Intervalo em dias' }), {
    target: { value: '50' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar intervalo' }));
  await screen.findByText(/O plano foi atualizado em outra sessão/);
  const intervalo = (await screen.findByRole('spinbutton', {
    name: 'Intervalo em dias',
  })) as HTMLInputElement;
  expect(intervalo.value).toBe('37');
  expect(servico.acordar).not.toHaveBeenCalled();
});

it('uma recusa na gravação apaga o editor de periodicidade e sinaliza perda de acesso', async () => {
  const { abrir, servico, acessoPerdido } = preparar();
  const recusa = new FalhaApi('sem_permissao', 403);
  servico.acordar.mockRejectedValue(recusa);
  abrir();
  fireEvent.click(await screen.findByRole('button', { name: 'Salvar periodicidade' }));
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(recusa));
  expect(screen.queryByRole('spinbutton', { name: /Frequência/ })).toBeNull();
});
