// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { aguardarConfirmacao, responderConfirmacoes } from './confirmacao-prova.js';
import { FalhaApi } from './api.js';
import { campoDePlano, planoIndividual } from './planos-individuais.js';
import { TelaPlanoCuidado, type ServicoPlanoCuidado } from './plano-cuidado.js';

function montar(
  raiz: HTMLElement,
  pacienteId: string,
  servico: ServicoPlanoCuidado,
  acessoPerdido: (erro: unknown) => void,
  alteracaoPendente: (pendente: boolean) => void = () => {},
  ehFamilia = false,
  nomeDoUsuario: (id: string) => string | undefined = () => undefined,
) {
  const painel = render(
    createElement(TelaPlanoCuidado, {
      pacienteId,
      servico,
      acessoPerdido,
      alteracaoPendente,
      ehFamilia,
      nomeDoUsuario,
    }),
    { container: raiz },
  );
  return () => painel.rerender(null);
}

function montarPlanoCuidado(
  raiz: HTMLElement,
  paciente: string,
  servico: Omit<ServicoPlanoCuidado, 'ciclo'> & { criarObjetivo: ReturnType<typeof vi.fn> },
  acesso: (erro: unknown) => void,
) {
  const ciclo = {
    consultar: vi.fn().mockResolvedValue({ epoca: 1, reserva: null, resultado_pendente: null }),
    encerrar: vi.fn().mockResolvedValue('vazia'),
    reconhecer: vi.fn(),
    liberar: vi.fn(),
    criar: servico.criarObjetivo,
  };
  return montar(raiz, paciente, { ...servico, ciclo }, acesso);
}

const objetivo = {
  descricao: '<img src=x>',
  area: 'Cuidado',
  responsavel: 'Equipe',
  situacaoInicial: 'Inicial',
  observacaoProgresso: 'Observação',
  dataRevisao: '2026-12-01',
  estado: 'proposto' as const,
};
const atual = { objetivo_id: 'objetivo', versao: 1, objetivo, visibilidade: 'interna' as const };

it('prepara o caso e publica somente com aprovação e confirmação explícitas', async () => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const registro = { ...atual, registro_id: 'registro-ficticio' };
  const consultarObjetivos = vi.fn().mockResolvedValue({ itens: [registro], proximo_cursor: null });
  const preparar = vi.fn().mockResolvedValue({ estado: 'preparando', pode_publicar: true });
  const publicar = vi.fn().mockResolvedValue(undefined);
  const confirmacoes = responderConfirmacoes(true);
  const desmontar = montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos,
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn(),
      consultarPrimeiroCompartilhamento: vi.fn().mockResolvedValue({
        estado: 'disponivel',
        pode_publicar: true,
      }),
      prepararPrimeiroCompartilhamento: preparar,
      compartilharObjetivo: publicar,
      aprovarObjetivo: vi.fn().mockResolvedValue({
        registro_id: registro.registro_id,
        aprovador_usuario_id: 'outra-pessoa',
        aprovado_em: '2026-12-10T12:00:00Z',
      }),
    },
    vi.fn(),
  );
  const botao = (texto: string) =>
    [...raiz.querySelectorAll('button')].find((item) => item.textContent?.trim() === texto);
  try {
    await vi.waitFor(() => expect(botao('Preparar primeiro compartilhamento')).toBeDefined());
    botao('Preparar primeiro compartilhamento')?.click();
    await vi.waitFor(() => expect(preparar).toHaveBeenCalledTimes(1));
    expect(botao('Compartilhar com a família')).toBeUndefined();
    botao('Aprovar esta versão')?.click();
    await vi.waitFor(() => expect(botao('Compartilhar com a família')).toBeDefined());
    confirmacoes.resposta = false;
    botao('Compartilhar com a família')?.click();
    await aguardarConfirmacao();
    expect(publicar).not.toHaveBeenCalled();
    confirmacoes.resposta = true;
    botao('Compartilhar com a família')?.click();
    await vi.waitFor(() =>
      expect(publicar).toHaveBeenCalledWith(
        'paciente',
        'objetivo',
        1,
        'registro-ficticio',
        expect.any(AbortSignal),
      ),
    );
    expect(
      confirmacoes.chamadas.some((chamada) => chamada.includes('Compartilhar esta versão')),
    ).toBe(true);
  } finally {
    confirmacoes.encerrar();
    desmontar();
    raiz.remove();
  }
});

