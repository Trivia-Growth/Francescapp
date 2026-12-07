// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { expect, it, vi } from 'vitest';
import { TelaPendenciasCaso } from './pendencias-caso';
import { BarraFiltrosCarteira, SinalCarteira } from './filtros-carteira';
import type { SinalOperacional } from '../packages/contracts/src/pendencia';

function montarPendenciasCaso(
  raiz: HTMLElement,
  pacienteId: ComponentProps<typeof TelaPendenciasCaso>['pacienteId'],
  servico: ComponentProps<typeof TelaPendenciasCaso>['servico'],
  acessoPerdido: ComponentProps<typeof TelaPendenciasCaso>['acessoPerdido'],
  listarResponsaveis: ComponentProps<typeof TelaPendenciasCaso>['listarResponsaveis'] = undefined,
  listarPendenciasEscritas: ComponentProps<
    typeof TelaPendenciasCaso
  >['listarPendenciasEscritas'] = undefined,
) {
  const painel = render(
    createElement(TelaPendenciasCaso, {
      pacienteId,
      servico,
      acessoPerdido,
      listarResponsaveis,
      listarPendenciasEscritas,
    }),
    { container: raiz },
  );
  return () => painel.rerender(null);
}

const PACIENTE = '40000000-0000-4000-8000-000000000001';
const EQUIPE = [
  { usuario_id: '10000000-0000-4000-8000-000000000002', rotulo: 'Pessoa Fictícia', ativo: true },
  { usuario_id: '10000000-0000-4000-8000-000000000003', rotulo: 'Saiu Fictício', ativo: false },
];

const sinal = (ajustes: Partial<SinalOperacional> = {}): SinalOperacional => ({
  paciente_id: PACIENTE,
  estado: 'atencao_operacional',
  acordo: {
    versao: 1,
    dias_entre_atualizacoes: 30,
    dias_antecedencia_revisao: 14,
    dias_retorno_encaminhamento: 21,
    proxima_revisao_em: '2026-12-01',
  },
  ultima_atualizacao_em: '2026-11-01T12:00:00+00:00',
  pendencias: [
    {
      tipo: 'revisao_proxima',
      chave_origem: 'revisao:2026-12-01',
      motivo: 'Revisão acordada para 01/12/2026.',
      desde: '2026-11-17',
      estado: 'aberta',
      atribuido_usuario_id: null,
      tratada_em: null,
    },
  ],
  perfil_escrita_acordo: true,
  ...ajustes,
});

it('resolver grava a tratativa contra a chave de origem e mantém a origem listada', async () => {
  const raiz = document.createElement('div');
  const consultar = vi.fn(async () => sinal());
  const tratar = vi.fn(async () =>
    sinal({
      estado: 'em_dia',
      pendencias: [
        {
          tipo: 'revisao_proxima',
          chave_origem: 'revisao:2026-12-01',
          motivo: 'Revisão acordada para 01/12/2026.',
          desde: '2026-11-17',
          estado: 'resolvida',
          atribuido_usuario_id: null,
          tratada_em: '2026-11-18T10:00:00+00:00',
        },
      ],
    }),
  );
  montarPendenciasCaso(
    raiz,
    PACIENTE,
    { consultar, acordar: vi.fn(), tratar },
    () => {},
    async () => EQUIPE,
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Revisão acordada para 01/12/2026.'));

  const resolver = [...raiz.querySelectorAll('button')].find(
    (botao) => botao.textContent === 'Resolver',
  ) as HTMLButtonElement;
  resolver.click();
  await vi.waitFor(() => expect(tratar).toHaveBeenCalled());
  expect(tratar).toHaveBeenCalledWith(PACIENTE, {
    tipo: 'revisao_proxima',
    chave_origem: 'revisao:2026-12-01',
    acao: 'resolvida',
    atribuido_usuario_id: null,
  });

  // FR-027: resolver não apaga a origem — ela continua visível e pode ser reaberta.
  await vi.waitFor(() => expect(raiz.textContent).toContain('Resolvidas'));
  expect(raiz.textContent).toContain('Revisão acordada para 01/12/2026.');
  expect(
    [...raiz.querySelectorAll('button')].some((botao) => botao.textContent === 'Reabrir'),
  ).toBe(true);
});

it('atribuir só oferece pessoa ativa da equipe e envia o destinatário escolhido', async () => {
  const raiz = document.createElement('div');
  const tratar = vi.fn(async () => sinal());
  montarPendenciasCaso(
    raiz,
    PACIENTE,
    { consultar: async () => sinal(), acordar: vi.fn(), tratar },
    () => {},
    async () => EQUIPE,
  );
  await vi.waitFor(() => expect(raiz.querySelector('select')).not.toBeNull());
  const selecao = raiz.querySelector('select') as HTMLSelectElement;
  expect([...selecao.options].map((opcao) => opcao.value)).toEqual([
    '',
    '10000000-0000-4000-8000-000000000002',
  ]);
  selecao.value = '10000000-0000-4000-8000-000000000002';
  selecao.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(tratar).toHaveBeenCalled());
  expect(tratar.mock.calls[0]?.[1]).toMatchObject({
    acao: 'atribuida',
    atribuido_usuario_id: '10000000-0000-4000-8000-000000000002',
  });
});

