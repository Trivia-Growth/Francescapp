// @vitest-environment jsdom
import { fireEvent, render, within } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { expect, it, onTestFinished, vi } from 'vitest';
import type { RegistroDiario } from '../packages/contracts/src/diario.ts';
import { responderConfirmacoes } from './confirmacao-prova.js';
import { TelaDiario, type ServicoDiarioTela } from './diario.js';
import { FalhaApi } from './api.js';

function montarDiario(
  raiz: HTMLElement,
  pacienteId: ComponentProps<typeof TelaDiario>['pacienteId'],
  usuarioId: ComponentProps<typeof TelaDiario>['usuarioId'],
  servico: ComponentProps<typeof TelaDiario>['servico'],
  obterAreas: ComponentProps<typeof TelaDiario>['obterAreas'],
  acessoPerdido: ComponentProps<typeof TelaDiario>['acessoPerdido'],
  alteracaoPendente: ComponentProps<typeof TelaDiario>['alteracaoPendente'] = () => {},
  converterEmTarefa: ComponentProps<typeof TelaDiario>['converterEmTarefa'] = undefined,
  audio: ComponentProps<typeof TelaDiario>['audio'] = undefined,
  ehFamilia: ComponentProps<typeof TelaDiario>['ehFamilia'] = false,
) {
  const painel = render(
    createElement(TelaDiario, {
      pacienteId,
      usuarioId,
      servico,
      obterAreas,
      acessoPerdido,
      alteracaoPendente,
      converterEmTarefa,
      audio,
      ehFamilia,
    }),
    { container: raiz },
  );
  return () => painel.rerender(null);
}

const pacienteId = '10000000-0000-4000-8000-000000000001';
const familiaId = '30000000-0000-4000-8000-000000000001';
const profissionalId = '30000000-0000-4000-8000-000000000002';

const registro = (parcial: Partial<RegistroDiario> = {}): RegistroDiario =>
  ({
    diario_registro_id: '20000000-0000-4000-8000-000000000001',
    registro_id: '20000000-0000-4000-8000-000000000001',
    versao: 1,
    tipo: 'evolucao_profissional',
    autor_usuario_id: profissionalId,
    estado: 'publicado',
    audiencia: 'equipe_e_familia',
    atencao: false,
    retorno_solicitado: false,
    origem_conteudo: 'texto',
    responde_registro_id: null,
    tarefa_id: null,
    criado_em: '2026-11-05T12:00:00Z',
    consultas: 0,
    conteudo: { data: '2026-11-05', area: 'Psicologia', atividade: 'Encontro semanal.' },
    ...parcial,
  }) as RegistroDiario;

function servico(
  consultar: () => Promise<RegistroDiario[]> = async () => [],
  salvar: ServicoDiarioTela['salvar'] = async () => registro(),
): ServicoDiarioTela {
  return { consultar, salvar };
}

const esperar = () => new Promise((resolve) => setTimeout(resolve, 0));

it('mostra o formulário de relato da família, não o de evolução profissional', async () => {
  const raiz = document.createElement('div');
  montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(),
    () => [],
    vi.fn(),
    undefined,
    undefined,
    undefined,
    true,
  );
  await esperar();

  expect(raiz.querySelector('h3')?.textContent).toBe('Contar como foi o dia');
  // Campos da evolução profissional (vocabulário da equipe) não aparecem para família.
  expect(raiz.textContent).not.toContain('Indicar necessidade de atenção');
  expect(raiz.textContent).not.toContain('Quem verá este registro');
  expect(raiz.textContent).not.toContain('Área (obrigatória)');
  // Campos do relato (FR-008) aparecem.
  expect(raiz.textContent).toContain('Quando aconteceu?');
  expect(raiz.textContent).toContain('O que aconteceu?');
  expect(raiz.textContent).toContain('Gostaria de um retorno da coordenação');
});