it.each([
  { codigo: 'conflito_versao', status: 409, leitura: 'permitida', podePublicar: true },
  { codigo: 'sem_permissao', status: 403, leitura: 'permitida', podePublicar: false },
  { codigo: 'sem_permissao', status: 403, leitura: 'negada', podePublicar: false },
  { codigo: 'sem_permissao', status: 403, leitura: 'tardia', podePublicar: false },
] as const)('revalida publicação $status com leitura $leitura', async (cenario) => {
  const raiz = document.createElement('div');
  document.body.append(raiz);
  const registro = {
    ...atual,
    registro_id: 'registro-antigo',
    aprovacoes: [
      {
        registro_id: 'registro-antigo',
        aprovador_usuario_id: 'aprovador-ficticio',
        aprovado_em: '2026-12-10T12:00:00Z',
      },
    ],
    objetivo: { ...atual.objetivo, descricao: 'Objetivo antes da recusa' },
  };
  const revisado = {
    ...registro,
    versao: 2,
    registro_id: 'registro-novo',
    aprovacoes: [],
    objetivo: { ...registro.objetivo, descricao: 'Objetivo reconfirmado' },
  };
  const pagina = { itens: [revisado], proximo_cursor: null };
  let resolver!: (dados: typeof pagina) => void;
  let rejeitar!: (erro: unknown) => void;
  let sinalDaReleitura: AbortSignal | undefined;
  const consultarObjetivos = vi
    .fn<ServicoPlanoCuidado['consultarObjetivos']>()
    .mockResolvedValueOnce({ itens: [registro], proximo_cursor: null })
    .mockImplementation((_caso, _cursor, signal) => {
      sinalDaReleitura = signal;
      return new Promise((resolve, reject) => {
        resolver = resolve;
        rejeitar = reject;
      });
    });
  const acessoPerdido = vi.fn();
  const publicar = vi.fn().mockRejectedValue(new FalhaApi(cenario.codigo, cenario.status));
  const confirmacoes = responderConfirmacoes(true);
  const desmontar = montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos,
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn(),
      consultarPrimeiroCompartilhamento: vi
        .fn()
        .mockResolvedValueOnce({ estado: 'preparando', pode_publicar: true })
        .mockResolvedValue({ estado: 'preparando', pode_publicar: cenario.podePublicar }),
      compartilharObjetivo: publicar,
    },
    acessoPerdido,
  );
  const botao = (texto: string) =>
    [...raiz.querySelectorAll('button')].find((item) => item.textContent?.trim() === texto);
  try {
    await vi.waitFor(() => expect(botao('Compartilhar com a família')).toBeDefined());
    botao('Compartilhar com a família')?.click();
    await vi.waitFor(() => expect(consultarObjetivos).toHaveBeenCalledTimes(2));
    expect(raiz.textContent).not.toContain('Objetivo antes da recusa');
    expect(botao('Revisar objetivo')).toBeUndefined();
    expect(acessoPerdido).not.toHaveBeenCalled();

    if (cenario.leitura === 'negada') {
      const negada = new FalhaApi('sem_permissao', 403);
      rejeitar(negada);
      await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(negada));
      expect(raiz.textContent).not.toContain('Plano de cuidado');
    } else if (cenario.leitura === 'tardia') {
      desmontar();
      expect(sinalDaReleitura?.aborted).toBe(true);
      resolver(pagina);
      await aguardarConfirmacao();
      expect(raiz.textContent).not.toContain('Objetivo reconfirmado');
      expect(acessoPerdido).not.toHaveBeenCalled();
    } else {
      resolver(pagina);
      await vi.waitFor(() => expect(raiz.textContent).toContain('Objetivo reconfirmado'));
      expect(raiz.textContent).not.toContain('Objetivo antes da recusa');
      expect(botao('Revisar objetivo')).toBeDefined();
      expect(botao('Compartilhar com a família')).toBeUndefined();
      expect(acessoPerdido).not.toHaveBeenCalled();
      await vi.waitFor(() =>
        expect(document.activeElement?.textContent).toMatch(/Plano atualizado/),
      );
    }
  } finally {
    confirmacoes.encerrar();
    desmontar();
    raiz.remove();
  }
});

it('mostra texto como texto e envia revisão com versão esperada', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn().mockResolvedValue(undefined);
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [atual], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo,
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('<img src=x>'));
  expect(raiz.querySelector('img')).toBeNull();
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Revisar objetivo')?.click();
  const motivo = [...raiz.querySelectorAll('label')].find((label) =>
    label.textContent?.includes('Motivo da revisão'),
  )?.control;
  if (!(motivo instanceof HTMLTextAreaElement)) throw new Error('Motivo ausente');
  motivo.value = 'Ajuste';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() =>
    expect(revisarObjetivo).toHaveBeenCalledWith('paciente', 'objetivo', 1, {
      objetivo,
      motivo: 'Ajuste',
      visibilidade: 'interna',
    }),
  );
});

it('preserva rascunho e bloqueia reenvio quando resultado é incerto', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn().mockRejectedValue(new Error());
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [atual], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo,
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Revisar objetivo'));
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Revisar objetivo')?.click();
  const motivo = [...raiz.querySelectorAll('label')].find((label) =>
    label.textContent?.includes('Motivo da revisão'),
  )?.control;
  if (!(motivo instanceof HTMLTextAreaElement)) throw new Error('Motivo ausente');
  motivo.value = 'Ajuste';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Não foi possível confirmar'));
  raiz.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(revisarObjetivo).toHaveBeenCalledTimes(1);
  expect(motivo.value).toBe('Ajuste');
});

it('remove dados quando acesso é revogado', async () => {
  const raiz = document.createElement('div');
  const acessoPerdido = vi.fn();
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockRejectedValue(new FalhaApi('negado', 403)),
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn(),
    },
    acessoPerdido,
  );
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledOnce());
  expect(raiz.childElementCount).toBe(0);
});

it('consulta plano atual sem perder rascunho nem reenviar após conflito', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn().mockRejectedValue(new FalhaApi('conflito_versao', 409));
  const consultarObjetivos = vi.fn().mockResolvedValue({ itens: [atual], proximo_cursor: null });
  montarPlanoCuidado(
    raiz,
    'paciente',
    { consultarHistorico: vi.fn(), consultarObjetivos, criarObjetivo: vi.fn(), revisarObjetivo },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Revisar objetivo'));
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Revisar objetivo')?.click();
  const motivo = [...raiz.querySelectorAll('label')].find((label) =>
    label.textContent?.includes('Motivo da revisão'),
  )?.control;
  if (!(motivo instanceof HTMLTextAreaElement)) throw new Error('Motivo ausente');
  motivo.value = 'Rascunho preservado';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(raiz.textContent).toContain('outra pessoa'));
  [...raiz.querySelectorAll('button')]
    .find((b) => b.textContent === 'Consultar versão atual')
    ?.click();
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Descartar rascunho e abrir plano atual'),
  );
  expect(motivo.value).toBe('Rascunho preservado');
  expect(revisarObjetivo).toHaveBeenCalledTimes(1);
  [...raiz.querySelectorAll('button')]
    .find((b) => b.textContent === 'Descartar rascunho e abrir plano atual')
    ?.click();
  expect(raiz.querySelector('form')).toBeNull();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Revisar objetivo'));
});

