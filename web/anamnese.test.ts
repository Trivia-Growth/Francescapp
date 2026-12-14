// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { it, expect, vi } from 'vitest';
import { TelaAnamnese } from './anamnese.js';
import { lerRoteiroAnamnese } from '../packages/contracts/src/roteiro-anamnese.js';
import { FalhaApi } from './api.js';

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
  const estado = raiz.querySelector('select') as HTMLSelectElement;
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
  expect(raiz.textContent).toContain('Nenhuma pendência identificada nos campos informados.');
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
    expect(raiz.querySelector('select, textarea, button[type=submit]')).toBeNull();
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
                  origem_pre_anamnese: origem,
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
          id: 'História',
          camposEsperados: ['Relato'],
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
  expect(raiz.querySelector('form')).not.toBeNull();
  botao.click();
  await vi.waitFor(() => expect(raiz.textContent).toContain('Não há outras versões.'));
  expect(consultarHistoricoAnamnese).toHaveBeenLastCalledWith('paciente', 2);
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
    { secao: 'Rotina e autonomia', campo: 'O que faz sozinho' },
  ]);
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