it('relato da família grava tipo relato_familiar com audiência equipe, nunca a da evolução', async () => {
  const raiz = document.createElement('div');
  const salvar = vi.fn(async (_paciente: string, entrada: unknown) => registro());
  montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(undefined, salvar),
    () => [],
    vi.fn(),
    undefined,
    undefined,
    undefined,
    true,
  );
  await esperar();

  const data = raiz.querySelector<HTMLInputElement>('input[type="date"]');
  const [descricao] = [...raiz.querySelectorAll('textarea')];
  if (!data || !descricao) throw new Error('Campos do relato indisponíveis.');
  data.value = '2026-11-05';
  descricao.value = 'Uma caminhada depois do café.';
  raiz.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await esperar();

  expect(salvar).toHaveBeenCalledTimes(1);
  const entrada = salvar.mock.calls[0]?.[1] as Record<string, unknown>;
  expect(entrada).toMatchObject({
    tipo: 'relato_familiar',
    estado: 'publicado',
    audiencia: 'equipe',
    atencao: false,
    conteudo: { dataAcontecimento: '2026-11-05', descricao: 'Uma caminhada depois do café.' },
  });
  // Nunca o vocabulário/estrutura da evolução profissional.
  expect(entrada.tipo).not.toBe('evolucao_profissional');
});

it.each([false, true])('Pedir retorno envia com data informada: %s', async (informaData) => {
  // Já é 7 de novembro em UTC e ainda é dia 6 em São Paulo.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-07T00:30:00Z'));
  onTestFinished(() => vi.useRealTimers());
  const salvar = vi
    .fn<ServicoDiarioTela['salvar']>()
    .mockResolvedValue(
      registro({ tipo: 'relato_familiar', autor_usuario_id: familiaId, audiencia: 'equipe' }),
    );
  const raiz = document.createElement('div');
  render(
    createElement(TelaDiario, {
      pacienteId,
      usuarioId: familiaId,
      servico: servico(undefined, salvar),
      obterAreas: () => [],
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      ehFamilia: true,
      solicitarRetorno: true,
    }),
    { container: raiz },
  );
  const tela = within(raiz);
  const formulario = tela.getByRole('button', { name: 'Enviar mensagem' }).closest('form');
  if (!formulario) throw new Error('Formulário da mensagem indisponível.');
  const campoMensagem = tela.getByLabelText('Sua mensagem');
  fireEvent.submit(formulario);
  expect(tela.getByText('Escreva uma mensagem para enviar.')).toBeDefined();
  expect(salvar).not.toHaveBeenCalled();

  fireEvent.input(campoMensagem, { target: { value: 'Olá, como foi a semana?' } });
  if (informaData) {
    fireEvent.click(tela.getByText('Informar data (opcional)'));
    const data = tela.getByLabelText('Data do acontecimento');
    fireEvent.change(data, { target: { value: '31/02/2026' } });
    fireEvent.submit(formulario);
    expect(tela.getByText('Informe uma data válida ou deixe em branco.')).toBeDefined();
    expect(salvar).not.toHaveBeenCalled();
    fireEvent.change(data, { target: { value: '05/11/2026' } });
  }
  fireEvent.submit(formulario);

  await tela.findByText('Mensagem enviada. Você pode acompanhar o pedido no Diário.');
  expect(salvar).toHaveBeenCalledTimes(1);
  expect(salvar).toHaveBeenCalledWith(
    pacienteId,
    expect.objectContaining({
      tipo: 'relato_familiar',
      estado: 'publicado',
      audiencia: 'equipe',
      retorno_solicitado: true,
      conteudo: {
        descricao: 'Olá, como foi a semana?',
        dataAcontecimento: informaData ? '2026-11-05' : '2026-11-06',
      },
    }),
  );
});

it('família não vê "Responder" numa evolução profissional compartilhada com ela', async () => {
  const raiz = document.createElement('div');
  const compartilhada = registro({ audiencia: 'equipe_e_familia' });
  montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(async () => [compartilhada]),
    () => [],
    vi.fn(),
    undefined,
    undefined,
    undefined,
    true,
  );
  await esperar();

  expect(raiz.textContent).not.toContain('Responder');
});

it('fora da família, o formulário de evolução profissional continua aparecendo (regressão)', async () => {
  const raiz = document.createElement('div');
  montarDiario(raiz, pacienteId, profissionalId, servico(), () => []);
  await esperar();

  expect(raiz.querySelector('h3')?.textContent).toBe('Registrar evolução profissional');
  expect(raiz.textContent).toContain('Indicar necessidade de atenção');
});