it('mantém criação bloqueada após consulta quando salvamento pode concluir depois', async () => {
  const raiz = document.createElement('div');
  const criarObjetivo = vi.fn().mockRejectedValue(new Error());
  const consultarObjetivos = vi.fn().mockResolvedValue({ itens: [], proximo_cursor: null });
  montarPlanoCuidado(
    raiz,
    'paciente',
    { consultarHistorico: vi.fn(), consultarObjetivos, criarObjetivo, revisarObjetivo: vi.fn() },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Adicionar objetivo'));
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Continuar')?.click();
  await vi.waitFor(() =>
    expect(
      [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Adicionar objetivo')
        ?.disabled,
    ).toBe(false),
  );
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Adicionar objetivo')?.click();
  const form = raiz.querySelector('form');
  if (!form) throw new Error('Formulário ausente');
  const preencher = (nome: string, valor: string) => {
    const campo = [...form.querySelectorAll('label')].find((l) => l.textContent?.includes(nome))
      ?.control as HTMLInputElement | HTMLTextAreaElement | null;
    if (!campo) throw new Error(`Campo ausente: ${nome}`);
    campo.value = valor;
  };
  preencher('Objetivo', 'Objetivo fictício');
  preencher('Área', 'Cuidado');
  preencher('Responsável', 'Equipe');
  preencher('Situação inicial', 'Inicial');
  preencher('Como observar o progresso', 'Observação');
  const dataRevisao = form.elements.namedItem('dataRevisao');
  if (!(dataRevisao instanceof HTMLInputElement)) throw new Error('Data de revisão ausente');
  dataRevisao.value = '2026-12-01';
  form.requestSubmit();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Não foi possível confirmar'));
  [...raiz.querySelectorAll('button')]
    .find((b) => b.textContent === 'Consultar versão atual')
    ?.click();
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Descartar rascunho e abrir plano atual'),
  );
  [...raiz.querySelectorAll('button')]
    .find((b) => b.textContent === 'Descartar rascunho e abrir plano atual')
    ?.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Adicionar objetivo'));
  const adicionar = [...raiz.querySelectorAll('button')].find(
    (b) => b.textContent === 'Adicionar objetivo',
  );
  expect(adicionar?.disabled).toBe(true);
  expect(raiz.textContent).toContain(
    'Selecione Continuar para verificar se há algum envio pendente e liberar a criação',
  );
  expect(criarObjetivo).toHaveBeenCalledTimes(1);
});

it('impede reconhecimento de resultado de criação de outro paciente', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const outro = '00000000-0000-4000-8000-000000000002';
  const ciclo = {
    consultar: vi.fn().mockResolvedValue({
      epoca: 1,
      reserva: null,
      resultado_pendente: {
        recibo_id: id,
        reserva_id: id,
        resultado: 'confirmada',
        paciente_id: outro,
        objetivo_id: id,
      },
    }),
    encerrar: vi.fn(),
    reconhecer: vi.fn(),
    liberar: vi.fn(),
    criar: vi.fn(),
  };
  const raiz = document.createElement('div');
  montar(
    raiz,
    id,
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [], proximo_cursor: null }),
      revisarObjetivo: vi.fn(),
      ciclo,
    } as unknown as ServicoPlanoCuidado,
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Continuar'));
  const recuperar = [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Continuar');
  recuperar?.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('outro caso'));
  expect(raiz.textContent).not.toContain(outro);
  expect(ciclo.reconhecer).not.toHaveBeenCalled();
  expect(ciclo.liberar).not.toHaveBeenCalled();
  expect(recuperar?.hidden).toBe(true);
});

it('consulta histórico sob demanda e limpa dados ao perder acesso', async () => {
  const raiz = document.createElement('div');
  const acessoPerdido = vi.fn();
  const consultarHistorico = vi
    .fn()
    .mockResolvedValueOnce({
      itens: [
        {
          ...atual,
          versao: 2,
          objetivo: { ...objetivo, responsavel: 'Coordenação', dataRevisao: '2026-12-10' },
          ator_usuario_id: 'autor',
          data: '2026-11-04T12:00:00Z',
          motivo: '<script>motivo</script>',
        },
        { ...atual, ator_usuario_id: 'autor', data: '2026-11-02T13:00:00Z' },
      ],
      proximo_cursor: null,
    })
    .mockRejectedValueOnce(new FalhaApi('negado', 403));
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico,
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [atual], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn(),
    },
    acessoPerdido,
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Consultar histórico'));
  expect(consultarHistorico).not.toHaveBeenCalled();
  const botao = [...raiz.querySelectorAll('button')].find(
    (b) => b.textContent === 'Consultar histórico',
  );
  botao?.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('<script>motivo</script>'));
  expect(raiz.textContent).toContain('Mudou desde a versão 1');
  expect(raiz.textContent).toContain('Responsável e data de revisão');
  expect(raiz.textContent).toContain('04/11/2026');
  expect(raiz.textContent).toContain('09:00');
  expect(raiz.querySelector('details[data-autoria]')?.textContent).toContain('autor');
  expect(raiz.querySelectorAll('details[data-registro]').length).toBe(2);
  expect(consultarHistorico).toHaveBeenCalledWith('paciente', 'objetivo', undefined);
  expect(raiz.querySelector('script')).toBeNull();
  botao?.click();
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledOnce());
  expect(raiz.childElementCount).toBe(0);
});

it('preserva a autoria e os valores originais e não compara versões com lacunas', async () => {
  const raiz = document.createElement('div');
  const versoes = [3, 1].map((versao) => ({
    ...atual,
    versao,
    ator_usuario_id: 'id-autor',
    data: '2026-11-02T13:00:00Z',
    objetivo:
      versao === 1
        ? { ...objetivo, responsavel: 'Não informado na fonte', area: 'Não informada na fonte' }
        : objetivo,
  }));
  const desmontar = montar(
    raiz,
    'paciente',
    {
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [versoes[0]], proximo_cursor: null }),
      consultarHistorico: vi.fn().mockResolvedValue({ itens: versoes, proximo_cursor: null }),
      revisarObjetivo: vi.fn(),
      ciclo: {
        consultar: vi.fn(),
        encerrar: vi.fn(),
        reconhecer: vi.fn(),
        liberar: vi.fn(),
        criar: vi.fn(),
      },
    },
    vi.fn(),
    vi.fn(),
    false,
    (id) => (id === 'id-autor' ? '[Teste] Ana' : undefined),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Consultar histórico'));
  Array.from(raiz.querySelectorAll('button'))
    .find((b) => b.textContent === 'Consultar histórico')
    ?.click();
  await vi.waitFor(() => expect(raiz.querySelectorAll('details[data-registro]')).toHaveLength(2));
  expect(raiz.querySelector('details[data-autoria] summary')?.textContent).toContain(
    'Autoria · Ana',
  );
  expect(raiz.textContent).not.toContain('Mudou desde');
  expect(raiz.textContent).toContain('Não informado na fonte');
  expect(raiz.textContent).toContain('Não informada na fonte');
  desmontar();
});

