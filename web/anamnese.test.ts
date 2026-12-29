// @vitest-environment jsdom
import { fireEvent, render, within } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { it, expect, vi } from 'vitest';
import { TelaAnamnese } from './anamnese.js';
import { lerRoteiroAnamnese } from '../packages/contracts/src/roteiro-anamnese.js';
import { FalhaApi } from './api.js';

function iniciarEdicao(raiz: HTMLElement) {
  fireEvent.click(within(raiz).getByRole('button', { name: 'Editar respostas' }));
}

function montarAnamnese(
  raiz: HTMLElement,
  pacienteId: ComponentProps<typeof TelaAnamnese>['pacienteId'],
  servico: ComponentProps<typeof TelaAnamnese>['servico'],
  acessoPerdido: ComponentProps<typeof TelaAnamnese>['acessoPerdido'],
  alteracaoPendente: ComponentProps<typeof TelaAnamnese>['alteracaoPendente'] = () => {},
  historicoHabilitado: ComponentProps<typeof TelaAnamnese>['historicoHabilitado'] = false,
  roteiroSugerido: ComponentProps<typeof TelaAnamnese>['roteiroSugerido'] = [],
) {
  const painel = render(
    createElement(TelaAnamnese, {
      pacienteId,
      servico,
      acessoPerdido,
      alteracaoPendente,
      historicoHabilitado,
      roteiroSugerido,
    }),
    { container: raiz },
  );
  return () => painel.rerender(null);
}

it('atualiza pendências ao alterar estado no rascunho', async () => {
  const raiz = document.createElement('div');
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({
        versao: 1,
        secoes: [{ id: 'História', camposEsperados: ['Relato'], respostas: [] }],
      }),
      salvarAnamnese: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Seções com pendências: História'));
  const estado = raiz.querySelector('fieldset select') as HTMLSelectElement;
  estado.value = 'informado';
  estado.dispatchEvent(new Event('change', { bubbles: true }));
  expect(raiz.textContent).toContain('Seções com pendências: História');
  const resposta = raiz.querySelector('textarea') as HTMLTextAreaElement;
  const [fonte, data] = raiz.querySelectorAll('fieldset input');
  if (!fonte || !data) throw new Error('Campos ausentes');
  resposta.value = 'Relato';
  fonte.value = 'Família';
  data.value = '2026-01-01';
  data.dispatchEvent(new Event('input', { bubbles: true }));
  expect(raiz.textContent).not.toContain('Seções com pendências: História');
  expect(raiz.textContent).toContain('1 pergunta · 0 pendências');
  fonte.value = '';
  fonte.dispatchEvent(new Event('input', { bubbles: true }));
  expect(raiz.textContent).toContain('Seções com pendências: História');
  estado.value = 'pendente';
  estado.dispatchEvent(new Event('change', { bubbles: true }));
  expect(raiz.textContent).toContain('Seções com pendências: História');
});

it('mostra pendências e respostas recebidas sem interpretar conteúdo como HTML', async () => {
  const raiz = document.createElement('div');
  const servico = {
    salvarAnamnese: vi.fn(),
    consultarAnamnese: vi.fn().mockResolvedValue({
      versao: 1,
      secoes: [
        {
          id: 'História',
          camposEsperados: ['Relato', 'Outra'],
          respostas: [
            {
              campo: 'Relato',
              estado: 'informado',
              valor: '<img src=x>',
              fonte: 'Família',
              data: '2026-01-01',
            },
          ],
        },
      ],
    }),
  };
  montarAnamnese(raiz, 'paciente', servico, vi.fn());
  await vi.waitFor(() => expect(raiz.textContent).toContain('Seções com pendências: História'));
  expect(raiz.querySelector('textarea')?.value).toBe('<img src=x>');
  expect(raiz.querySelector('img')).toBeNull();
  expect(raiz.textContent).toContain('Pendente');
});

it.each([
  { pendencia: 'nenhuma', resumo: 'Nenhuma pendência identificada nos campos informados.' },
  { pendencia: 'persistida', resumo: 'Seções com pendências: Rotina.' },
  { pendencia: 'sem resposta', resumo: 'Seções com pendências: Rotina.' },
])('resume a leitura administrativa com pendência $pendencia', async ({ pendencia, resumo }) => {
  const raiz = document.createElement('div');
  const desmontar = montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamneseParaFicha: vi.fn().mockResolvedValue({
        podeEditar: false,
        dados: {
          versao: 1,
          secoes: [
            {
              id: 'História',
              camposEsperados: ['Relato'],
              respostas: [
                {
                  campo: 'Relato',
                  estado: 'informado',
                  valor: 'Relato fictício',
                  fonte: 'Família',
                  data: '2026-01-01',
                },
              ],
            },
            ...(pendencia === 'nenhuma'
              ? []
              : [
                  {
                    id: 'Rotina',
                    camposEsperados: ['Atividade'],
                    respostas:
                      pendencia === 'persistida'
                        ? [{ campo: 'Atividade', estado: 'pendente' }]
                        : [],
                  },
                ]),
          ],
        },
      }),
      salvarAnamnese: vi.fn(),
    },
    vi.fn(),
  );
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('Consulta administrativa.'));
    expect(raiz.textContent).toContain(resumo);
    expect(
      raiz.querySelector(
        'select:not([data-navegacao-entrevista] select), textarea, button[type=submit]',
      ),
    ).toBeNull();
    expect(raiz.querySelectorAll('[data-navegacao-entrevista] select')).toHaveLength(
      pendencia === 'nenhuma' ? 0 : 1,
    );
  } finally {
    desmontar();
  }
});

it('não apresenta dados ou sucesso quando consulta falha', async () => {
  const raiz = document.createElement('div');
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockRejectedValue(new Error()),
      salvarAnamnese: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Serviço indisponível'));
  expect(raiz.querySelector('form')).toBeNull();
});