it('família retoma e publica seu rascunho com categoria e versão existentes', async () => {
  const raiz = document.createElement('div');
  const proprio = registro({
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    estado: 'rascunho',
    versao: 3,
    audiencia: 'equipe',
    retorno_solicitado: true,
    origem_conteudo: 'audio_transcrito',
    conteudo: {
      dataAcontecimento: '2026-11-05',
      descricao: 'Relato fictício',
      categoria: 'Rotina',
      contexto: 'Ajudou',
      acaoTomada: 'Conversamos',
    },
  });
  const alheio = registro({
    ...proprio,
    diario_registro_id: '20000000-0000-4000-8000-000000000002',
    autor_usuario_id: profissionalId,
  });
  const salvar = vi.fn(async () => registro({ ...proprio, estado: 'publicado', versao: 4 }));
  const pendente = vi.fn();
  montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(async () => [proprio, alheio], salvar),
    () => [],
    vi.fn(),
    pendente,
    undefined,
    undefined,
    true,
  );
  await esperar();
  const artigos = raiz.querySelectorAll('article');
  const botoes = [...artigos[0].querySelectorAll('button')];
  expect(artigos[1].textContent).not.toContain('Retomar rascunho');
  botoes.find((botao) => botao.textContent === 'Retomar rascunho')?.click();
  const form = raiz.querySelector('form');
  if (!form) throw new Error('Formulário de retomada indisponível.');
  const categoria = [...form.querySelectorAll('label')].find(
    (rotulo) => rotulo.textContent === 'Categoria (opcional)',
  )?.control;
  if (!(categoria instanceof HTMLInputElement)) throw new Error('Categoria indisponível.');
  expect(categoria.value).toBe('Rotina');
  expect(form.querySelector('textarea')?.value).toBe('Relato fictício');
  categoria.value = 'Bem-estar';
  categoria.dispatchEvent(new Event('input', { bubbles: true }));
  expect(pendente).toHaveBeenCalledWith(true);
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  await esperar();
  expect(salvar).toHaveBeenCalledWith(
    pacienteId,
    expect.objectContaining({
      diario_registro_id: proprio.diario_registro_id,
      versao_esperada: 3,
      estado: 'publicado',
      tipo: 'relato_familiar',
      audiencia: 'equipe',
      retorno_solicitado: true,
      origem_conteudo: 'audio_transcrito',
      conteudo: {
        dataAcontecimento: '2026-11-05',
        descricao: 'Relato fictício',
        categoria: 'Bem-estar',
        contexto: 'Ajudou',
        acaoTomada: 'Conversamos',
      },
    }),
  );
  expect(pendente).toHaveBeenLastCalledWith(false);
});

it('retomar rascunho confirma descarte e mantém somente um formulário familiar', async () => {
  const raiz = document.createElement('div');
  const proprio = registro({
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    estado: 'rascunho',
    audiencia: 'equipe',
    conteudo: { dataAcontecimento: '2026-11-05', descricao: 'Rascunho salvo' },
  });
  const pendente = vi.fn();
  const confirmacao = responderConfirmacoes(false);
  montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(async () => [proprio]),
    () => [],
    vi.fn(),
    pendente,
    undefined,
    undefined,
    true,
  );
  await esperar();
  const descricao = raiz.querySelector('form textarea');
  if (!descricao) throw new Error('Descrição indisponível.');
  descricao.value = 'Novo relato pendente';
  descricao.dispatchEvent(new Event('input', { bubbles: true }));
  const retomar = [...raiz.querySelectorAll('button')].find(
    (botao) => botao.textContent === 'Retomar rascunho',
  );
  if (!retomar) throw new Error('Retomada indisponível.');
  retomar.click();
  await esperar();
  expect(raiz.querySelector('form textarea')?.value).toBe('Novo relato pendente');
  expect(pendente).toHaveBeenLastCalledWith(true);
  confirmacao.resposta = true;
  retomar.click();
  await esperar();
  expect(raiz.querySelectorAll('form')).toHaveLength(1);
  expect(raiz.querySelector('form textarea')?.value).toBe('Rascunho salvo');
  expect(pendente).toHaveBeenLastCalledWith(false);
  expect(confirmacao.chamadas).toHaveLength(2);
  confirmacao.encerrar();
});