it('remove dados quando acesso é revogado após redesenho durante consulta de histórico', async () => {
  const raiz = document.createElement('div');
  const acessoPerdido = vi.fn();
  let rejeitar: (erro: unknown) => void = () => {};
  const historico = new Promise<never>((_, reject) => {
    rejeitar = reject;
  });
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn().mockReturnValue(historico),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [atual], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn().mockResolvedValue(undefined),
    },
    acessoPerdido,
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Consultar histórico'));
  [...raiz.querySelectorAll('button')]
    .find((b) => b.textContent === 'Consultar histórico')
    ?.click();
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Revisar objetivo')?.click();
  const motivo = [...raiz.querySelectorAll('label')].find((l) =>
    l.textContent?.includes('Motivo da revisão'),
  )?.control;
  if (!(motivo instanceof HTMLTextAreaElement)) throw new Error('Motivo ausente');
  motivo.value = 'Revisão';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(raiz.querySelector('form')).toBeNull());
  rejeitar(new FalhaApi('negado', 403));
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledOnce());
  expect(raiz.childElementCount).toBe(0);
});

it('mantém criação bloqueada após recarga quando confirmação da barreira falha, sem persistir rascunho', async () => {
  localStorage.clear();
  const raiz = document.createElement('div');
  const ciclo = {
    consultar: vi.fn().mockRejectedValue(new Error('rede')),
    encerrar: vi.fn(),
    reconhecer: vi.fn(),
    liberar: vi.fn(),
    criar: vi.fn(),
  };
  const desmontar = montar(
    raiz,
    'paciente',
    {
      ciclo,
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [], proximo_cursor: null }),
      revisarObjetivo: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Continuar'));
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Continuar')?.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Não foi possível conferir agora'));
  expect(
    [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Adicionar objetivo')
      ?.disabled,
  ).toBe(true);
  desmontar();
  montar(
    raiz,
    'paciente',
    {
      ciclo,
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [], proximo_cursor: null }),
      revisarObjetivo: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Continuar'));
  expect(
    [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Adicionar objetivo')
      ?.disabled,
  ).toBe(true);
  expect(localStorage.length).toBe(0);
  expect(ciclo.criar).not.toHaveBeenCalled();
});

it('preserva rascunho de revisão e impede abertura durante reconciliação', async () => {
  const raiz = document.createElement('div');
  let concluir!: (valor: { epoca: number; reserva: null; resultado_pendente: null }) => void;
  const ciclo = {
    consultar: vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            concluir = resolve;
          }),
      )
      .mockResolvedValue({ epoca: 1, reserva: null, resultado_pendente: null }),
    encerrar: vi.fn().mockResolvedValue('vazia'),
    reconhecer: vi.fn(),
    liberar: vi.fn(),
    criar: vi.fn(),
  };
  montar(
    raiz,
    'paciente',
    {
      ciclo,
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [atual], proximo_cursor: null }),
      revisarObjetivo: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Revisar objetivo'));
  const botao = (texto: string) =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent === texto);
  botao('Revisar objetivo')?.click();
  const motivo = [...raiz.querySelectorAll('label')].find((l) =>
    l.textContent?.includes('Motivo da revisão'),
  )?.control;
  if (!(motivo instanceof HTMLTextAreaElement)) throw new Error('Motivo ausente');
  motivo.value = 'Rascunho';
  expect(botao('Continuar')?.disabled).toBe(true);
  botao('Continuar')?.click();
  expect(ciclo.consultar).not.toHaveBeenCalled();
  expect(motivo.value).toBe('Rascunho');
  botao('Cancelar')?.click();
  botao('Continuar')?.click();
  botao('Revisar objetivo')?.click();
  expect(raiz.querySelector('form')).toBeNull();
  concluir({ epoca: 1, reserva: null, resultado_pendente: null });
  await vi.waitFor(() => expect(botao('Adicionar objetivo')?.disabled).toBe(false));
});