it.each([false, true])(
  'envia o campo sem metadados de origem no PATCH comum (edição: %s)',
  async (editar) => {
    const raiz = document.createElement('div');
    const origem = { relato_id: 'c5700000-0000-4000-8000-000000000001', versao: 1 };
    const salvarAnamnese = vi.fn().mockResolvedValue({ versao: 2, secoes: [] });
    const desmontar = montarAnamnese(
      raiz,
      'paciente',
      {
        consultarAnamnese: vi.fn().mockResolvedValue({
          versao: 1,
          secoes: [
            {
              id: 'Relatos da família',
              camposEsperados: [],
              respostas: [
                {
                  campo: 'Motivo da procura',
                  estado: 'informado',
                  valor: 'Relato incorporado',
                  fonte: 'Família',
                  data: '2026-12-07',
                  ...(editar ? { origem_pre_anamnese: origem } : { origem_portal: origem }),
                },
              ],
            },
          ],
        }),
        salvarAnamnese,
      },
      vi.fn(),
    );
    try {
      await vi.waitFor(() =>
        expect(raiz.querySelector('textarea')?.value).toBe('Relato incorporado'),
      );
      raiz.querySelector('form')?.requestSubmit();
      expect(salvarAnamnese).not.toHaveBeenCalled();
      iniciarEdicao(raiz);
      const resposta = raiz.querySelector('textarea');
      if (!resposta) throw new Error('Resposta ausente');
      if (editar) {
        resposta.value = 'Texto alterado na Anamnese';
        resposta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      raiz.querySelector('form')?.requestSubmit();
      await vi.waitFor(() => expect(salvarAnamnese).toHaveBeenCalledOnce());
      expect(salvarAnamnese.mock.calls[0]?.[1].secoes[0].respostas[0]).toEqual({
        campo: 'Motivo da procura',
        estado: 'informado',
        valor: editar ? 'Texto alterado na Anamnese' : 'Relato incorporado',
        fonte: 'Família',
        data: '2026-12-07',
      });
    } finally {
      desmontar();
    }
  },
);

it('repete somente por ação explícita e preserva chave e conteúdo após resposta perdida', async () => {
  const raiz = document.createElement('div');
  const salvarAnamnese = vi
    .fn()
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue({ versao: 1, secoes: [] });
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue(null),
      salvarAnamnese,
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Não foi possível confirmar'));
  expect(salvarAnamnese).toHaveBeenCalledTimes(1);
  const retry = [...raiz.querySelectorAll('button')].find(
    (botao) => botao.textContent === 'Tentar confirmar salvamento',
  );
  retry?.click();
  await vi.waitFor(() => expect(salvarAnamnese).toHaveBeenCalledTimes(2));
  expect(salvarAnamnese.mock.calls[1]).toEqual(salvarAnamnese.mock.calls[0]);
});

it.each([401, 403])(
  'descarta dados e invalida acesso ao receber %s no salvamento',
  async (status) => {
    const raiz = document.createElement('div');
    const erro = new FalhaApi('sem_permissao', status);
    const acessoPerdido = vi.fn(() => expect(raiz.textContent).not.toContain('Dado clínico'));
    montarAnamnese(
      raiz,
      'paciente',
      {
        consultarAnamnese: vi.fn().mockResolvedValue({
          versao: 1,
          secoes: [
            {
              id: 'História',
              camposEsperados: ['Relato'],
              respostas: [
                {
                  campo: 'Relato',
                  estado: 'informado',
                  valor: 'Dado clínico',
                  fonte: 'Família',
                  data: '2026-01-01',
                },
              ],
            },
          ],
        }),
        salvarAnamnese: vi.fn().mockRejectedValue(erro),
      },
      acessoPerdido,
    );
    await vi.waitFor(() => expect(raiz.querySelector('textarea')?.value).toBe('Dado clínico'));
    iniciarEdicao(raiz);
    raiz.querySelector('form')?.requestSubmit();
    await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(erro));
    expect(raiz.childElementCount).toBe(0);
  },
);

it('permite tentar novamente após falha na consulta', async () => {
  const raiz = document.createElement('div');
  const consultarAnamnese = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(null);
  montarAnamnese(raiz, 'paciente', { consultarAnamnese, salvarAnamnese: vi.fn() }, vi.fn());
  await vi.waitFor(() => expect(raiz.textContent).toContain('Serviço indisponível'));
  const botao = [...raiz.querySelectorAll('button')].find(
    (item) => item.textContent === 'Tentar novamente',
  );
  expect(botao).toBeDefined();
  botao?.click();
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(consultarAnamnese).toHaveBeenCalledTimes(2);
});

it('preserva rascunho após conflito de versão e impede novo envio obsoleto', async () => {
  const raiz = document.createElement('div');
  const salvarAnamnese = vi.fn().mockRejectedValue(new FalhaApi('conflito_versao', 409));
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({
        versao: 1,
        secoes: [
          {
            id: 'História',
            camposEsperados: ['Relato'],
            respostas: [
              {
                campo: 'Relato',
                estado: 'informado',
                valor: 'Original',
                fonte: 'Família',
                data: '2026-01-01',
              },
            ],
          },
        ],
      }),
      salvarAnamnese,
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.querySelector('textarea')?.value).toBe('Original'));
  iniciarEdicao(raiz);
  const resposta = raiz.querySelector('textarea') as HTMLTextAreaElement;
  resposta.value = 'Rascunho';
  resposta.dispatchEvent(new Event('input', { bubbles: true }));
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Copie seu rascunho'));
  expect(resposta.value).toBe('Rascunho');
  raiz.querySelector('form')?.requestSubmit();
  expect(salvarAnamnese).toHaveBeenCalledTimes(1);
});

it('não descarta seção e campo digitados ao salvar antes de adicioná-los', async () => {
  const raiz = document.createElement('div');
  const salvarAnamnese = vi.fn().mockResolvedValue({ versao: 1, secoes: [] });
  montarAnamnese(
    raiz,
    'paciente',
    { consultarAnamnese: vi.fn().mockResolvedValue(null), salvarAnamnese },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  const [secao, campo] = raiz.querySelectorAll('input');
  if (!secao || !campo) throw new Error('Campos ausentes');
  secao.value = 'História';
  campo.value = 'Rotina';
  raiz.querySelector('form')?.requestSubmit();
  expect(salvarAnamnese).not.toHaveBeenCalled();
  expect(raiz.textContent).toContain('Adicione o campo preenchido');
  expect(secao.value).toBe('História');
  expect(campo.value).toBe('Rotina');
  [...raiz.querySelectorAll('button')]
    .find((botao) => botao.textContent === 'Adicionar campo')
    ?.click();
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(salvarAnamnese).toHaveBeenCalledOnce());
  expect(salvarAnamnese.mock.calls[0]?.[1].secoes[0]).toMatchObject({
    id: 'História',
    camposEsperados: ['Rotina'],
  });
});