it('oculta leituras antigas e reconsulta ao voltar sem perder edição familiar', async () => {
  const raiz = document.createElement('div');
  let resolver: (registros: RegistroDiario[]) => void = () => {};
  const consultar = vi
    .fn()
    .mockResolvedValueOnce([registro()])
    .mockImplementationOnce(
      () =>
        new Promise<RegistroDiario[]>((resolve) => {
          resolver = resolve;
        }),
    );
  const pendente = vi.fn();
  montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(consultar),
    () => [],
    vi.fn(),
    pendente,
    undefined,
    undefined,
    true,
  );
  await esperar();
  const descricao = raiz.querySelector('textarea');
  if (!descricao) throw new Error('Descrição indisponível.');
  descricao.value = 'Edição pendente';
  descricao.dispatchEvent(new Event('input', { bubbles: true }));
  expect(raiz.textContent).toContain('Encontro semanal.');
  const visibilidade = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(raiz.textContent).not.toContain('Encontro semanal.');
  visibilidade.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  expect(raiz.textContent).not.toContain('Encontro semanal.');
  resolver([]);
  await esperar();
  expect(raiz.textContent).not.toContain('Encontro semanal.');
  expect(raiz.querySelector('textarea')?.value).toBe('Edição pendente');
  expect(raiz.querySelectorAll('form')).toHaveLength(1);
  expect(pendente).toHaveBeenLastCalledWith(true);
  visibilidade.mockRestore();
});

it('retificar troca editor familiar somente após confirmar descarte', async () => {
  const raiz = document.createElement('div');
  const proprio = registro({
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    audiencia: 'equipe',
    conteudo: { dataAcontecimento: '2026-11-05', descricao: 'Relato publicado' },
  });
  const confirmacao = responderConfirmacoes(false);
  const desmontar = montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(async () => [proprio]),
    () => [],
    vi.fn(),
    undefined,
    undefined,
    undefined,
    true,
  );
  await esperar();
  const descricao = raiz.querySelector('textarea');
  if (!descricao) throw new Error('Descrição indisponível.');
  descricao.value = 'Texto pendente';
  descricao.dispatchEvent(new Event('input', { bubbles: true }));
  const retificar = [...raiz.querySelectorAll('button')].find(
    (botao) => botao.textContent === 'Retificar',
  );
  if (!retificar) throw new Error('Retificação indisponível.');
  retificar.click();
  await esperar();
  expect(raiz.querySelector('textarea')?.value).toBe('Texto pendente');
  confirmacao.resposta = true;
  retificar.click();
  await esperar();
  expect(raiz.querySelectorAll('form')).toHaveLength(1);
  expect(raiz.textContent).toContain('Motivo da retificação');
  desmontar();
  confirmacao.encerrar();
});

it('reconsulta familiar negada encerra acesso e remove conteúdo', async () => {
  const raiz = document.createElement('div');
  const erro = new FalhaApi('sem_permissao', 403);
  const acessoPerdido = vi.fn();
  const consultar = vi.fn().mockResolvedValueOnce([registro()]).mockRejectedValueOnce(erro);
  const desmontar = montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(consultar),
    () => [],
    acessoPerdido,
    undefined,
    undefined,
    undefined,
    true,
  );
  await esperar();
  const visibilidade = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  visibilidade.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  await esperar();
  expect(acessoPerdido).toHaveBeenCalledWith(erro);
  expect(raiz.childElementCount).toBe(0);
  desmontar();
  visibilidade.mockRestore();
});