it('confirma antes de descartar alterações ao cancelar revisão', async () => {
  const raiz = document.createElement('div');
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [atual], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Revisar objetivo'));
  [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Revisar objetivo')?.click();
  const campo = raiz.querySelector('form textarea');
  if (!campo) throw new Error('Campo ausente');
  campo.value = 'Rascunho fictício';
  campo.dispatchEvent(new Event('input', { bubbles: true }));
  const confirmacoes = responderConfirmacoes(false);
  const cancelar = [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Cancelar');
  cancelar?.click();
  await aguardarConfirmacao();
  expect(campo.value).toBe('Rascunho fictício');
  expect(raiz.querySelector('form')).not.toBeNull();
  expect(confirmacoes.chamadas[0]).toContain('Descartar as alterações não salvas deste objetivo');
  confirmacoes.resposta = true;
  cancelar?.click();
  await aguardarConfirmacao();
  expect(raiz.querySelector('form')).toBeNull();
  confirmacoes.encerrar();
});

const campoExtraId = 'e0000000-0000-4000-8000-000000000005';
const campoExtra = {
  campo_id: campoExtraId,
  nome: 'Observação adicional',
  tipo: 'texto' as const,
  opcoes: null,
  ativo: true,
  versao: 1,
};

it('ESP-06: mostra e preserva extras ao revisar campos fixos', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn().mockResolvedValue(undefined);
  const comExtras = { ...objetivo, camposExtras: { [campoExtraId]: 'Valor fictício preservado' } };
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarCatalogo: vi.fn().mockResolvedValue([campoExtra]),
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi
        .fn()
        .mockResolvedValue({ itens: [{ ...atual, objetivo: comExtras }], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo,
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Valor fictício preservado'));
  [...raiz.querySelectorAll('button')]
    .find((item) => item.textContent === 'Revisar objetivo')
    ?.click();
  const motivo = [...raiz.querySelectorAll('label')].find((item) =>
    item.textContent?.includes('Motivo da revisão'),
  )?.control;
  if (!(motivo instanceof HTMLTextAreaElement)) throw new Error('Motivo ausente');
  motivo.value = 'Revisão fictícia';
  const area = raiz.querySelector('input[name="area"]');
  if (!(area instanceof HTMLInputElement)) throw new Error('Área ausente');
  expect(area.value).toBe(comExtras.area);
  const atalho = (nome: string) =>
    [...raiz.querySelectorAll('button')].find((item) => item.textContent === nome);
  atalho('Funcional (PFI)')?.click();
  expect(area.value).toBe(comExtras.area);
  area.value = '';
  atalho('Funcional (PFI)')?.click();
  expect(area.value).toBe('Funcional (PFI)');
  area.value = '';
  atalho('Terapêutica (PTI)')?.click();
  expect(area.value).toBe('Terapêutica (PTI)');
  expect(revisarObjetivo).not.toHaveBeenCalled();
  area.value = 'Área livre';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() =>
    expect(revisarObjetivo).toHaveBeenCalledWith('paciente', 'objetivo', 1, {
      objetivo: { ...comExtras, area: 'Área livre' },
      motivo: 'Revisão fictícia',
      visibilidade: 'interna',
    }),
  );
});

it('ESP-06: campo inativo permanece visível e bloqueia revisão sem apagar valor', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn();
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarCatalogo: vi.fn().mockResolvedValue([{ ...campoExtra, ativo: false }]),
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({
        itens: [
          {
            ...atual,
            objetivo: { ...objetivo, camposExtras: { [campoExtraId]: 'Valor antigo' } },
          },
        ],
        proximo_cursor: null,
      }),
      criarObjetivo: vi.fn(),
      revisarObjetivo,
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Valor antigo'));
  [...raiz.querySelectorAll('button')]
    .find((item) => item.textContent === 'Revisar objetivo')
    ?.click();
  raiz.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(raiz.textContent).toContain('A revisão está bloqueada');
  expect(revisarObjetivo).not.toHaveBeenCalled();
  expect(raiz.textContent).toContain('Valor antigo');
});

it('aprovação usa registro confiável da versão e negativa não bloqueia revisão', async () => {
  const raiz = document.createElement('div');
  const aprovarObjetivo = vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', 403));
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      aprovarObjetivo,
      consultarCatalogo: vi.fn().mockResolvedValue([]),
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({
        itens: [{ ...atual, registro_id: campoExtraId }],
        proximo_cursor: null,
      }),
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Aprovar esta versão'));
  [...raiz.querySelectorAll('button')]
    .find((item) => item.textContent === 'Aprovar esta versão')
    ?.click();
  await vi.waitFor(() => expect(aprovarObjetivo).toHaveBeenCalledWith(campoExtraId));
  expect(
    [...raiz.querySelectorAll('button')].find((item) => item.textContent === 'Revisar objetivo')
      ?.disabled,
  ).toBe(false);
});

it('mudança de tipo no catálogo mantém valor legado visível e exige correção explícita', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn();
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarCatalogo: vi.fn().mockResolvedValue([{ ...campoExtra, tipo: 'numero' }]),
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({
        itens: [
          {
            ...atual,
            objetivo: { ...objetivo, camposExtras: { [campoExtraId]: 'Texto legado' } },
          },
        ],
        proximo_cursor: null,
      }),
      criarObjetivo: vi.fn(),
      revisarObjetivo,
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Texto legado'));
  [...raiz.querySelectorAll('button')]
    .find((item) => item.textContent === 'Revisar objetivo')
    ?.click();
  const extra = [...raiz.querySelectorAll('label')].find(
    (item) => item.textContent === campoExtra.nome,
  )?.control;
  expect(extra?.value).toBe('Texto legado');
  raiz.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(revisarObjetivo).not.toHaveBeenCalled();
  expect(extra?.value).toBe('Texto legado');
});

it('família consulta objetivo público com extras sem acessar catálogo administrativo', async () => {
  const raiz = document.createElement('div');
  const consultarCatalogo = vi.fn();
  montar(
    raiz,
    'paciente',
    {
      consultarCatalogo,
      consultarHistorico: vi.fn(),
      revisarObjetivo: vi.fn(),
      ciclo: {} as ServicoPlanoCuidado['ciclo'],
      consultarObjetivos: vi.fn().mockResolvedValue({
        itens: [
          {
            ...atual,
            visibilidade: 'publica',
            objetivo: { ...objetivo, camposExtras: { [campoExtraId]: 'Extra público' } },
          },
        ],
        proximo_cursor: null,
      }),
    },
    vi.fn(),
    () => {},
    true,
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Extra público'));
  expect(consultarCatalogo).not.toHaveBeenCalled();
  expect(raiz.textContent).not.toContain('Revisar objetivo');
  expect(raiz.textContent).not.toContain('Aprovar esta versão');
});

it('ordena as medidas informadas entre o ponto de partida e a meta, sem criar uma avaliação', async () => {
  const raiz = document.createElement('div');
  const registro = {
    ...atual,
    objetivo: {
      ...objetivo,
      situacaoInicial: '2',
      observacaoProgresso: 'vezes por semana · Valor atual na fonte: 3',
      medida: { resultadoEsperado: '4' },
    },
  };
  const desmontar = montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [registro], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo: vi.fn(),
    },
    vi.fn(),
  );
  try {
    await vi.waitFor(() =>
      expect(
        [...raiz.querySelectorAll('.marcos-plano dd')]
          .map((el) => el.textContent?.trim())
          .slice(0, 3),
      ).toEqual(['2 vezes por semana', '3 vezes por semana', '4 vezes por semana']),
    );
    expect(raiz.textContent).toContain('Última medida informada na origem');
  } finally {
    desmontar();
  }
});