it('navega histórico sem substituir rascunho nem interpretar conteúdo como HTML', async () => {
  const raiz = document.createElement('div');
  const consultarHistoricoAnamnese = vi
    .fn()
    .mockResolvedValueOnce({
      versao: 2,
      criado_em: '2026-11-04T12:00:00Z',
      criado_por_usuario_id: 'autor',
      secoes: [
        {
          id: '[Teste] História clínica',
          camposEsperados: ['Relato'],
          respostas: [
            {
              campo: '[Teste] Sintomas relatados',
              estado: 'informado',
              valor: '<img src=x>',
              fonte: '[Teste] Família',
              origem_portal: { relato_id: 'relato', versao: 1 },
              data: '2026-01-01',
            },
            { campo: 'Outro', estado: 'nao_se_aplica', fonte: 'Relato', data: '2026-01-01' },
            { campo: 'Origem', estado: 'desconhecido', fonte: 'Relato', data: '2026-01-01' },
            { campo: 'Medida', estado: 'pendente' },
          ],
        },
      ],
    })
    .mockResolvedValueOnce(null);
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({ versao: 2, secoes: [] }),
      salvarAnamnese: vi.fn(),
      consultarHistoricoAnamnese,
    },
    vi.fn(),
    () => {},
    true,
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Consultar histórico'));
  const botao = [...raiz.querySelectorAll('button')].find(
    (b) => b.textContent === 'Consultar histórico',
  );
  if (!botao) throw new Error('Histórico ausente');
  botao.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('<img src=x>'));
  expect(raiz.querySelector('img')).toBeNull();
  const historico = raiz.querySelector('[data-historico]');
  if (!historico) throw new Error('Histórico ausente');
  expect(historico.querySelector('h4')?.textContent).toBe('História clínica');
  expect(historico.querySelector('dt')?.textContent).toBe('Quais sintomas foram relatados?');
  expect([...historico.querySelectorAll('dd')].map((item) => item.textContent)).toEqual([
    '<img src=x>',
    'Não se aplica',
    'Desconhecido',
    'Pendente',
  ]);
  expect(historico.textContent).toContain('Família · 01/01/2026 · Portal da família');
  expect(historico.textContent).not.toContain('[Teste]');
  expect(historico.querySelector('details')?.open).toBe(false);
  expect(historico.querySelector('details')?.textContent).toContain(
    'Identificador da conta · autor',
  );
  expect(historico.querySelector('[role="status"]')?.textContent).not.toContain('autor');
  expect(raiz.querySelector('form')).not.toBeNull();
  botao.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Não há outras versões.'));
  expect(consultarHistoricoAnamnese).toHaveBeenLastCalledWith('paciente', 2);
  expect(historico.querySelector('details')).toBeNull();
});

it('mostra o nome disponível na autoria e preserva o identificador nos detalhes', async () => {
  const raiz = document.createElement('div');
  const nomeDoUsuario = vi.fn(() => '[Teste] Joana');
  render(
    createElement(TelaAnamnese, {
      pacienteId: 'paciente',
      servico: {
        consultarAnamnese: vi.fn().mockResolvedValue(null),
        consultarHistoricoAnamnese: vi.fn().mockResolvedValue({
          versao: 3,
          criado_por_usuario_id: 'conta-1',
          secoes: [],
        }),
        salvarAnamnese: vi.fn(),
      },
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      historicoHabilitado: true,
      roteiroSugerido: [],
      nomeDoUsuario,
    }),
    { container: raiz },
  );
  fireEvent.click(await within(raiz).findByRole('button', { name: 'Consultar histórico' }));
  const autoria = await within(raiz).findByText('Autoria · Joana');
  expect(nomeDoUsuario).toHaveBeenCalledWith('conta-1');
  expect(autoria.closest('details')?.textContent).toContain('Identificador da conta · conta-1');
});

it('não oferece histórico enquanto integração não está habilitada', async () => {
  const raiz = document.createElement('div');
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue(null),
      salvarAnamnese: vi.fn(),
      consultarHistoricoAnamnese: vi.fn(),
    },
    vi.fn(),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Nenhuma pergunta registrada ainda.'));
  expect(raiz.textContent).not.toContain('Consultar histórico');
});

it('abre formulário durante consulta de disponibilidade e preserva rascunho ao habilitar histórico', async () => {
  const raiz = document.createElement('div');
  let resolver!: (valor: boolean) => void;
  const disponibilidade = new Promise<boolean>((resolve) => {
    resolver = resolve;
  });
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue(null),
      salvarAnamnese: vi.fn(),
      consultarHistoricoAnamnese: vi.fn(),
    },
    vi.fn(),
    () => {},
    disponibilidade,
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  const campo = raiz.querySelector<HTMLInputElement>('input');
  if (!campo) throw new Error('Campo ausente');
  campo.value = 'rascunho';
  resolver(true);
  await vi.waitFor(() => expect(raiz.textContent).toContain('Consultar histórico'));
  expect(campo.value).toBe('rascunho');
  expect(raiz.contains(campo)).toBe(true);
});

it('mantém formulário disponível quando consulta de disponibilidade falha', async () => {
  const raiz = document.createElement('div');
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue(null),
      salvarAnamnese: vi.fn(),
      consultarHistoricoAnamnese: vi.fn(),
    },
    vi.fn(),
    () => {},
    Promise.reject(new Error('indisponível')),
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(raiz.textContent).not.toContain('Consultar histórico');
});