it('anuncia carregamento até consulta inicial concluir antes de declarar diário vazio', async () => {
  const raiz = document.createElement('div');
  let resolver: (registros: RegistroDiario[]) => void = () => {};
  const desmontar = montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(
      () =>
        new Promise((resolve) => {
          resolver = resolve;
        }),
    ),
    () => [],
    vi.fn(),
    undefined,
    undefined,
    undefined,
    true,
  );
  expect(raiz.textContent).toContain('Carregando o diário');
  expect(raiz.textContent).not.toContain('Ainda não há registros no diário');
  expect(raiz.querySelector('[aria-busy="true"]')).not.toBeNull();
  resolver([]);
  await esperar();
  expect(raiz.textContent).toContain('Ainda não há registros no diário');
  expect(raiz.textContent).not.toContain('Carregando o diário');
  expect(raiz.querySelector('[aria-busy="false"]')).not.toBeNull();
  desmontar();
});

it('mantém rascunho salvo enquanto consulta anterior ainda está pendente', async () => {
  const raiz = document.createElement('div');
  let resolverConsulta: (registros: RegistroDiario[]) => void = () => {};
  const salvo = registro({
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    estado: 'rascunho',
    audiencia: 'equipe',
    conteudo: { dataAcontecimento: '2026-11-05', descricao: 'Novo rascunho' },
  });
  const desmontar = montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(
      () =>
        new Promise((resolve) => {
          resolverConsulta = resolve;
        }),
      async () => salvo,
    ),
    () => [],
    vi.fn(),
    undefined,
    undefined,
    undefined,
    true,
  );
  const data = raiz.querySelector<HTMLInputElement>('input[type="date"]');
  const descricao = raiz.querySelector('textarea');
  if (!data || !descricao) throw new Error('Campos indisponíveis.');
  data.value = '2026-11-05';
  descricao.value = 'Novo rascunho';
  const botao = [...raiz.querySelectorAll('button')].find(
    (item) => item.textContent === 'Salvar rascunho',
  );
  if (!botao) throw new Error('Salvar indisponível.');
  botao.click();
  await esperar();
  resolverConsulta([]);
  await esperar();
  expect(raiz.textContent).toContain('Novo rascunho');
  expect(raiz.textContent).toContain('Retomar rascunho');
  expect(raiz.textContent).not.toContain('Ainda não há registros no diário');
  desmontar();
});

// Item 35, defeito A1: o Diário aceitava data futura, da equipe e da família.
const amanha = () => {
  const limite = new Date(Date.now() + 3 * 60 * 60 * 1000);
  limite.setUTCDate(limite.getUTCDate() + 1);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(limite);
};

it('evolução com data futura é recusada junto ao campo, sem enviar', async () => {
  const raiz = document.createElement('div');
  const salvar = vi.fn(async () => registro());
  montarDiario(raiz, pacienteId, profissionalId, servico(undefined, salvar), () => ['Psicologia']);
  await esperar();
  const campo = (sufixo: string) =>
    raiz.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      `[id$="-${sufixo}"]`,
    );
  const data = campo('data');
  const area = campo('area');
  const atividade = campo('atividade');
  if (!data || !area || !atividade) throw new Error('Campos da evolução indisponíveis.');
  data.value = amanha();
  area.value = 'Psicologia';
  atividade.value = 'Sessão fictícia.';
  raiz.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await esperar();

  expect(salvar).not.toHaveBeenCalled();
  expect(raiz.textContent).toContain('A data do atendimento não pode ser depois de hoje.');
});

it('relato da família com data futura é recusado junto ao campo, sem enviar', async () => {
  const raiz = document.createElement('div');
  const salvar = vi.fn(async () => registro());
  montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(undefined, salvar),
    () => [],
    vi.fn(),
    undefined,
    undefined,
    undefined,
    true,
  );
  await esperar();
  const data = raiz.querySelector<HTMLInputElement>('input[type="date"]');
  const [descricao] = [...raiz.querySelectorAll('textarea')];
  if (!data || !descricao) throw new Error('Campos do relato indisponíveis.');
  data.value = amanha();
  descricao.value = 'Relato fictício.';
  raiz.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await esperar();

  expect(salvar).not.toHaveBeenCalled();
  expect(raiz.textContent).toContain('A data não pode ser depois de hoje.');
});