it('sem periodicidade acordada o estado é informação insuficiente, nunca "em dia"', async () => {
  const raiz = document.createElement('div');
  montarPendenciasCaso(
    raiz,
    PACIENTE,
    {
      consultar: async () =>
        sinal({ estado: 'informacao_insuficiente', acordo: null, pendencias: [] }),
      acordar: vi.fn(),
      tratar: vi.fn(),
    },
    () => {},
  );
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Frequência de atualização a combinar'),
  );
  expect(raiz.textContent).toContain('Não é avaliação clínica');
  expect(raiz.textContent).not.toContain('Compromissos operacionais em dia');
});

it('quem não pode acordar a periodicidade não recebe o formulário', async () => {
  const raiz = document.createElement('div');
  montarPendenciasCaso(
    raiz,
    PACIENTE,
    {
      consultar: async () => sinal({ perfil_escrita_acordo: false }),
      acordar: vi.fn(),
      tratar: vi.fn(),
    },
    () => {},
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Periodicidade acordada'));
  expect(raiz.querySelector('form')).toBeNull();
});

it('acordar envia a versão vigente e aceita periodicidade em branco', async () => {
  const raiz = document.createElement('div');
  const acordar = vi.fn(async () => sinal());
  montarPendenciasCaso(
    raiz,
    PACIENTE,
    { consultar: async () => sinal(), acordar, tratar: vi.fn() },
    () => {},
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  const formulario = raiz.querySelector('form') as HTMLFormElement;
  (formulario.elements.namedItem('dias_entre_atualizacoes') as HTMLInputElement).value = '';
  formulario.dispatchEvent(new Event('submit', { cancelable: true }));
  await vi.waitFor(() => expect(acordar).toHaveBeenCalled());
  expect(acordar).toHaveBeenCalledWith(PACIENTE, {
    versao_esperada: 1,
    dias_entre_atualizacoes: null,
    dias_antecedencia_revisao: 14,
    dias_retorno_encaminhamento: 21,
    proxima_revisao_em: '2026-12-01',
  });
});

it('a barra de filtros entrega o recorte escolhido e esconde responsável fora do Administrador', () => {
  const raiz = document.createElement('div');
  const aoFiltrar = vi.fn();
  render(
    createElement(BarraFiltrosCarteira, { administrador: true, responsaveis: EQUIPE, aoFiltrar }),
    {
      container: raiz,
    },
  );
  const painel = raiz.querySelector('details') as HTMLDetailsElement;
  const resumo = painel.querySelector('summary') as HTMLElement;
  expect(painel.open).toBe(false);
  expect(resumo.textContent).toBe('Filtrar pessoas');
  const revisao = raiz.querySelector('select[name="revisao"]') as HTMLSelectElement;
  revisao.value = 'vencida';
  revisao.dispatchEvent(new Event('change'));
  expect(aoFiltrar).toHaveBeenCalledWith({ revisao: 'vencida' });
  expect(resumo.textContent).toBe('Filtrar pessoas (1 filtro ativo)');

  const pendencia = raiz.querySelector('select[name="pendencia"]') as HTMLSelectElement;
  pendencia.value = 'abertas';
  pendencia.dispatchEvent(new Event('change'));
  expect(aoFiltrar).toHaveBeenLastCalledWith({ revisao: 'vencida', pendencia: 'abertas' });
  expect(resumo.textContent).toBe('Filtrar pessoas (2 filtros ativos)');

  (
    [...raiz.querySelectorAll('button')].find(
      (botao) => botao.textContent === 'Limpar filtros',
    ) as HTMLButtonElement
  ).click();
  expect(aoFiltrar).toHaveBeenLastCalledWith({});
  expect(aoFiltrar).toHaveBeenCalledTimes(3);
  expect(revisao.value).toBe('');
  expect(pendencia.value).toBe('');
  expect(resumo.textContent).toBe('Filtrar pessoas');

  const outra = document.createElement('div');
  render(createElement(BarraFiltrosCarteira, { administrador: false, aoFiltrar: vi.fn() }), {
    container: outra,
  });
  expect(outra.querySelector('select[name="responsavel"]')).toBeNull();
  expect(outra.querySelector('select[name="situacao"]')).toBeNull();
  expect(outra.querySelector('select[name="revisao"]')).not.toBeNull();
});

it('o selo do sinal sempre carrega motivo e o aviso de que não é leitura clínica', () => {
  const { container } = render(
    createElement(SinalCarteira, {
      sinal: { estado: 'em_dia', motivos: ['Nenhum compromisso operacional em atraso.'] },
    }),
  );
  const selo = container.querySelector<HTMLElement>('[data-estado]');
  if (!selo) throw new Error('Sinal operacional ausente.');
  expect(selo.dataset.estado).toBe('em_dia');
  expect(selo.textContent).toContain('Nenhum compromisso operacional em atraso.');
  expect(selo.textContent).toContain('Não é avaliação clínica');
  expect(selo.title).toContain('Não é avaliação clínica');
});

it('impede envios concorrentes que substituem o painel e libera após falha', async () => {
  const raiz = document.createElement('div');
  let rejeitarTratativa: (erro: Error) => void = () => {};
  let rejeitarAcordo: (erro: Error) => void = () => {};
  const tratar = vi.fn(
    () =>
      new Promise<SinalOperacional>((_, rejeitar) => {
        rejeitarTratativa = rejeitar;
      }),
  );
  const acordar = vi.fn(
    () =>
      new Promise<SinalOperacional>((_, rejeitar) => {
        rejeitarAcordo = rejeitar;
      }),
  );
  montarPendenciasCaso(
    raiz,
    PACIENTE,
    { consultar: async () => sinal(), tratar, acordar },
    () => {},
    async () => EQUIPE,
  );
  await vi.waitFor(() => expect(raiz.querySelector('select')).not.toBeNull());
  const selecao = raiz.querySelector<HTMLSelectElement>('select');
  const resolver = [...raiz.querySelectorAll('button')].find(
    (botao) => botao.textContent === 'Resolver',
  );
  const form = raiz.querySelector<HTMLFormElement>('form');
  const salvar = form?.querySelector<HTMLButtonElement>('button[type=submit]');
  const pessoa = EQUIPE[0];
  if (!selecao || !resolver || !form || !salvar || !pessoa)
    throw new Error('Controles indisponíveis');
  selecao.value = pessoa.usuario_id;
  selecao.dispatchEvent(new Event('change'));
  expect(selecao.disabled).toBe(true);
  expect(resolver.disabled).toBe(true);
  selecao.dispatchEvent(new Event('change'));
  resolver.click();
  expect(tratar).toHaveBeenCalledTimes(1);
  expect(salvar.disabled).toBe(true);
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(acordar).not.toHaveBeenCalled();
  rejeitarTratativa(new Error('Falha fictícia'));
  await vi.waitFor(() => expect(selecao.disabled).toBe(false));
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(acordar).toHaveBeenCalledTimes(1);
  expect(resolver.disabled).toBe(true);
  rejeitarAcordo(new Error('Falha fictícia'));
  await vi.waitFor(() => expect(salvar.disabled).toBe(false));
  expect(resolver.disabled).toBe(false);
  expect(salvar.disabled).toBe(false);
});

it('falha de leitura oferece nova tentativa sem afirmar que não há pendências', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const consultar = vi
    .fn()
    .mockRejectedValueOnce(new Error('Falha fictícia'))
    .mockResolvedValue(sinal());
  const servico = { consultar } as unknown as ComponentProps<typeof TelaPendenciasCaso>['servico'];
  const desmontar = montarPendenciasCaso(raiz, PACIENTE, servico, vi.fn());
  const alerta = await vi.waitFor(() => {
    const no = raiz.querySelector('[role="alert"]');
    expect(no).not.toBeNull();
    return no as HTMLElement;
  });
  expect(alerta.textContent).toContain('Isto não quer dizer que não existam');
  expect(raiz.textContent).not.toContain('Revisão acordada');
  (
    [...alerta.querySelectorAll('button')].find(
      (b) => b.textContent === 'Tentar novamente',
    ) as HTMLElement
  ).click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Revisão acordada para 01/12/2026.'));
  expect(consultar).toHaveBeenCalledTimes(2);
  desmontar();
  raiz.remove();
});