it('ignora disponibilidade tardia após desmontar e trocar paciente', async () => {
  const raiz = document.createElement('div');
  let resolver!: (valor: boolean) => void;
  const disponibilidade = new Promise<boolean>((resolve) => {
    resolver = resolve;
  });
  const servico = {
    consultarAnamnese: vi.fn().mockResolvedValue(null),
    salvarAnamnese: vi.fn(),
    consultarHistoricoAnamnese: vi.fn(),
  };
  const desmontar = montarAnamnese(
    raiz,
    'paciente-antigo',
    servico,
    vi.fn(),
    () => {},
    disponibilidade,
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  desmontar();
  montarAnamnese(raiz, 'paciente-novo', servico, vi.fn());
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  resolver(true);
  await disponibilidade;
  await Promise.resolve();
  expect(raiz.textContent).not.toContain('Consultar histórico');
  expect(servico.consultarHistoricoAnamnese).not.toHaveBeenCalled();
});

it('lê o roteiro do catálogo e ignora linha torta sem derrubar a tela', () => {
  expect(
    lerRoteiroAnamnese([
      'Motivo e expectativa :: O que trouxe a família',
      'Rotina e autonomia::O que faz sozinho',
      'sem separador',
      ' :: pergunta sem seção',
      'Seção sem pergunta :: ',
      'Motivo e expectativa :: O que trouxe a família',
    ]),
  ).toEqual([
    { secao: 'Motivo e expectativa', campo: 'O que trouxe a família' },
    {
      secao: 'Rotina e autonomia',
      campo: 'O que faz sozinho',
      pergunta: {
        versao: 1,
        tipo: 'multipla',
        opcoes: ['Se alimenta', 'Se veste', 'Cuida da própria higiene', 'Organiza seus pertences'],
      },
    },
  ]);
});

it('leva à pergunta do guia sem converter a expectativa da família em síntese', async () => {
  const raiz = document.createElement('div');
  const salvar = vi.fn();
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({
        versao: 1,
        secoes: [
          {
            id: 'Motivo e expectativa',
            camposEsperados: ['Expectativa'],
            respostas: [
              {
                campo: 'Expectativa',
                estado: 'informado',
                valor: 'Passear',
                fonte: 'Família',
                data: '2026-01-01',
              },
            ],
          },
        ],
      }),
      salvarAnamnese: salvar,
    },
    vi.fn(),
    vi.fn(),
    false,
    ['Motivo e expectativa :: Expectativa'],
  );
  const acao = (texto: string) =>
    [...raiz.querySelectorAll('button')].find((botao) => botao.textContent === texto);
  await vi.waitFor(() => expect(acao('Continuar')).toBeDefined());
  const guia = acao('Continuar')?.closest('details');
  expect(guia?.open).toBe(false);
  expect(guia?.querySelector('summary')?.textContent).toContain('Complementar a entrevista');
  expect(guia?.textContent).toContain('4 perguntas disponíveis');
  expect(raiz.textContent).not.toContain('Nenhuma pendência');
  expect(raiz.querySelectorAll('fieldset')).toHaveLength(1);
  guia?.querySelector('summary')?.click();
  const escolha = guia?.querySelector('select');
  if (!escolha) throw new Error('Falta a escolha do guia');
  expect([...escolha.options].map((opcao) => opcao.text)).not.toContain('Expectativa');
  const proxima = [...escolha.options].find((opcao) => opcao.text === 'Próximos passos');
  if (!proxima) throw new Error('Falta a pergunta da síntese');
  escolha.value = proxima.value;
  acao('Continuar')?.click();
  expect(guia?.open).toBe(false);
  const nova = raiz.querySelectorAll('fieldset')[1];
  expect(nova?.closest('details')?.open).toBe(true);
  expect(nova?.querySelector('select')?.value).toBe('pendente');
  expect(nova?.querySelector('textarea')?.value).toBe('');
  expect(raiz.textContent).toContain('Seções com pendências: Síntese e prioridades');
  expect(salvar).not.toHaveBeenCalled();
});

it('oferece as perguntas do roteiro que vem do servidor, não uma lista fixa', async () => {
  const raiz = document.createElement('div');
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({ versao: 1, secoes: [] }),
      salvarAnamnese: vi.fn(),
    },
    vi.fn(),
    () => {},
    false,
    Promise.resolve(['Pontos fortes e barreiras :: O que funciona bem']),
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Adicionar O que funciona bem'));
});

it('não sugere nada quando o catálogo está vazio, e a anamnese continua utilizável', async () => {
  const raiz = document.createElement('div');
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({ versao: 1, secoes: [] }),
      salvarAnamnese: vi.fn(),
    },
    vi.fn(),
    () => {},
    false,
    Promise.resolve([]),
  );
  await vi.waitFor(() => expect(raiz.querySelector('form')).not.toBeNull());
  expect(raiz.textContent).not.toContain('Perguntas sugeridas');
  expect(raiz.textContent).toContain('Outra seção');
});

it('mantém sugestões abertas fora do rascunho até a inclusão deliberada', async () => {
  const raiz = document.createElement('div');
  const consultar = vi.fn().mockResolvedValue(null);
  const salvar = vi.fn().mockResolvedValue({ versao: 1, secoes: [] });
  const pendente = vi.fn();
  montarAnamnese(
    raiz,
    'paciente',
    { consultarAnamnese: consultar, salvarAnamnese: salvar },
    vi.fn(),
    pendente,
    false,
    ['História :: Pergunta do roteiro'],
  );
  await vi.waitFor(() => expect(raiz.querySelector('summary')?.textContent).toBe('História'));
  const grupo = raiz.querySelector('details');
  if (!grupo) throw new Error('Seção de História ausente.');
  expect(grupo.open).toBe(false);
  grupo.open = true;
  expect(raiz.querySelector('fieldset')).toBeNull();
  expect(consultar).toHaveBeenCalledOnce();
  expect(salvar).not.toHaveBeenCalled();
  expect(pendente).not.toHaveBeenCalled();
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() =>
    expect(salvar).toHaveBeenCalledWith(
      'paciente',
      { versao_esperada: 0, secoes: [] },
      expect.any(String),
    ),
  );
});

it('salva o passo de História preservando as respostas gravadas da Síntese', async () => {
  const raiz = document.createElement('div');
  const respostaSintese = {
    id: 'Síntese e prioridades',
    camposEsperados: ['Próximos passos'],
    respostas: [
      {
        campo: 'Próximos passos',
        estado: 'informado' as const,
        valor: 'Rever a rotina fictícia',
        fonte: 'Família',
        data: '2026-12-07',
      },
    ],
  };
  const historia = { id: 'História clínica', camposEsperados: ['Acompanhamentos'], respostas: [] };
  const ler = vi.fn().mockResolvedValue({ versao: 3, secoes: [historia, respostaSintese] });
  const gravar = vi.fn().mockResolvedValue({ versao: 4, secoes: [historia, respostaSintese] });
  const aoSalvarNoGuia = vi.fn();
  render(
    createElement(TelaAnamnese, {
      pacienteId: 'paciente',
      servico: { consultarAnamnese: ler, salvarAnamnese: gravar },
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      historicoHabilitado: false,
      roteiroSugerido: [],
      passoCadastro: 'historia',
      aoSalvarNoGuia,
    }),
    { container: raiz },
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('História clínica — Acompanhamentos'));
  expect(raiz.textContent).not.toContain('Próximos passos');
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(aoSalvarNoGuia).toHaveBeenCalledTimes(1));
  expect(gravar.mock.calls[0]?.[1]).toEqual({
    versao_esperada: 3,
    secoes: [
      { ...historia, respostas: [{ campo: 'Acompanhamentos', estado: 'pendente' }] },
      respostaSintese,
    ],
  });
});