// Caderno v2, CM-09/FAM-02: o Diário mostrava "Data do atendimento 2026-12-05" e
// "Aconteceu em 2026-12-07" (ISO) para a equipe e para a família.
it('datas do registro aparecem como dd/mm/aaaa, para a equipe e para a família', async () => {
  const raiz = document.createElement('div');
  const relato = registro({
    diario_registro_id: '20000000-0000-4000-8000-000000000009',
    registro_id: '20000000-0000-4000-8000-000000000009',
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    audiencia: 'equipe',
    conteudo: { dataAcontecimento: '2026-12-07', descricao: 'Dormiu bem.' },
  });
  montarDiario(
    raiz,
    pacienteId,
    profissionalId,
    servico(async () => [registro(), relato]),
    () => [],
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('05/11/2026'));
  expect(raiz.textContent).toContain('07/12/2026');
  expect(raiz.textContent).not.toMatch(/2026-11-05|2026-12-07/);
  const [evolucao, registroFamiliar] = within(raiz).getAllByRole('article');
  expect(within(evolucao).getByText('Por você')).toBeTruthy();
  expect(within(evolucao).getByText('Visível para: Equipe do caso e família')).toBeTruthy();
  expect(within(registroFamiliar).queryByText('Por você')).toBeNull();
  expect(within(registroFamiliar).getByText('Visível para: Equipe do caso')).toBeTruthy();
  expect(
    within(registroFamiliar).getByRole('heading', { name: 'O que aconteceu' }).nextElementSibling
      ?.textContent,
  ).toBe('Dormiu bem.');
});

// Caderno v2, JOR-01: "Responder" abria o formulário abaixo do relato sem mover o foco, e a
// pessoa preenchia o formulário geral do topo por engano.
it('Responder leva o foco ao formulário da resposta', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const relato = registro({
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    audiencia: 'equipe',
    conteudo: { dataAcontecimento: '2026-12-07', descricao: 'Dormiu bem.' },
  });
  const desmontar = montarDiario(
    raiz,
    pacienteId,
    profissionalId,
    servico(async () => [relato]),
    () => [],
  );
  const responder = await vi.waitFor(() => {
    const botao = [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Responder');
    if (!botao) throw new Error('Responder ausente.');
    return botao;
  });
  responder.click();
  await vi.waitFor(() =>
    expect(document.activeElement?.textContent).toBe('Responder ao relato da família'),
  );
  desmontar();
  raiz.remove();
});

// Caderno v2, CM-09: 31/02 no Diário da equipe dizia "Informe a data do atendimento.", como se
// o campo estivesse vazio.
it('data impossível na evolução diz que é inválida, não que falta', async () => {
  const raiz = document.createElement('div');
  const salvar = vi.fn();
  montarDiario(
    raiz,
    pacienteId,
    profissionalId,
    servico(async () => [], salvar),
    () => [],
  );
  await esperar();
  const visivel = raiz.querySelector<HTMLInputElement>('[data-valor-visivel]');
  if (!visivel) throw new Error('Data indisponível.');
  fireEvent.change(visivel, { target: { value: '31/02/2026' } });
  const publicar = [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Publicar');
  if (!publicar) throw new Error('Publicar indisponível.');
  const formulario = publicar.closest('form');
  if (!formulario) throw new Error('Formulário indisponível.');
  fireEvent.submit(formulario);
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Data inválida. Confira dia, mês e ano (dd/mm/aaaa).'),
  );
  expect(raiz.textContent).not.toContain('Informe a data do atendimento.');
  expect(salvar).not.toHaveBeenCalled();
});