const classificacao = {
  ...campoExtra,
  tipo: 'lista' as const,
  nome: 'A qual plano pertence?',
  opcoes: ['PTI', 'PFI'],
};

it('separa planos pela escolha explícita ou atalho anterior e preserva a área na revisão', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn().mockResolvedValue(undefined);
  const itens = [
    {
      ...atual,
      objetivo: { ...objetivo, descricao: 'Ajustar a rotina', area: 'Rotina funcional' },
    },
    {
      ...atual,
      objetivo_id: 'outro',
      objetivo: { ...objetivo, descricao: 'Ampliar percurso', area: 'Funcional (PFI)' },
    },
    {
      ...atual,
      objetivo_id: 'terceiro',
      registro_id: 'versao-teste',
      objetivo: {
        ...objetivo,
        descricao: 'Melhorar conforto',
        area: 'Funcional (PFI)',
        camposExtras: { [campoExtraId]: 'PTI' },
      },
    },
  ];
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      aprovarObjetivo: vi.fn().mockResolvedValue({
        registro_id: 'versao-teste',
        aprovador_usuario_id: 'equipe',
        aprovado_em: '2026-12-10T12:00:00Z',
      }),
      consultarCatalogo: vi.fn().mockResolvedValue([classificacao]),
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens, proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo,
    },
    vi.fn(),
  );
  const botao = (texto: string) => {
    const alvo = [...raiz.querySelectorAll('button')].find(
      (item) => item.textContent === texto && !item.closest('[hidden]'),
    );
    if (!alvo) throw new Error(`Botão ausente: ${texto}`);
    return alvo;
  };
  await vi.waitFor(() => expect(raiz.querySelectorAll('article')).toHaveLength(3));
  const descricoes = () =>
    [...raiz.querySelectorAll('article:not([hidden]) h3')].map((titulo) => titulo.textContent);
  botao('PTI · Terapêutico (1)').click();
  await vi.waitFor(() => expect(descricoes()).toEqual(['Melhorar conforto']));
  botao('Aprovar esta versão').click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Versão 1 aprovada em'));
  botao('PFI · Funcional (1)').click();
  await vi.waitFor(() => expect(descricoes()).toEqual(['Ampliar percurso']));
  botao('PTI · Terapêutico (1)').click();
  await vi.waitFor(() => expect(botao('Aprovar esta versão').disabled).toBe(true));
  botao('Sem classificação (1)').click();
  await vi.waitFor(() => expect(descricoes()).toEqual(['Ajustar a rotina']));
  botao('Revisar objetivo').click();
  expect(botao('Todos (3)').matches(':disabled')).toBe(true);
  botao('Funcional (PFI)').click();
  expect(raiz.querySelector<HTMLSelectElement>(`select[name="extra-${campoExtraId}"]`)?.value).toBe(
    'PFI',
  );
  const motivo = raiz.querySelector('textarea[name="motivo"]');
  if (!(motivo instanceof HTMLTextAreaElement)) throw new Error('Motivo ausente');
  motivo.value = 'Classificação pela equipe';
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() =>
    expect(revisarObjetivo).toHaveBeenCalledWith('paciente', 'objetivo', 1, {
      objetivo: { ...itens[0]?.objetivo, camposExtras: { [campoExtraId]: 'PFI' } },
      motivo: 'Classificação pela equipe',
      visibilidade: 'interna',
    }),
  );
});

it('impede que apagar a escolha explícita transfira a meta para a outra área legada', async () => {
  const raiz = document.createElement('div');
  const revisarObjetivo = vi.fn().mockResolvedValue(undefined);
  const item = {
    ...atual,
    objetivo: { ...objetivo, area: 'Funcional (PFI)', camposExtras: { [campoExtraId]: 'PTI' } },
  };
  montarPlanoCuidado(
    raiz,
    'paciente',
    {
      consultarCatalogo: vi.fn().mockResolvedValue([classificacao]),
      consultarHistorico: vi.fn(),
      consultarObjetivos: vi.fn().mockResolvedValue({ itens: [item], proximo_cursor: null }),
      criarObjetivo: vi.fn(),
      revisarObjetivo,
    },
    vi.fn(),
  );
  const revisar = () =>
    [...raiz.querySelectorAll('button')].find((b) => b.textContent === 'Revisar objetivo');
  await vi.waitFor(() => expect(revisar()).toBeTruthy());
  revisar()?.click();
  const form = raiz.querySelector('form');
  const motivo = raiz.querySelector('textarea[name="motivo"]');
  const plano = raiz.querySelector(`select[name="extra-${campoExtraId}"]`);
  if (!form || !(motivo instanceof HTMLTextAreaElement) || !(plano instanceof HTMLSelectElement))
    throw new Error('Revisão ausente');
  motivo.value = 'Revisão fictícia';
  plano.value = '';
  form.requestSubmit();
  await vi.waitFor(() => expect(form.textContent).toContain('escolha PFI explicitamente'));
  expect(revisarObjetivo).not.toHaveBeenCalled();
  plano.value = 'PFI';
  form.requestSubmit();
  await vi.waitFor(() => expect(revisarObjetivo).toHaveBeenCalledOnce());
});