it('no guia, troca sugestões pela faixa atual e mantém respostas de uma faixa anterior', async () => {
  const raiz = document.createElement('div');
  render(
    createElement(TelaAnamnese, {
      pacienteId: 'paciente',
      passoCadastro: 'funcionalidade',
      roteiroSugerido: [
        'Funcionalidade :: Rotina',
        'adolescente | Funcionalidade :: Preferências de estudo',
        'infantil | Funcionalidade :: Brincadeira',
      ],
      servico: {
        consultarAnamneseParaFicha: vi.fn().mockResolvedValue({
          podeEditar: true,
          faixa: 'adolescente',
          dados: {
            versao: 3,
            secoes: [
              {
                id: 'Funcionalidade',
                camposEsperados: ['Brincadeira'],
                respostas: [
                  {
                    campo: 'Brincadeira',
                    estado: 'informado',
                    valor: 'Resposta preservada',
                    fonte: 'Informante fictício',
                    data: '2026-01-01',
                  },
                ],
              },
            ],
          },
        }),
        salvarAnamnese: vi.fn(),
      },
      historicoHabilitado: false,
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
    }),
    { container: raiz },
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Preferências de estudo'));
  expect(raiz.textContent).toContain('Funcionalidade — Rotina');
  expect(raiz.querySelector('textarea')?.value).toBe('Resposta preservada');
  expect(raiz.textContent?.match(/Funcionalidade — Brincadeira/g)).toHaveLength(2);
});

it('usa o roteiro comum e avisa quando o nascimento está indisponível', async () => {
  const raiz = document.createElement('div');
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamneseParaFicha: vi
        .fn()
        .mockResolvedValue({ dados: null, podeEditar: true, faixa: null }),
      salvarAnamnese: vi.fn(),
    },
    vi.fn(),
    () => {},
    false,
    ['Funcionalidade :: Rotina', 'adulto | Funcionalidade :: Trabalho'],
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Nascimento indisponível'));
  expect(raiz.textContent).toContain('Adicionar Rotina');
  expect(raiz.textContent).not.toContain('Trabalho');
});

it('usa o padrão da faixa com catálogo ativo sem uma substituição válida', () => {
  const padrao = {
    secao: 'Funcionalidade',
    campo: 'Trabalho e participação social',
    sugestao_etaria: true,
  };
  expect(lerRoteiroAnamnese(['infantil | Funcionalidade :: Brincadeira'], 'adulto')).toContainEqual(
    padrao,
  );
  expect(
    lerRoteiroAnamnese(['adulto | :: Trabalho', 'adulto | Funcionalidade :: '], 'adulto'),
  ).toContainEqual(padrao);
  expect(lerRoteiroAnamnese([], 'adulto')).toEqual([]);
  expect(
    lerRoteiroAnamnese(
      ['Funcionalidade :: Trabalho', 'adulto | Funcionalidade :: Trabalho'],
      'adulto',
    ),
  ).toEqual([{ secao: 'Funcionalidade', campo: 'Trabalho' }]);
});

it('só marca origem etária ao salvar uma pergunta adicionada pelo roteiro', async () => {
  const raiz = document.createElement('div');
  const salvar = vi.fn().mockResolvedValue({ versao: 1, secoes: [] });
  montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamneseParaFicha: vi
        .fn()
        .mockResolvedValue({ dados: null, podeEditar: true, faixa: 'adulto' }),
      salvarAnamnese: salvar,
    },
    vi.fn(),
    () => {},
    false,
    ['Funcionalidade :: Rotina', 'adulto | Funcionalidade :: Trabalho'],
  );
  await vi.waitFor(() => expect(raiz.textContent).toContain('Adicionar Trabalho'));
  const adicionarTodas = Array.from(raiz.querySelectorAll('button')).find(
    (botao) => botao.textContent?.trim() === 'Adicionar todas as sugeridas',
  );
  if (!adicionarTodas) throw new Error('Ação indisponível');
  adicionarTodas.click();
  raiz.querySelector('form')?.requestSubmit();
  await vi.waitFor(() => expect(salvar).toHaveBeenCalledTimes(1));
  expect(salvar.mock.calls[0]?.[1].secoes[0].respostas).toEqual([
    { campo: 'Rotina', estado: 'pendente' },
    { campo: 'Trabalho', estado: 'pendente', sugestao_etaria: true },
  ]);
});

it('conta no guia o mínimo Quem encaminhou mesmo sem a marca de esperado', async () => {
  const raiz = document.createElement('div');
  render(
    createElement(TelaAnamnese, {
      pacienteId: 'paciente',
      passoCadastro: 'historia',
      roteiroSugerido: ['adolescente | Funcionalidade :: Escola'],
      servico: {
        consultarAnamneseParaFicha: vi.fn().mockResolvedValue({
          podeEditar: true,
          faixa: 'adolescente',
          dados: {
            versao: 1,
            secoes: [
              {
                id: 'Identificação e contexto',
                camposEsperados: [],
                respostas: [
                  { campo: 'Quem encaminhou', estado: 'pendente', sugestao_etaria: true },
                ],
              },
            ],
          },
        }),
        salvarAnamnese: vi.fn(),
      },
      historicoHabilitado: false,
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
    }),
    { container: raiz },
  );
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Seções com pendências: Identificação e contexto'),
  );
});