it('a equipe chega à versão autorizada e só vê como pendentes os pedidos sem resposta publicada', async () => {
  const pedido = registro({
    tipo: 'relato_familiar',
    registro_id: '20000000-0000-4000-8000-000000000007',
    autor_usuario_id: familiaId,
    audiencia: 'equipe',
    retorno_solicitado: true,
    consultas: 2,
    conteudo: { dataAcontecimento: '2026-11-05', descricao: 'Pergunta fictícia.' },
  });
  const respondido = registro({
    ...pedido,
    diario_registro_id: '20000000-0000-4000-8000-000000000003',
    registro_id: '20000000-0000-4000-8000-000000000004',
  });
  const resposta = registro({
    diario_registro_id: '20000000-0000-4000-8000-000000000005',
    registro_id: '20000000-0000-4000-8000-000000000006',
    responde_registro_id: respondido.diario_registro_id,
  });
  const salvar = vi.fn<ServicoDiarioTela['salvar']>().mockResolvedValue(
    registro({
      diario_registro_id: '20000000-0000-4000-8000-000000000008',
      registro_id: '20000000-0000-4000-8000-000000000009',
      responde_registro_id: pedido.diario_registro_id,
    }),
  );
  const pendencia = vi.fn();
  const tela = render(
    createElement(TelaDiario, {
      pacienteId,
      usuarioId: profissionalId,
      servico: servico(async () => [resposta, pedido, respondido], salvar),
      obterAreas: () => ['Psicologia'],
      acessoPerdido: vi.fn(),
      alteracaoPendente: pendencia,
      ehFamilia: false,
      destacarRegistro: pedido.registro_id,
    }),
  );
  onTestFinished(() => tela.unmount());
  const alvo = await tela.findByRole('article', { name: 'Relato destacado no Diário' });
  expect(document.activeElement).toBe(alvo);
  const fila = tela.getByRole('navigation', { name: 'Pedidos aguardando retorno' });
  expect(within(fila).getAllByRole('button')).toHaveLength(1);
  expect(tela.getByText('Retorno publicado')).toBeDefined();
  const evolucao = tela.container.querySelector<HTMLTextAreaElement>('textarea[id$="-atividade"]');
  if (!evolucao) throw new Error('Campo de atividade indisponível.');
  fireEvent.input(evolucao, { target: { value: 'Evolução em andamento.' } });
  fireEvent.click(within(alvo).getByRole('button', { name: 'Responder' }));
  expect(alvo.textContent).toContain('quem escreveu o relato');
  expect(within(alvo).queryByText('Salvar rascunho')).toBeNull();
  const area = alvo.querySelector<HTMLInputElement>('[id$="-area"]');
  const atividade = alvo.querySelector<HTMLTextAreaElement>('[id$="-atividade"]');
  if (!area || !atividade) throw new Error('Campos da resposta indisponíveis.');
  fireEvent.input(area, { target: { value: 'Psicologia' } });
  fireEvent.input(atividade, { target: { value: 'Resposta fictícia.' } });
  fireEvent.click(within(alvo).getByRole('button', { name: 'Publicar resposta' }));
  expect(
    tela.queryByText('Resposta publicada para a equipe e para quem escreveu o relato.'),
  ).toBeNull();
  await tela.findByText('Resposta publicada para a equipe e para quem escreveu o relato.');
  expect(salvar).toHaveBeenCalledWith(
    pacienteId,
    expect.objectContaining({
      estado: 'publicado',
      audiencia: 'equipe_e_familia',
      responde_registro_id: pedido.diario_registro_id,
    }),
    expect.any(String),
  );
  expect(tela.queryByRole('navigation', { name: 'Pedidos aguardando retorno' })).toBeNull();
  expect(tela.getByDisplayValue('Evolução em andamento.')).toBe(evolucao);
  expect(pendencia).toHaveBeenLastCalledWith(true);
});

it('a família encontra a resposta publicada logo após o seu relato mesmo com outro registro entre eles', async () => {
  const relato = registro({
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    audiencia: 'equipe',
    retorno_solicitado: true,
    conteudo: { dataAcontecimento: '2026-11-05', descricao: 'Mensagem de teste.' },
  });
  const resposta = registro({
    diario_registro_id: '20000000-0000-4000-8000-000000000002',
    responde_registro_id: relato.diario_registro_id,
  });
  const outro = registro({ diario_registro_id: '20000000-0000-4000-8000-000000000003' });
  const raiz = document.createElement('div');
  const desmontar = montarDiario(
    raiz,
    pacienteId,
    familiaId,
    servico(async () => [resposta, outro, relato]),
    () => [],
    vi.fn(),
    vi.fn(),
    undefined,
    undefined,
    true,
  );
  onTestFinished(desmontar);
  await vi.waitFor(() => expect(raiz.textContent).toContain('retorno registrado'));
  expect([...raiz.querySelectorAll('article h3')].map((h) => h.textContent)).toEqual([
    'Evolução profissional',
    'Seu relato',
    'Resposta da equipe',
  ]);
  expect(raiz.textContent).not.toContain('Responder');
});