it('não usa a ordem do catálogo nem a área para decidir um plano ambíguo', () => {
  const outra = { ...classificacao, campo_id: 'outro' };
  const meta = { area: 'Funcional (PFI)', camposExtras: { [campoExtraId]: 'PTI' } };
  for (const catalogo of [
    [classificacao, outra],
    [outra, classificacao],
    [{ ...classificacao, ativo: false }],
    [{ ...classificacao, nome: 'Outro nome' }],
    [{ ...classificacao, tipo: 'texto' as const, nome: 'Outro nome', opcoes: null }],
    [{ ...classificacao, opcoes: ['PFI'] }],
  ]) {
    expect(campoDePlano(catalogo)).toBeUndefined();
    expect(planoIndividual(meta, catalogo)).toBe('');
  }
  expect(planoIndividual({ area: meta.area }, [classificacao])).toBe('PFI');
  expect(planoIndividual(meta, [classificacao])).toBe('PTI');
});

it.each(['resumo', 'modelo', 'pendência', 'retomada'])(
  'montagem por %s respeita a conferência e o rascunho',
  async (origem) => {
    const raiz = document.createElement('div');
    document.body.append(raiz);
    const ciclo = {
      consultar: vi.fn().mockResolvedValue({ epoca: 1, reserva: null, resultado_pendente: null }),
      encerrar: vi.fn().mockResolvedValue('vazia'),
      reconhecer: vi.fn(),
      liberar: vi.fn(),
      criar: vi.fn(),
    };
    const itens = [
      {
        ...atual,
        objetivo: {
          ...objetivo,
          descricao: 'Registrar a leitura',
          observacaoProgresso: 'minutos · Valor atual na fonte: 3',
        },
      },
    ];
    const revisarObjetivo = vi.fn().mockResolvedValue(undefined);
    if (origem === 'pendência' || origem === 'retomada')
      ciclo.consultar.mockResolvedValueOnce({
        epoca: 1,
        reserva: null,
        resultado_pendente: {
          paciente_id: origem === 'retomada' ? 'paciente' : 'outro',
          reserva_id: 'reserva',
          resultado: 'confirmada',
          objetivo_id: 'outro-objetivo',
        },
      });
    const modelo = {
      id: 'um',
      nome: 'Rotina de leitura',
      revisado: true,
      arquivado: false,
      versao: 1,
      objetivos: [
        {
          descricao: 'Treinar leitura',
          area: 'Rotina',
          indicador: 'Minutos',
          situacaoInicial: 'Ponto de partida',
        },
      ],
      tarefas: [],
    };
    const api = {
      consultarRevisaoPlano: vi.fn().mockResolvedValue({
        intervalo_dias: 30,
        proxima_revisao: '2027-02-11',
        pode_registrar: true,
        estado: 'em_dia',
      }),
      consultarProgressoObjetivos: vi.fn().mockResolvedValue({ objetivos: [] }),
      listarModelosPlano: vi.fn().mockResolvedValue([modelo]),
      rascunharModeloPlano: vi.fn().mockResolvedValue(modelo),
      consultarEtapaDaEquipe: vi.fn().mockResolvedValue({ etapa: null }),
    };
    const tela = render(
      createElement(TelaPlanoCuidado, {
        pacienteId: 'paciente',
        servico: {
          ciclo,
          consultarObjetivos: vi.fn().mockResolvedValue({ itens, proximo_cursor: null }),
          consultarHistorico: vi.fn(),
          revisarObjetivo,
        },
        alteracaoPendente: vi.fn(),
        acessoPerdido: vi.fn(),
        nomeDoUsuario: () => undefined,
        ehFamilia: false,
        modelos: { api: api as unknown as import('./api.js').ClienteFFCM, comporTarefa: vi.fn() },
      }),
      { container: raiz },
    );
    try {
      const botao = (nome: string) =>
        [...raiz.querySelectorAll('button')].find((b) => b.textContent === nome);
      await vi.waitFor(() => expect(botao('Montar ou ajustar o plano')).toBeTruthy());
      expect(botao('Continuar')).toBeUndefined();
      if (origem === 'modelo') {
        await vi.waitFor(() => expect(botao('Aplicar modelo')).toBeTruthy());
        botao('Aplicar modelo')?.click();
        await vi.waitFor(() => expect(botao('Rascunhar')).toBeTruthy());
        botao('Rascunhar')?.click();
        await vi.waitFor(() => expect(botao('Editar objetivo')).toBeTruthy());
        botao('Editar objetivo')?.click();
      } else {
        botao('Montar ou ajustar o plano')?.click();
      }
      if (origem === 'retomada') {
        await vi.waitFor(() =>
          expect(raiz.textContent).toContain('O objetivo enviado antes foi salvo'),
        );
        expect(ciclo.reconhecer).not.toHaveBeenCalled();
        botao('Continuar')?.click();
        await vi.waitFor(() =>
          expect(raiz.querySelector('.editor-objetivo h3')?.textContent).toBe('Novo objetivo'),
        );
        expect(ciclo.reconhecer).toHaveBeenCalledOnce();
        expect(ciclo.criar).not.toHaveBeenCalled();
        return;
      }
      if (origem === 'pendência') {
        await vi.waitFor(() => expect(raiz.textContent).toContain('é de outro caso'));
        expect(raiz.querySelector('.editor-objetivo')).toBeNull();
        expect(ciclo.reconhecer).not.toHaveBeenCalled();
        expect(ciclo.encerrar).not.toHaveBeenCalled();
        expect(ciclo.criar).not.toHaveBeenCalled();
        return;
      }

      await vi.waitFor(() =>
        expect(raiz.querySelector('.editor-objetivo h3')?.textContent).toBe('Novo objetivo'),
      );
      expect(document.activeElement).toBe(raiz.querySelector('.editor-objetivo h3'));
      expect(ciclo.consultar).toHaveBeenCalledTimes(2);
      expect(ciclo.encerrar).toHaveBeenCalledOnce();
      expect(ciclo.liberar).toHaveBeenCalledOnce();
      if (origem === 'modelo') {
        expect(raiz.querySelector<HTMLTextAreaElement>('textarea[name="descricao"]')?.value).toBe(
          'Treinar leitura',
        );
        expect(raiz.querySelector<HTMLInputElement>('input[name="area"]')?.value).toBe('Rotina');
      }
      expect(ciclo.criar).not.toHaveBeenCalled();
      expect(botao('Revisar')?.disabled).toBe(true);
      botao('Cancelar')?.click();
      botao('Revisar')?.click();
      await vi.waitFor(() =>
        expect(raiz.querySelector('.editor-objetivo h3')?.textContent).toBe('Revisar objetivo'),
      );
      expect(document.activeElement).toBe(raiz.querySelector('.editor-objetivo h3'));
      const valor = raiz.querySelector<HTMLInputElement>('input[name="valorAtual"]');
      const motivo = raiz.querySelector<HTMLTextAreaElement>('textarea[name="motivo"]');
      if (!valor || !motivo) throw new Error('Medida ausente.');
      expect(valor.value).toBe('3');
      valor.value = '4';
      motivo.value = 'Nova observação registrada';
      raiz.querySelector<HTMLFormElement>('.editor-objetivo')?.requestSubmit();
      await vi.waitFor(() =>
        expect(revisarObjetivo).toHaveBeenCalledWith(
          'paciente',
          'objetivo',
          1,
          expect.objectContaining({
            objetivo: {
              ...itens[0]?.objetivo,
              observacaoProgresso: 'minutos · Valor atual informado: 4',
            },
          }),
        ),
      );
    } finally {
      tela.unmount();
      raiz.remove();
    }
  },
);