it('lê a versão salva e copia a entrevista só para a nova resposta escolhida, sem sobrescrever rascunhos', async () => {
  const raiz = document.createElement('div');
  const anterior = {
    campo: 'Preferência',
    estado: 'informado',
    valor: 'Leitura',
    fonte: 'Registro anterior',
    data: '2026-02-08',
  };
  const salvarAnamnese = vi.fn().mockResolvedValue({ versao: 5, secoes: [] });
  const desmontar = montarAnamnese(
    raiz,
    'paciente',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({
        versao: 4,
        criado_em: '2026-12-09T11:00:00Z',
        secoes: [
          {
            id: 'Rotina',
            camposEsperados: ['Preferência', 'Atividade', 'Horário', 'Restrição'],
            respostas: [anterior],
          },
        ],
      }),
      salvarAnamnese,
    },
    vi.fn(),
  );
  try {
    await vi.waitFor(() => expect(raiz.querySelector('dl')?.textContent).toContain('Leitura'));
    expect(raiz.querySelector('.leitura-anamnese details')?.textContent).toContain(
      'Registro anterior · 08/02/2026',
    );
    const editar = [...raiz.querySelectorAll('button')].find(
      (b) => b.textContent === 'Editar respostas',
    );
    if (!editar) throw new Error('Edição indisponível');
    editar.click();
    await vi.waitFor(() => expect(raiz.querySelector('.leitura-anamnese')).toBeNull());
    expect(raiz.textContent).toContain('Última revisão em 09/12/2026');
    expect(raiz.textContent).toContain('4 perguntas · 3 pendências');
    const [antiga, primeira, segunda, terceira] = raiz.querySelectorAll('fieldset');
    if (!antiga || !primeira || !segunda || !terceira) throw new Error('Faltam perguntas');
    const acao = (grupo: Element, texto: string) => {
      const botao = [...grupo.querySelectorAll('button')].find((no) => no.textContent === texto);
      if (!botao) throw new Error(texto);
      botao.click();
    };
    const preencher = (grupo: Element, estado: string) => {
      const seletor = grupo.querySelector('select');
      if (!seletor) throw new Error('Estado ausente');
      seletor.value = estado;
      seletor.dispatchEvent(new Event('change', { bubbles: true }));
    };
    preencher(primeira, 'desconhecido');
    preencher(segunda, 'nao_se_aplica');
    preencher(terceira, 'informado');
    const fonte = primeira.querySelector<HTMLInputElement>('input[id^=anamnese-fonte-]');
    const data = primeira.querySelector<HTMLInputElement>('input[type=date]');
    const personalizada = terceira.querySelector<HTMLInputElement>('input[id^=anamnese-fonte-]');
    if (!fonte || !data || !personalizada) throw new Error('Campos da entrevista ausentes');
    fonte.value = 'Entrevista fictícia';
    data.value = '2026-12-10';
    personalizada.value = 'Outra fonte';
    acao(primeira, 'Reutilizar fonte e data na entrevista');
    await vi.waitFor(() => expect(segunda.textContent).toContain('Aplicar a esta resposta'));
    expect(antiga.textContent).not.toContain('Aplicar a esta resposta');
    expect(segunda.querySelector('input')?.value).toBe('');
    acao(terceira, 'Aplicar a esta resposta');
    expect(personalizada.value).toBe('Outra fonte');
    expect(terceira.querySelector<HTMLInputElement>('input[type=date]')?.value).toBe('');
    acao(segunda, 'Aplicar a esta resposta');
    await vi.waitFor(() =>
      expect(segunda.querySelector<HTMLInputElement>('input[id$="-texto"]')?.value).toBe(
        '10/12/2026',
      ),
    );
    preencher(terceira, 'pendente');
    raiz.querySelector('form')?.requestSubmit();
    await vi.waitFor(() => expect(salvarAnamnese).toHaveBeenCalledOnce());
    expect(salvarAnamnese.mock.calls[0]?.[1].secoes[0].respostas).toEqual([
      anterior,
      {
        campo: 'Atividade',
        estado: 'desconhecido',
        fonte: 'Entrevista fictícia',
        data: '2026-12-10',
      },
      {
        campo: 'Horário',
        estado: 'nao_se_aplica',
        fonte: 'Entrevista fictícia',
        data: '2026-12-10',
      },
      { campo: 'Restrição', estado: 'pendente' },
    ]);
  } finally {
    desmontar();
  }
});

it('grava caixas, rádio e estados sem interpretar a resposta pelo novo roteiro ao reabrir', async () => {
  const raiz = document.createElement('div');
  const roteiro = [
    'Rotina :: Apoio :: @multipla :: Banho | Alimentação | Lembretes',
    'Rotina :: Autonomia :: @unica :: Algumas etapas | Varia no dia',
    'Rotina :: Observações :: @texto :: Ficou mais quieta quando a rotina mudou.',
  ];
  const servico = {
    consultarAnamnese: vi.fn().mockResolvedValue(null),
    salvarAnamnese: vi.fn<ComponentProps<typeof TelaAnamnese>['servico']['salvarAnamnese']>(
      async (_id, entrada) => ({ versao: 1, secoes: entrada.secoes }),
    ),
  };
  const desmontar = montarAnamnese(raiz, 'paciente', servico, vi.fn(), undefined, false, roteiro);
  const botao = (texto: string) =>
    [...raiz.querySelectorAll('button')].find((no) => no.textContent?.trim() === texto);
  await vi.waitFor(() => expect(botao('Adicionar Apoio')).toBeDefined());
  expect(raiz.querySelector('details')?.open).toBe(false);
  raiz.querySelector('summary')?.click();
  for (const campo of ['Apoio', 'Autonomia', 'Observações']) botao(`Adicionar ${campo}`)?.click();

  expect(raiz.querySelectorAll('input:checked')).toHaveLength(0);
  expect(raiz.querySelector('textarea')?.placeholder).toContain('Ficou mais quieta');
  for (const [indice, estado] of [...raiz.querySelectorAll('fieldset select')].entries()) {
    estado.value = indice === 2 ? 'desconhecido' : 'informado';
    estado.dispatchEvent(new Event('change', { bubbles: true }));
  }
  for (const fonte of raiz.querySelectorAll<HTMLInputElement>('input[id^="anamnese-fonte-"]'))
    fonte.value = 'Entrevista fictícia';
  for (const data of raiz.querySelectorAll<HTMLInputElement>('input[id^="anamnese-data-"]'))
    data.value = '2026-12-27';

  const caixas = raiz.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
  caixas[0]?.click();
  caixas[2]?.click();
  const radios = raiz.querySelectorAll<HTMLInputElement>('input[type=radio]');
  radios[0]?.click();
  radios[1]?.click();
  raiz
    .querySelector('form')
    ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

  await vi.waitFor(() => expect(raiz.textContent).toContain('Anamnese salva.'));
  const salvo = await servico.salvarAnamnese.mock.results[0]?.value;
  expect(salvo?.secoes[0]?.respostas).toMatchObject([
    { campo: 'Apoio', estado: 'informado', valor: 'Banho\nLembretes', escolhas: [0, 2] },
    { campo: 'Autonomia', estado: 'informado', valor: 'Varia no dia', escolhas: [1] },
    {
      campo: 'Observações',
      estado: 'desconhecido',
      fonte: 'Entrevista fictícia',
      data: '2026-12-27',
    },
  ]);
  desmontar();

  const reaberta = document.createElement('div');
  servico.consultarAnamnese.mockResolvedValue(salvo);
  montarAnamnese(reaberta, 'paciente', servico, vi.fn(), undefined, false, [
    'Rotina :: Apoio :: @multipla :: Outra | Nova',
  ]);
  await vi.waitFor(() =>
    expect(reaberta.querySelectorAll('input[type=checkbox]:checked')).toHaveLength(2),
  );
  expect(reaberta.textContent).toContain('Lembretes');
  expect(reaberta.querySelectorAll('input[type=checkbox]')).toHaveLength(3);
  expect(reaberta.querySelector('input[type=radio]:checked')?.getAttribute('value')).toBe('1');
});