it('cancelar resposta protege o texto, reconhece quando foi apagado e preserva a evolução em edição', async () => {
  const pedido = registro({
    tipo: 'relato_familiar',
    autor_usuario_id: familiaId,
    audiencia: 'equipe',
    retorno_solicitado: true,
    conteudo: { dataAcontecimento: '2026-11-05', descricao: 'Pergunta fictícia.' },
  });
  const pendencia = vi.fn();
  const salvar = vi.fn(async () => registro());
  const tela = render(
    createElement(TelaDiario, {
      pacienteId,
      usuarioId: profissionalId,
      servico: servico(async () => [pedido], salvar),
      obterAreas: () => ['Psicologia'],
      acessoPerdido: vi.fn(),
      alteracaoPendente: pendencia,
      ehFamilia: false,
    }),
  );
  const confirmacao = responderConfirmacoes(false);
  onTestFinished(() => {
    confirmacao.encerrar();
    tela.unmount();
  });
  const relato = await tela.findByRole('article');
  const acoes = within(relato);
  const abrir = () => fireEvent.click(acoes.getByRole('button', { name: 'Responder' }));
  const cancelar = () => fireEvent.click(acoes.getByRole('button', { name: 'Cancelar' }));
  abrir();
  const campo = acoes.getByLabelText(/Atividade \(obrigatória para publicar\)/);
  fireEvent.input(campo, { target: { value: 'Texto provisório' } });
  expect(pendencia).toHaveBeenLastCalledWith(true);
  cancelar();
  await vi.waitFor(() => expect(confirmacao.chamadas).toHaveLength(1));
  expect(acoes.getByDisplayValue('Texto provisório')).toBe(campo);
  fireEvent.input(campo, { target: { value: '' } });
  expect(pendencia).toHaveBeenLastCalledWith(false);
  cancelar();
  expect(document.activeElement).toBe(relato);
  expect(confirmacao.chamadas).toHaveLength(1);

  const evolucao = tela.getByLabelText(/Atividade \(obrigatória para publicar\)/);
  fireEvent.input(evolucao, { target: { value: 'Evolução pendente' } });
  abrir();
  fireEvent.input(acoes.getByLabelText(/Atividade \(obrigatória para publicar\)/), {
    target: { value: 'Resposta a descartar' },
  });
  confirmacao.resposta = true;
  cancelar();
  await vi.waitFor(() => expect(acoes.queryByText('Cancelar')).toBeNull());
  expect(document.activeElement).toBe(relato);
  expect(confirmacao.chamadas).toHaveLength(2);
  expect(tela.getByDisplayValue('Evolução pendente')).toBe(evolucao);
  expect(pendencia).toHaveBeenLastCalledWith(true);
  expect(salvar).not.toHaveBeenCalled();
});

it('ordena o histórico pela data do atendimento e conserva a data de lançamento', async () => {
  const raiz = document.createElement('div');
  const atrasado = registro({
    criado_em: '2026-11-09T12:00:00Z',
    conteudo: { data: '2026-11-01', area: 'Psicologia', atividade: 'Primeiro encontro.' },
  });
  const recente = registro({ diario_registro_id: '20000000-0000-4000-8000-000000000008' });
  montarDiario(
    raiz,
    pacienteId,
    profissionalId,
    servico(async () => [atrasado, recente]),
    () => [],
  );
  const lista = await within(raiz).findByRole('list', { name: 'Registros no diário' });
  const primeiro = () => lista.querySelector('article');
  expect(primeiro()?.textContent).toContain('Data do atendimento 01/11/2026');
  expect(primeiro()?.textContent).toContain('Registrado em 09/11/2026');
  const ordem = raiz.querySelector('select[id^="ordem-diario"]') as HTMLSelectElement;
  fireEvent.change(ordem, { target: { value: 'ocorrencia' } });
  expect(primeiro()?.textContent).toContain('Encontro semanal.');
  fireEvent.change(ordem, { target: { value: 'registro' } });
  expect(primeiro()?.textContent).toContain('Primeiro encontro.');
  expect(lista.textContent).not.toContain(profissionalId);
});