it.each(['reserva-da-tela', 'outra-reserva'])(
  'na criação guiada reconhece automaticamente só o próprio recibo confirmado (%s)',
  async (reserva) => {
    const livre = { epoca: 1, reserva: null, resultado_pendente: null };
    const ciclo = {
      consultar: vi
        .fn()
        .mockResolvedValue(livre)
        .mockResolvedValueOnce(livre)
        .mockResolvedValueOnce(livre)
        .mockResolvedValueOnce({
          ...livre,
          resultado_pendente: {
            recibo_id: 'recibo',
            reserva_id: reserva,
            paciente_id: 'paciente',
            objetivo_id: 'objetivo',
            resultado: 'confirmada',
          },
        }),
      encerrar: vi.fn().mockResolvedValue('vazia'),
      reconhecer: vi.fn().mockResolvedValue(undefined),
      liberar: vi.fn(),
      criar: vi.fn(async (_paciente, _dados, _acesso, reservar) => reservar('reserva-da-tela')),
    };
    const tela = render(
      createElement(TelaPlanoCuidado, {
        pacienteId: 'paciente',
        publicacaoGuiada: true,
        abrirCriacao: true,
        necessidadeInicial: 'Apoiar a leitura',
        servico: {
          ciclo,
          consultarObjetivos: vi.fn().mockResolvedValue({ itens: [], proximo_cursor: null }),
          consultarHistorico: vi.fn(),
          revisarObjetivo: vi.fn(),
        },
        acessoPerdido: vi.fn(),
        alteracaoPendente: vi.fn(),
        ehFamilia: false,
        nomeDoUsuario: () => undefined,
      }),
    );
    try {
      await vi.waitFor(() =>
        expect(tela.container.querySelector('form.editor-objetivo')).toBeTruthy(),
      );
      const form = tela.container.querySelector<HTMLFormElement>('form.editor-objetivo');
      if (!form) throw new Error('Formulário ausente');
      expect(form.querySelector('[name="visibilidade"]')).toBeNull();
      expect(form.querySelector<HTMLTextAreaElement>('[name="descricao"]')?.value).toBe(
        'Apoiar a leitura',
      );
      expect(ciclo.criar).not.toHaveBeenCalled();
      for (const [nome, valor] of Object.entries(objetivo)) {
        const campo = form.elements.namedItem(nome);
        if (campo instanceof HTMLTextAreaElement || campo instanceof HTMLInputElement)
          campo.value = valor;
      }
      form.requestSubmit();
      await vi.waitFor(() =>
        expect(tela.container.textContent).toContain('Versão salva para a equipe'),
      );
      expect(ciclo.criar).toHaveBeenCalledWith(
        'paciente',
        objetivo,
        'interna',
        expect.any(Function),
      );
      const proprio = reserva === 'reserva-da-tela';
      expect(ciclo.reconhecer).toHaveBeenCalledTimes(proprio ? 1 : 0);
      expect(ciclo.liberar).toHaveBeenCalledTimes(proprio ? 2 : 1);
    } finally {
      tela.unmount();
    }
  },
);

it('revisa em rascunho mesmo quando a versão anterior já aparece no Portal', async () => {
  const revisarObjetivo = vi.fn().mockResolvedValue(undefined);
  const registro = {
    ...atual,
    visibilidade: 'publica' as const,
    objetivo: { ...objetivo, descricao: '[TESTE] Ler em casa' },
  };
  const tela = render(
    createElement(TelaPlanoCuidado, {
      pacienteId: 'paciente',
      publicacaoGuiada: true,
      servico: {
        ciclo: {} as ServicoPlanoCuidado['ciclo'],
        consultarObjetivos: vi.fn().mockResolvedValue({ itens: [registro], proximo_cursor: null }),
        consultarHistorico: vi.fn(),
        revisarObjetivo,
      },
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      ehFamilia: false,
      nomeDoUsuario: () => undefined,
    }),
  );
  try {
    await vi.waitFor(() => expect(tela.container.textContent).toContain('Ler em casa'));
    tela.getByText('Revisar objetivo').click();
    expect(tela.container.textContent).toContain('sai do Portal');
    const form = tela.container.querySelector<HTMLFormElement>('form.editor-objetivo');
    const motivo = form?.elements.namedItem('motivo');
    if (!form || !(motivo instanceof HTMLTextAreaElement)) throw new Error('Edição ausente');
    motivo.value = 'Conferir a nova situação';
    form.requestSubmit();
    await vi.waitFor(() =>
      expect(revisarObjetivo).toHaveBeenCalledWith('paciente', 'objetivo', 1, {
        objetivo: registro.objetivo,
        motivo: motivo.value,
        visibilidade: 'interna',
      }),
    );
  } finally {
    tela.unmount();
  }
});