it.each([
  [undefined, 'unica', 'radio'],
  ['funcionalidade', 'multipla', 'checkbox'],
] as const)(
  'abre e descreve a primeira escolha inválida (%s, %s)',
  async (passoCadastro, tipo, controle) => {
    const salvarAnamnese = vi.fn();
    const tela = render(
      createElement(TelaAnamnese, {
        pacienteId: 'paciente',
        passoCadastro,
        servico: {
          consultarAnamnese: async () => ({
            versao: 1,
            secoes: [
              {
                id: 'Funcionalidade',
                camposEsperados: ['Apoio'],
                respostas: [
                  {
                    campo: 'Apoio',
                    estado: 'pendente',
                    pergunta: { versao: 1, tipo, opcoes: ['Em casa', 'Na escola'] },
                  },
                ],
              },
            ],
          }),
          salvarAnamnese,
        },
        acessoPerdido: vi.fn(),
        alteracaoPendente: vi.fn(),
        historicoHabilitado: false,
        roteiroSugerido: [],
      }),
    );
    try {
      const estado = await tela.findByLabelText('Estado', { selector: 'select' });
      if (!(estado instanceof HTMLSelectElement)) throw new Error('Estado indisponível.');
      estado.value = 'informado';
      estado.dispatchEvent(new Event('change', { bubbles: true }));
      tela.container
        .querySelector('form')
        ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      const primeiraOpcao = tela.getByRole(controle, { name: 'Em casa' });
      expect(document.activeElement).toBe(primeiraOpcao);
      if (!passoCadastro) expect(primeiraOpcao.closest('details')?.open).toBe(true);
      const grupo = primeiraOpcao.closest('fieldset');
      expect(grupo?.getAttribute('aria-invalid')).toBe('true');
      expect(grupo?.querySelector('legend')?.textContent).toContain('Obrigatório');
      const descritor = primeiraOpcao.getAttribute('aria-describedby') ?? '';
      expect(document.getElementById(descritor)?.textContent).toContain('opção');
      expect(grupo?.getAttribute('aria-describedby')).toBe(descritor);
      expect(salvarAnamnese).not.toHaveBeenCalled();

      primeiraOpcao.click();
      await vi.waitFor(() => expect(grupo?.hasAttribute('aria-invalid')).toBe(false));
    } finally {
      tela.unmount();
    }
  },
);

it('associa o exemplo de observação e o erro à área de resposta do guia', async () => {
  const roteiro = lerRoteiroAnamnese(['História e marcos :: Percurso até aqui']);
  const pergunta = roteiro[0]?.pergunta;
  if (pergunta?.tipo !== 'texto') throw new Error('Exemplo de observação ausente.');
  const tela = render(
    createElement(TelaAnamnese, {
      pacienteId: 'paciente',
      passoCadastro: 'historia',
      servico: {
        consultarAnamnese: async () => ({
          versao: 1,
          secoes: [
            {
              id: 'História e marcos',
              camposEsperados: ['Percurso até aqui'],
              respostas: [{ campo: 'Percurso até aqui', estado: 'pendente', pergunta }],
            },
          ],
        }),
        salvarAnamnese: vi.fn(),
      },
      acessoPerdido: vi.fn(),
      alteracaoPendente: vi.fn(),
      historicoHabilitado: false,
      roteiroSugerido: [],
    }),
  );
  try {
    const estado = await tela.findByLabelText<HTMLSelectElement>('Estado', { selector: 'select' });
    estado.value = 'informado';
    estado.dispatchEvent(new Event('change', { bubbles: true }));
    tela.container
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    const resposta = tela.getByRole('textbox', { name: /Resposta/ });
    expect(document.activeElement).toBe(resposta);
    expect(resposta.getAttribute('placeholder')).toBe(`ex.: ${pergunta.exemplo}`);
    expect(resposta.getAttribute('aria-required')).toBe('true');
    expect(resposta.getAttribute('aria-invalid')).toBe('true');
    const descritores = resposta.getAttribute('aria-describedby')?.split(' ') ?? [];
    const descricoes = descritores.map((id) => document.getElementById(id)?.textContent);
    expect(descricoes.join(' ')).toContain(pergunta.exemplo);
    expect(descricoes).toContain('Preencha a resposta.');
  } finally {
    tela.unmount();
  }
});

it('exibe a síntese legada no topo e ordena seções preenchidas antes das sugestões vazias', async () => {
  const pendente = vi.fn();
  const tela = render(
    createElement(TelaAnamnese, {
      pacienteId: 'paciente',
      servico: {
        consultarAnamnese: vi.fn().mockResolvedValue({
          versao: 1,
          secoes: [
            {
              id: '[TESTE] Síntese do case manager',
              camposEsperados: [],
              respostas: [
                {
                  campo: 'Resumo',
                  estado: 'informado',
                  valor: 'Exemplo fictício',
                  fonte: 'Equipe',
                  data: '2026-12-07',
                },
              ],
            },
          ],
        }),
        salvarAnamnese: vi.fn(),
      },
      acessoPerdido: vi.fn(),
      roteiroSugerido: ['Rotina :: Pergunta vazia'],
      alteracaoPendente: pendente,
      historicoHabilitado: false,
    }),
  );
  try {
    (await tela.findByRole('button', { name: 'Editar respostas' })).click();
    const titulo = await tela.findByText('Síntese registrada');
    expect(titulo.closest('header')?.textContent).toContain('Exemplo fictício');
    const atalho = tela.getByRole('button', { name: 'Ir à matriz de autonomia' });
    expect(atalho.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const indice = tela.getByRole('combobox', {
      name: 'Ir para uma seção da entrevista',
    }) as HTMLSelectElement;
    expect(indice.options[2]?.textContent).toContain('Rotina');
    indice.selectedIndex = 2;
    indice.dispatchEvent(new Event('input', { bubbles: true }));
    indice.dispatchEvent(new Event('change', { bubbles: true }));
    expect(indice.value).toBe('');
    const grupos = tela.container.querySelectorAll<HTMLDetailsElement>('.anamnese-grupo > details');
    expect(grupos[1]?.open).toBe(true);
    expect(grupos[1]?.querySelector('summary')?.textContent).toContain('Rotina');
    expect(pendente).not.toHaveBeenCalledWith(true);
    atalho.click();
    expect(tela.container.querySelector('details.autonomia')?.open).toBe(true);
    expect(tela.container.querySelector('.anamnese-grupo summary')?.textContent).toContain(
      'Síntese do case manager',
    );
  } finally {
    tela.unmount();
  }
});

it('oferece listas apenas no vazio, preserva o texto antigo e reabre a primeira opção com índice zero', async () => {
  const raiz = document.createElement('div');
  const antiga = {
    campo: 'Adesão',
    estado: 'informado',
    valor: 'Resposta original livre',
    fonte: 'Entrevista anterior',
    data: '2026-12-21',
  };
  const pendente = { campo: 'Serviços', estado: 'pendente' };
  const servico = {
    consultarAnamnese: vi.fn().mockResolvedValue({
      versao: 1,
      secoes: [
        {
          id: 'Rotina',
          camposEsperados: ['Adesão', 'Frequência', 'Serviços'],
          respostas: [antiga, pendente],
        },
      ],
    }),
    salvarAnamnese: vi.fn<ComponentProps<typeof TelaAnamnese>['servico']['salvarAnamnese']>(
      async (_id, entrada) => ({ versao: 2, secoes: entrada.secoes }),
    ),
  };
  const desmontar = montarAnamnese(raiz, 'paciente', servico, vi.fn(), undefined, false, [
    'Rotina :: Adesão :: @unica :: Total | Parcial | Nenhuma | Variável',
    'Rotina :: Frequência :: @unica :: Diária | Semanal | Quinzenal | Mensal',
    'Rotina :: Serviços :: @multipla :: Escola | Transporte',
  ]);
  try {
    const lista = () => raiz.querySelector<HTMLSelectElement>('select[id^="anamnese-valor-"]');
    await vi.waitFor(() => expect(lista()).toBeTruthy());
    iniciarEdicao(raiz);
    expect(raiz.querySelector('textarea')?.value).toBe(antiga.valor);
    expect(raiz.querySelectorAll('input[type=checkbox]')).toHaveLength(2);
    const campo = lista()?.closest('fieldset');
    const estado = campo?.querySelector<HTMLSelectElement>('select[id^="anamnese-estado-"]');
    const fonte = campo?.querySelector<HTMLInputElement>('input[id^="anamnese-fonte-"]');
    const data = campo?.querySelector<HTMLInputElement>('input[id^="anamnese-data-"]');
    const resposta = lista();
    if (!estado || !fonte || !data || !resposta) throw new Error('Controle ausente');
    expect(resposta.value).toBe('');
    estado.value = 'informado';
    estado.dispatchEvent(new Event('change', { bubbles: true }));
    resposta.value = '0';
    resposta.dispatchEvent(new Event('change', { bubbles: true }));
    fonte.value = 'Entrevista';
    data.value = '2026-12-29';
    raiz
      .querySelector('form')
      ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(raiz.textContent).toContain('Anamnese salva.'));
    const salvas = (await servico.salvarAnamnese.mock.results[0]?.value)?.secoes[0]?.respostas;
    expect(salvas?.[0]).toEqual(antiga);
    expect(salvas?.find((r) => r.campo === 'Frequência')).toMatchObject({
      campo: 'Frequência',
      valor: 'Diária',
      escolhas: [0],
      pergunta: { tipo: 'unica' },
    });
    expect(salvas?.find((r) => r.campo === 'Serviços')).toEqual(pendente);
    expect(lista()?.value).toBe('0');
  } finally {
    desmontar();
  }
});

it('aplica a origem por seção ou entrevista sem completar ausências nem substituir dados parciais', async () => {
  const raiz = document.createElement('div');
  const pendente = vi.fn();
  const registros = [
    { id: 'Rotina', camposEsperados: ['Fonte', 'Atividade', 'Vazio', 'Parcial'], respostas: [] },
    {
      id: 'Rede',
      camposEsperados: ['Apoio', 'Outra data', 'Anterior'],
      respostas: [
        { campo: 'Anterior', estado: 'desconhecido', fonte: 'Histórico', data: '2026-01-01' },
      ],
    },
  ];
  const desmontar = montarAnamnese(
    raiz,
    'teste',
    {
      consultarAnamnese: vi.fn().mockResolvedValue({ versao: 1, secoes: registros }),
      salvarAnamnese: vi.fn(),
    },
    vi.fn(),
    pendente,
  );
  try {
    await vi.waitFor(() => expect(raiz.textContent).toContain('Editar respostas'));
    iniciarEdicao(raiz);
    const grupo = (nome: string) => {
      const no = Array.from(raiz.querySelectorAll('fieldset')).find(
        (c) => c.querySelector('legend')?.textContent === nome,
      );
      if (!no) throw Error(nome);
      return no;
    };
    const campo = (nome: string, seletor: string) => {
      const no = grupo(nome).querySelector<HTMLInputElement>(seletor);
      if (!no) throw Error(seletor);
      return no;
    };
    const fonte = (nome: string) => campo(nome, 'input[id^="anamnese-fonte-"]');
    const data = (nome: string) => campo(nome, 'input[type=date]');
    const estado = (nome: string) => campo(nome, 'select');
    const secao = grupo('Rotina — Fonte').closest('details');
    if (!secao) throw Error('Seção ausente');
    const ativar = (texto: string) => {
      const botao = Array.from(secao.querySelectorAll('button')).find(
        (b) => b.textContent === texto,
      );
      if (!botao) throw Error(texto);
      fireEvent.click(botao);
    };
    fireEvent.input(campo('Rotina — Fonte', 'textarea'), { target: { value: 'Relato' } });
    expect(estado('Rotina — Fonte').value).toBe('informado');
    fireEvent.input(fonte('Rotina — Fonte'), { target: { value: 'Entrevista' } });
    data('Rotina — Fonte').value = '2026-12-10';
    fireEvent.change(estado('Rotina — Atividade'), { target: { value: 'desconhecido' } });
    fireEvent.change(estado('Rotina — Parcial'), { target: { value: 'informado' } });
    fireEvent.input(campo('Rotina — Parcial', 'textarea'), { target: { value: 'Outra' } });
    fonte('Rotina — Parcial').value = 'Família';
    fireEvent.change(estado('Rede — Apoio'), { target: { value: 'nao_se_aplica' } });
    fireEvent.change(estado('Rede — Outra data'), { target: { value: 'desconhecido' } });
    const parcial = campo('Rede — Outra data', 'input[id$="-texto"]');
    fireEvent.change(parcial, { target: { value: '03/1' } });
    expect(parcial.value).toBe('03/1');
    ativar('Reutilizar fonte e data na entrevista');
    expect(fonte('Rotina — Atividade').value).toBe('');
    expect(raiz.querySelector('form [role=status]')?.textContent).toContain('disponíveis');
    ativar('Aplicar nesta seção');
    expect(fonte('Rotina — Atividade').value).toBe('Entrevista');
    expect(estado('Rotina — Atividade').value).toBe('desconhecido');
    expect(fonte('Rede — Apoio').value).toBe('');
    ativar('Aplicar em toda a entrevista');
    expect(estado('Rede — Apoio').value).toBe('nao_se_aplica');
    expect(data('Rede — Apoio').value).toBe('2026-12-10');
    expect(estado('Rotina — Vazio').value).toBe('pendente');
    expect(fonte('Rotina — Vazio').value).toBe('');
    expect(fonte('Rotina — Parcial').value).toBe('Família');
    expect(data('Rotina — Parcial').value).toBe('');
    expect(fonte('Rede — Outra data').value).toBe('');
    expect(parcial.value).toBe('03/1');
    expect(fonte('Rede — Anterior').value).toBe('Histórico');
    expect(pendente).toHaveBeenCalledWith(true);
  } finally {
    desmontar();
  }
});
