// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { Anamnese } from '../packages/contracts/src/anamnese.js';
import type { ResponsaveisTarefas } from '../packages/contracts/src/tarefa-atribuicao.js';
import { FalhaApi } from './api.js';
import { hashFicha } from './ficha-paciente.js';
import { TelaVisaoCaso, type FontesVisaoCaso } from './visao-caso.js';

function montarVisaoCaso(
  raiz: HTMLElement,
  paciente: ComponentProps<typeof TelaVisaoCaso>['paciente'],
  fontes: ComponentProps<typeof TelaVisaoCaso>['fontes'],
  acessoPerdido: ComponentProps<typeof TelaVisaoCaso>['acessoPerdido'],
) {
  const painel = render(createElement(TelaVisaoCaso, { paciente, fontes, acessoPerdido }), {
    container: raiz,
  });
  return () => painel.rerender(null);
}

const id = '10000000-0000-4000-8000-000000000001';
const paciente = { id, nome: 'Helena Fictícia', nome_preferencia: 'Lena' };

let raiz: HTMLElement;
let desmontarAtual: (() => void) | undefined;
beforeEach(() => {
  document.body.innerHTML = '<div id="raiz"></div>';
  raiz = document.getElementById('raiz') as HTMLElement;
  desmontarAtual = undefined;
});

const objetivo = (descricao: string, estado: string, data = '2026-11-02T12:00:00Z') => ({
  objetivo_id: id,
  versao: 1,
  data,
  objetivo: {
    descricao,
    area: 'rotina',
    responsavel: 'Equipe',
    situacaoInicial: 'inicial',
    observacaoProgresso: 'nenhuma',
    dataRevisao: '2026-12-01',
    estado,
  },
});
const tarefa = (descricao: string, estado: string, data = '2026-11-05T12:00:00Z') => ({
  tarefa_id: id,
  versao: 1,
  ator_usuario_id: id,
  data,
  tarefa: { descricao, responsavel: 'Equipe', prazo: '2026-11-20', prioridade: 'alta', estado },
});
const anamnese = {
  versao: 1,
  criado_em: '2026-11-03T12:00:00Z',
  secoes: [
    {
      id: 'Rotina',
      camposEsperados: ['sono', 'alimentacao'],
      respostas: [
        {
          campo: 'sono',
          estado: 'informado',
          valor: 'regular',
          fonte: 'familia',
          data: '2026-11-01',
        },
      ],
    },
    {
      id: 'Saúde',
      camposEsperados: ['alergias'],
      respostas: [
        { campo: 'alergias', estado: 'nao_se_aplica', fonte: 'familia', data: '2026-11-01' },
      ],
    },
  ],
};

const fontes = (parcial: Record<string, unknown> = {}) =>
  ({
    objetivos: {
      consultarObjetivos: async () => ({
        itens: [
          objetivo('Caminhar todos os dias', 'em andamento'),
          objetivo('Objetivo já encerrado', 'encerrado'),
        ],
        proximo_cursor: null,
      }),
    },
    tarefas: {
      consultarTarefas: async () => [
        tarefa('Ligar para a família', 'pendente'),
        tarefa('Tarefa concluída', 'concluida'),
      ],
    },
    anamnese: { consultarAnamnese: async () => anamnese },
    ...parcial,
  }) as unknown as FontesVisaoCaso;

const bloco = (nome: string) => raiz.querySelector(`[data-bloco="${nome}"]`) as HTMLElement;
const aguardar = () => new Promise((resolve) => setTimeout(resolve, 0));

it.each([false, true])(
  'preserva o sinal e só oferece ajuste da frequência a quem pode editar (%s)',
  async (podeEditar) => {
    desmontarAtual = montarVisaoCaso(
      raiz,
      paciente,
      {
        pendencias: {
          consultar: async () => ({
            paciente_id: id,
            estado: 'informacao_insuficiente',
            acordo: null,
            ultima_atualizacao_em: null,
            pendencias: [],
            perfil_escrita_acordo: podeEditar,
          }),
        },
      },
      vi.fn(),
    );
    await vi.waitFor(() =>
      expect(bloco('pendencias').textContent).toContain('Frequência a combinar'),
    );
    expect(
      bloco('pendencias').querySelector(`a[href="${hashFicha(id, 'pendencias')}"]`),
    ).toBeTruthy();
    const atalho = bloco('pendencias').querySelector(`a[href="${hashFicha(id, 'preferencias')}"]`);
    if (podeEditar) expect(atalho?.textContent).toContain('Preferências do caso');
    else {
      expect(atalho).toBeNull();
      expect(bloco('pendencias').textContent).toContain('Falta combinar a frequência');
    }
  },
);

it('mostra somente respostas informadas do motivo e do foco nos campos de origem', async () => {
  const informado = (campo: string, valor: string) =>
    ({ campo, valor, estado: 'informado', fonte: 'Equipe', data: '2026-11-01' }) as const;
  const registro: Anamnese = {
    versao: 1,
    secoes: [
      {
        id: 'Identificação e contexto',
        camposEsperados: ['Demanda'],
        respostas: [{ campo: 'Demanda', estado: 'pendente' }],
      },
      {
        id: 'Motivo e expectativa',
        camposEsperados: ['O que trouxe a família'],
        respostas: [informado('O que trouxe a família', 'Organizar a rotina da manhã.')],
      },
      {
        id: 'Síntese e prioridades',
        camposEsperados: ['Objetivos', 'Potencialidades'],
        respostas: [
          informado('Objetivos', 'Combinar as transições com a família.'),
          informado('Potencialidades', 'Outro relato da Anamnese.'),
          { campo: 'Prioridades', estado: 'pendente' },
        ],
      },
      {
        id: 'História clínica',
        camposEsperados: ['Objetivos'],
        respostas: [informado('Objetivos', 'Mesmo rótulo em outra seção.')],
      },
    ],
  };
  montarVisaoCaso(
    raiz,
    paciente,
    { anamnese: { consultarAnamnese: async () => registro } },
    () => false,
  );
  await vi.waitFor(() => expect(bloco('anamnese').textContent).toContain('Combinar as transições'));
  expect(bloco('anamnese').textContent).toContain('Organizar a rotina da manhã.');
  expect(bloco('anamnese').textContent).toContain('Motivo e expectativa · O que trouxe a família');
  expect(bloco('anamnese').textContent).toContain('Fonte: Equipe · 01/11/2026');
  expect(bloco('anamnese').textContent).toContain('Síntese e prioridades · Objetivos');
  expect(raiz.textContent).not.toContain('Outro relato da Anamnese.');
  expect(raiz.textContent).not.toContain('Mesmo rótulo em outra seção.');
});

it('mantém separados motivo, expectativa, resumo e alertas do roteiro legado', async () => {
  const informado = (campo: string, valor: string) =>
    ({ campo, valor, estado: 'informado', fonte: 'Equipe', data: '2026-11-01' }) as const;
  const registro: Anamnese = {
    versao: 1,
    secoes: [
      {
        id: '[TESTE] Motivo e expectativa',
        camposEsperados: ['O que trouxe a família', 'Expectativa'],
        respostas: [
          informado('O que trouxe a família', 'Adaptar a rotina após a mudança.'),
          informado('Expectativa', 'Retomar as aulas imediatamente.'),
        ],
      },
      {
        id: '[TESTE] Síntese do case manager',
        camposEsperados: ['Resumo', 'Alertas'],
        respostas: [
          informado('Resumo', 'A família está em adaptação.'),
          informado('Alertas', 'A família relatou insônia.'),
        ],
      },
    ],
  };
  montarVisaoCaso(
    raiz,
    paciente,
    fontes({ anamnese: { consultarAnamnese: async () => registro } }),
    () => false,
  );
  await vi.waitFor(() => expect(bloco('anamnese').textContent).toContain('Caminhar todos os dias'));
  expect(bloco('anamnese').textContent).toContain('O que motivou o acompanhamento?');
  expect(bloco('anamnese').textContent).not.toContain('[TESTE]');
  expect(bloco('anamnese').textContent).toContain('Adaptar a rotina após a mudança.');
  expect(bloco('anamnese').textContent).toContain('A família está em adaptação.');
  expect(bloco('anamnese').textContent).toContain('A família relatou insônia.');
  expect(bloco('anamnese').textContent).not.toContain('Retomar as aulas imediatamente.');
  expect(bloco('anamnese').textContent).toContain('Objetivo em andamento no Plano de cuidado');
});

it('reaproveita a leitura do Plano no topo e na lista de objetivos', async () => {
  const consultarObjetivos = vi.fn(async () => ({
    itens: [
      objetivo('Objetivo em revisão', 'revisar'),
      objetivo('Combinar novos horários', 'em andamento'),
    ],
    proximo_cursor: null,
  }));
  montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      anamnese: { consultarAnamnese: async () => null },
      objetivos: { consultarObjetivos },
    }),
    () => false,
  );

  await vi.waitFor(() =>
    expect(bloco('anamnese').textContent).toContain('Combinar novos horários'),
  );
  expect(bloco('anamnese').textContent).toContain('Ainda não registrado.');
  expect(bloco('anamnese').textContent).toContain('Objetivo em andamento no Plano de cuidado');
  expect(bloco('anamnese').textContent).not.toContain('Objetivo em revisão');
  expect(bloco('objetivos').textContent).toContain('Combinar novos horários');
  expect(consultarObjetivos).toHaveBeenCalledTimes(1);
});

it('exibe o prazo enquanto confirma a atribuição e dá precedência à conta atual', async () => {
  let confirmar!: (dados: ResponsaveisTarefas) => void;
  const resposta = new Promise<ResponsaveisTarefas>((resolver) => {
    confirmar = resolver;
  });
  const consultarResponsaveis = vi.fn(() => resposta);
  montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      tarefas: {
        consultarTarefas: async () => [tarefa('Combinar a visita', 'pendente')],
        consultarResponsaveis,
      },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(consultarResponsaveis).toHaveBeenCalledTimes(1));
  expect(bloco('tarefas').textContent).toContain('Prazo: 20/11/2026');
  confirmar({
    pode_atribuir: false,
    contas: [{ id, nome: 'Pessoa fictícia', elegivel: false }],
    atribuicoes: [
      {
        tarefa_id: id,
        versao: 1,
        responsavel_usuario_id: id,
        com_acesso: false,
        atribuida_em: '2026-11-01T12:00:00Z',
      },
    ],
  });
  await vi.waitFor(() =>
    expect(bloco('tarefas').textContent).toContain('Pessoa fictícia (sem acesso ao caso)'),
  );
  expect(bloco('tarefas').textContent).not.toContain('Responsável: Equipe');
});

function montarComAtribuicoesRecusadas(
  confirmarVinculoFonte: (sinal: AbortSignal) => Promise<unknown>,
) {
  const perdeu = vi.fn(() => false);
  const painel = render(
    createElement(TelaVisaoCaso, {
      paciente,
      acessoPerdido: perdeu,
      confirmarVinculoFonte,
      fontes: fontes({
        tarefas: {
          consultarTarefas: async () => [tarefa('Combinar a visita', 'pendente')],
          consultarResponsaveis: async () => {
            throw new FalhaApi('sem_permissao', 403);
          },
        },
      }),
    }),
    { container: raiz },
  );
  return { painel, perdeu };
}

it('mantém as tarefas e orienta consultar a atribuição em Tarefas quando o vínculo continua válido', async () => {
  const confirmar = vi.fn(async () => true);
  const { perdeu } = montarComAtribuicoesRecusadas(confirmar);
  await vi.waitFor(() => expect(confirmar).toHaveBeenCalledTimes(1));
  expect(bloco('tarefas').textContent).toContain('Consulte o responsável em Tarefas');
  expect(bloco('tarefas').textContent).not.toContain('Responsável: Equipe');
  expect(bloco('tarefas').textContent).toContain('Prazo: 20/11/2026');
  expect(bloco('objetivos').textContent).toContain('Caminhar todos os dias');
  expect(perdeu).not.toHaveBeenCalled();
});

it('limpa a ficha quando a confirmação após a recusa de atribuições detecta revogação', async () => {
  const falha = new FalhaApi('sem_permissao', 403);
  const { perdeu } = montarComAtribuicoesRecusadas(async () => {
    throw falha;
  });
  await vi.waitFor(() => expect(perdeu).toHaveBeenCalledExactlyOnceWith(falha));
  expect(raiz.textContent).toBe('');
});

it('aborta a confirmação das atribuições ao sair e ignora a revogação tardia', async () => {
  let controle: AbortSignal | undefined;
  let recusar!: (erro: unknown) => void;
  const { painel, perdeu } = montarComAtribuicoesRecusadas((sinal) => {
    controle = sinal;
    return new Promise((_, rejeitar) => {
      recusar = rejeitar;
    });
  });
  await vi.waitFor(() => expect(controle?.aborted).toBe(false));
  painel.unmount();
  expect(controle?.aborted).toBe(true);
  recusar(new FalhaApi('sem_permissao', 403));
  await aguardar();
  expect(perdeu).not.toHaveBeenCalled();
});

it('resume o registro inicial com a fonte, a data e o atalho para a linha do tempo', async () => {
  const consultar = async () => ({
    paciente_id: id,
    papel: 'colaborador',
    itens: [
      {
        id,
        fonte: 'tarefa',
        tipo_evento: 'registro',
        registrado_em: '2026-11-05T12:00:00Z',
        detalhe: {},
      },
    ],
    proximo_cursor: null,
  });
  montarVisaoCaso(raiz, paciente, fontes({ linhaTempo: { consultar } }), () => false);
  const recente = raiz.querySelector('.visao-caso-recente');
  await vi.waitFor(() => expect(recente?.textContent).toBe('Último registro Tarefa · 05/11/2026'));
  expect(recente?.querySelector('a')?.getAttribute('href')).toBe(hashFicha(id, 'linha-tempo'));
});

it('reúne tarefas registradas no mesmo dia sem misturar autores ou esconder indisponibilidade', async () => {
  const tarefa = {
    fonte: 'tarefa',
    tipo_evento: 'registro',
    registrado_em: '2026-11-05T12:00:00Z',
    autor_usuario_id: id,
    detalhe: { texto: 'Reservado' },
  };
  const consultar = vi.fn(async () => ({
    paciente_id: id,
    papel: 'colaborador',
    proximo_cursor: 'mais',
    itens: [
      { ...tarefa, id: 'a' },
      { ...tarefa, id: 'b' },
      { ...tarefa, id: 'c', detalhe: { estado: 'indisponivel' } },
      { ...tarefa, id: 'd', autor_usuario_id: null },
      { ...tarefa, id: 'e' },
      { ...tarefa, id: 'f', registrado_em: '2026-11-04T12:00:00Z' },
    ],
  }));
  montarVisaoCaso(raiz, paciente, fontes({ linhaTempo: { consultar } }), () => false);
  await vi.waitFor(() =>
    expect(bloco('historico').textContent).toContain('2 registros de tarefas'),
  );
  expect(bloco('historico').querySelectorAll('li')).toHaveLength(5);
  expect(bloco('historico').textContent).toContain('Conteúdo indisponível');
  expect(bloco('historico').textContent).toContain('04/11/2026');
  expect(bloco('historico').textContent).not.toContain('Reservado');
});

it('distingue a data do registro da data do relato sem ler o conteúdo privado', async () => {
  const consultar = vi.fn(async () => ({
    paciente_id: id,
    papel: 'colaborador',
    itens: [
      {
        id,
        fonte: 'diario',
        tipo_evento: 'retificacao',
        registrado_em: '2026-11-05T12:00:00Z',
        aconteceu_em: '2026-10-13',
        area: 'Rotina',
        detalhe: { texto: 'Conteúdo privado' },
      },
    ],
    proximo_cursor: null,
  }));
  montarVisaoCaso(raiz, paciente, fontes({ linhaTempo: { consultar } }), () => false);
  await vi.waitFor(() => expect(raiz.textContent).toContain('Último registro'));
  expect(raiz.textContent).toContain(
    'Diário · Retificação · Rotina · 05/11/2026 · Aconteceu em 13/10/2026',
  );
  expect(bloco('historico').textContent).toContain('Registrado em 05/11/2026');
  expect(raiz.textContent).not.toContain('Conteúdo privado');
  expect(consultar).toHaveBeenCalledTimes(1);
});

it('não anuncia o cadastro completo a partir de uma Anamnese sem campos pendentes', async () => {
  render(
    createElement(TelaVisaoCaso, {
      paciente,
      acessoPerdido: () => false,
      cadastroGuiado: createElement('a', { href: '#cadastro' }, 'Continuar cadastro'),
      fontes: {
        anamnese: { consultarAnamnese: async () => ({ versao: 1, secoes: [] }) },
        pendencias: {
          consultar: async () => ({
            paciente_id: id,
            estado: 'em_dia',
            acordo: null,
            ultima_atualizacao_em: null,
            pendencias: [],
            perfil_escrita_acordo: false,
          }),
        },
      },
    }),
    { container: raiz },
  );
  await vi.waitFor(() =>
    expect(bloco('pendencias').textContent).toContain('progresso do cadastro'),
  );
  expect(raiz.textContent).not.toContain('Nenhuma pendência');
});

it('apresenta cada bloco com dados consultados e a data da última atualização', async () => {
  montarVisaoCaso(raiz, paciente, fontes(), () => false);
  await vi.waitFor(() => expect(bloco('anamnese').textContent).toContain('Atualizado em'));
  expect(raiz.textContent).not.toContain(paciente.nome);
  expect(bloco('objetivos').textContent).toContain('Caminhar todos os dias');
  expect(bloco('objetivos').textContent).not.toContain('Objetivo já encerrado');
  expect(bloco('objetivos').textContent).toContain('Revisão prevista: 01/12/2026');
  expect(bloco('objetivos').textContent).toContain('Versão de 02/11/2026');
  expect(bloco('tarefas').textContent).toContain('Ligar para a família');
  expect(bloco('tarefas').textContent).not.toContain('Tarefa concluída');
  expect(bloco('tarefas').textContent).toContain('Atualizado em 05/11/2026.');
  expect(bloco('anamnese').textContent).toContain('Seções com pendências:');
  expect(bloco('anamnese').textContent).toContain('Rotina');
  expect(bloco('anamnese').textContent).not.toContain('Saúde');
  expect(bloco('anamnese').textContent).toContain('Atualizado em 03/11/2026.');
});

it('cada bloco com origem oferece link para a seção correspondente na ficha', async () => {
  montarVisaoCaso(raiz, paciente, fontes(), () => false);
  await vi.waitFor(() => expect(bloco('anamnese').textContent).toContain('Atualizado em'));
  expect(bloco('objetivos').querySelector('a')?.getAttribute('href')).toBe(hashFicha(id, 'plano'));
  expect(bloco('objetivos').querySelector('a')?.textContent).toBe('Ver plano completo');
  expect(bloco('tarefas').querySelector('a')?.getAttribute('href')).toBe(hashFicha(id, 'tarefas'));
  expect(bloco('tarefas').querySelector('a')?.textContent).toBe('Ver tarefas');
  expect(bloco('anamnese').querySelector('a')?.getAttribute('href')).toBe(
    hashFicha(id, 'anamnese'),
  );
  expect(bloco('observacoes').querySelector('a')?.getAttribute('href')).toBe(
    hashFicha(id, 'diario'),
  );
});

it('pendências e situação também linkam para a origem (Pendências e Cadastro)', async () => {
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      pendencias: {
        consultar: async () => ({
          paciente_id: id,
          estado: 'em_dia' as const,
          acordo: {
            versao: 1,
            dias_entre_atualizacoes: 30,
            dias_antecedencia_revisao: 14,
            dias_retorno_encaminhamento: 21,
            proxima_revisao_em: '2027-01-12',
          },
          ultima_atualizacao_em: '2026-11-04T10:00:00Z',
          pendencias: [],
          perfil_escrita_acordo: false,
        }),
      },
      situacao: { consultarPaciente: async () => edicao([mudanca()]) },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(bloco('pendencias').textContent).toContain('Atualizado em'));
  expect(bloco('pendencias').textContent).toContain('Revisão do caso: 12/01/2027');
  expect(bloco('pendencias').querySelector('a')?.getAttribute('href')).toBe(
    hashFicha(id, 'pendencias'),
  );
  await vi.waitFor(() => expect(bloco('situacao').textContent).toContain('Atualizado em'));
  expect(bloco('situacao').querySelector('a')?.getAttribute('href')).toBe(
    hashFicha(id, 'cadastro'),
  );
});

it('omite o que não tem fonte, sem anunciar a ausência nem inventar valor de exemplo', async () => {
  montarVisaoCaso(raiz, paciente, fontes(), () => false);
  await vi.waitFor(() => expect(bloco('objetivos').textContent).toContain('Caminhar'));
  expect(raiz.querySelector('[data-bloco="indisponivel"]')).toBeNull();
  const texto = raiz.textContent ?? '';
  expect(texto).not.toContain('indisponível');
  expect(texto).not.toContain('indisponíveis');
  expect(texto).not.toContain('Atenção sinalizada');
  expect(texto).not.toContain('Agenda');
  expect(texto).not.toContain('Revisão do caso:');
  // Sem fonte de situação o bloco nem é montado; nada afirma responsável.
  expect(raiz.querySelector('[data-bloco="situacao"]')).toBeNull();
});

it('distingue carregando, vazio e erro com nova tentativa só no bloco que falhou', async () => {
  let tentativa = 0;
  let liberar!: () => void;
  const espera = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      objetivos: {
        consultarObjetivos: async () => {
          await espera;
          return { itens: [], proximo_cursor: null };
        },
      },
      tarefas: {
        consultarTarefas: async () => {
          tentativa += 1;
          if (tentativa === 1) throw new FalhaApi('servico_indisponivel', 503);
          return [tarefa('Ligar para a família', 'pendente')];
        },
      },
    }),
    () => false,
  );
  expect(bloco('objetivos').textContent).toContain('Carregando…');
  expect(bloco('objetivos').textContent).not.toContain('Nenhum objetivo');
  await vi.waitFor(() => expect(bloco('tarefas').textContent).toContain('Tentar novamente'));
  expect(bloco('tarefas').textContent).toContain('Este bloco não foi carregado.');
  expect(bloco('tarefas').textContent).not.toContain('Nenhuma tarefa');
  await vi.waitFor(() => expect(bloco('anamnese').textContent).toContain('Atualizado em'));
  liberar();
  await vi.waitFor(() =>
    expect(bloco('objetivos').textContent).toContain('Nenhum objetivo ativo nesta consulta.'),
  );
  bloco('tarefas').querySelector('button')?.click();
  await vi.waitFor(() => expect(bloco('tarefas').textContent).toContain('Ligar para a família'));
  expect(bloco('tarefas').textContent).not.toContain('Tentar novamente');
});

it('não mostra título nem contagem de bloco que o perfil não lê', async () => {
  montarVisaoCaso(raiz, paciente, fontes({ tarefas: undefined, anamnese: undefined }), () => false);
  await vi.waitFor(() => expect(bloco('objetivos').textContent).toContain('Caminhar'));
  expect(raiz.textContent).not.toContain('Tarefas');
  expect(raiz.textContent).not.toContain('Próximos passos');
  expect(raiz.textContent).not.toContain('Ver tarefas');
  expect(raiz.textContent).not.toContain('Ligar para a família');
  expect(raiz.textContent).not.toContain('Anamnese');
  expect(bloco('tarefas')).toBeNull();
  expect(bloco('anamnese')).toBeNull();
});

it('avisa quando há mais objetivos do que a consulta mostra', async () => {
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      objetivos: {
        consultarObjetivos: async () => ({
          itens: [objetivo('Caminhar todos os dias', 'em andamento')],
          proximo_cursor: 'proximo',
        }),
      },
    }),
    () => false,
  );
  await vi.waitFor(() =>
    expect(bloco('objetivos').textContent).toContain(
      'Há mais objetivos no Plano de cuidado; esta visão mostra só os primeiros.',
    ),
  );
});

it('ao perder o acesso remove o conteúdo e aciona o fluxo de nova entrada', async () => {
  const acessoPerdido = vi.fn(() => true);
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      tarefas: {
        consultarTarefas: async () => {
          throw new FalhaApi('sem_permissao', 403);
        },
      },
    }),
    acessoPerdido,
  );
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledTimes(1));
  expect(raiz.textContent).toBe('');
  expect(bloco('tarefas')).toBeNull();
  await aguardar();
  expect(raiz.textContent).toBe('');
});

it('mantém a visão administrativa quando somente a Anamnese é recusada', async () => {
  const acessoPerdido = vi.fn(() => true);
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      anamnese: {
        confirmarRecusaIsolada: async () => true,
        consultarAnamnese: async () => {
          throw new FalhaApi('sem_permissao', 403);
        },
      },
    }),
    acessoPerdido,
  );
  await vi.waitFor(() =>
    expect(bloco('anamnese').textContent).toContain('Este bloco não foi carregado.'),
  );
  expect(bloco('objetivos').textContent).toContain('Caminhar todos os dias');
  expect(bloco('anamnese').textContent).not.toContain('Nenhuma anamnese registrada');
  expect(acessoPerdido).not.toHaveBeenCalled();
});

it.each([
  ['elegibilidade perdida', async () => false, new FalhaApi('sem_permissao', 403)],
  [
    'sessão encerrada',
    async () => {
      throw new FalhaApi('nao_autenticado', 401);
    },
    new FalhaApi('nao_autenticado', 401),
  ],
])('retira a visão após recusa de Anamnese com %s', async (_, confirmarRecusaIsolada, falha) => {
  const acessoPerdido = vi.fn(() => true);
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      anamnese: {
        confirmarRecusaIsolada,
        consultarAnamnese: async () => {
          throw new FalhaApi('sem_permissao', 403);
        },
      },
    }),
    acessoPerdido,
  );
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledWith(falha));
  expect(raiz.textContent).toBe('');
});

it('invalida respostas pendentes ao desmontar', async () => {
  let responder!: (valor: unknown) => void;
  const desmontar = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      tarefas: {
        consultarTarefas: () =>
          new Promise((resolve) => {
            responder = resolve;
          }),
      },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(responder).toBeDefined());
  desmontar();
  expect(raiz.textContent).toBe('');
  responder([tarefa('Dado do paciente anterior', 'pendente')]);
  await aguardar();
  expect(raiz.textContent).toBe('');
});

const ana = '30000000-0000-4000-8000-000000000003';
const equipe = [{ usuario_id: ana, rotulo: 'ana@exemplo.test (Profissional)', ativo: true }];
const edicao = (acompanhamento: unknown[]) => ({
  id,
  nome: 'Helena Fictícia',
  nome_preferencia: 'Lena',
  data_nascimento: null,
  contatos: [],
  versao: 3,
  acompanhamento,
});
const mudanca = (parcial: Record<string, unknown> = {}) => ({
  versao: 3,
  situacao: 'pausado',
  responsavel_id: ana,
  responsavel_ativo: true,
  ator_id: id,
  criado_em: '2026-11-06T15:00:00.000000+00:00',
  motivo: 'Pausa fictícia',
  ...parcial,
});

it('Administrador vê situação e responsável persistidos com a data da última atualização', async () => {
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      situacao: {
        consultarPaciente: async () => edicao([mudanca()]),
        listarResponsaveis: async () => equipe,
      },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(bloco('situacao').textContent).toContain('Atualizado em'));
  const texto = bloco('situacao').textContent ?? '';
  expect(texto).toContain('Situação: Pausado');
  expect(texto).toContain('Responsável: ana@exemplo.test (Profissional)');
  expect(texto).toContain('Atualizado em 06/11/2026.');
  expect(texto).not.toContain('Pausa fictícia');
  expect(raiz.querySelector('[data-bloco="indisponivel"]')).toBeNull();
});

it('situação e equipe são pedidas juntas; a falha da situação continua mandando no bloco', async () => {
  // Em série, a primeira abertura após ociosidade pagava duas partidas a frio seguidas
  // (pacientes e depois acessos): ~3 s medidos em produção em 01/12/2026.
  let liberarPaciente: (valor: ReturnType<typeof edicao>) => void = () => {};
  let falharPaciente: (erro: unknown) => void = () => {};
  const listarResponsaveis = vi.fn(async () => equipe);
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      situacao: {
        consultarPaciente: () =>
          new Promise((resolver, rejeitar) => {
            liberarPaciente = resolver;
            falharPaciente = rejeitar;
          }),
        listarResponsaveis,
      },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(listarResponsaveis).toHaveBeenCalledTimes(1));
  liberarPaciente(edicao([mudanca()]));
  await vi.waitFor(() =>
    expect(bloco('situacao').textContent).toContain('Responsável: ana@exemplo.test (Profissional)'),
  );

  desmontarAtual?.();
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      situacao: {
        consultarPaciente: () =>
          new Promise((_, rejeitar) => {
            falharPaciente = rejeitar;
          }),
        listarResponsaveis: async () => equipe,
      },
    }),
    () => false,
  );
  await aguardar();
  falharPaciente(new FalhaApi('servico_indisponivel', 503));
  await vi.waitFor(() => expect(bloco('situacao').textContent).toContain('Tentar novamente'));
  expect(bloco('situacao').textContent).not.toContain('Responsável:');
});

it('indica a completar sem acompanhamento e sinaliza responsável inativo, sem inventar valor', async () => {
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({ situacao: { consultarPaciente: async () => edicao([]) } }),
    () => false,
  );
  await vi.waitFor(() =>
    expect(bloco('situacao').textContent).toContain('A completar: situação do caso e responsável'),
  );
  // Sem data conhecida o bloco cala: não repete "indisponível" em cada seção.
  expect(bloco('situacao').textContent).not.toContain('Atualizado em');
  expect(bloco('situacao').textContent).not.toContain('indisponível');
  /* Desmontar, não esvaziar. `montarVisaoCaso` devolve a desmontagem, e uma raiz React
     não some ao apagar os filhos: ela fica viva e lança ao tentar remover o que já saiu.
     O idioma antigo valia quando a visão era DOM imperativo. */
  desmontarAtual?.();
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      situacao: {
        consultarPaciente: async () => edicao([mudanca({ responsavel_ativo: false })]),
        listarResponsaveis: async () => {
          throw new FalhaApi('servico_indisponivel', 503);
        },
      },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(bloco('situacao').textContent).toContain('Situação: Pausado'));
  expect(bloco('situacao').textContent).toContain(
    'Responsável: Responsável indicado (inativo: indique um novo responsável)',
  );
});

it('falha da leitura de situação aparece só nesse bloco, com nova tentativa', async () => {
  let tentativa = 0;
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      situacao: {
        consultarPaciente: async () => {
          tentativa += 1;
          if (tentativa === 1) throw new FalhaApi('servico_indisponivel', 503);
          return edicao([mudanca()]);
        },
      },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(bloco('situacao').textContent).toContain('Tentar novamente'));
  expect(bloco('situacao').textContent).not.toContain('A completar');
  await vi.waitFor(() => expect(bloco('objetivos').textContent).toContain('Caminhar'));
  bloco('situacao').querySelector('button')?.click();
  await vi.waitFor(() => expect(bloco('situacao').textContent).toContain('Situação: Pausado'));
});

it('leitura negada da situação leva à nova entrada e limpa o conteúdo', async () => {
  const acessoPerdido = vi.fn(() => true);
  desmontarAtual = montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      situacao: {
        consultarPaciente: async () => {
          throw new FalhaApi('sem_permissao', 403);
        },
      },
    }),
    acessoPerdido,
  );
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledTimes(1));
  expect(raiz.textContent).toBe('');
});

it('na volta, cada bloco mostra o que já leu enquanto relê', async () => {
  // P1c (decisão do dono, 01/12/2026): o guardado da sessão (até 60 s) fica à vista,
  // recuado, e a releitura acontece do mesmo jeito.
  const guardado = new Map<string, unknown>();
  const lidos: string[] = [];
  const guardadas = {
    ler: async <T>(
      recurso: readonly string[],
      consultar: (sinal: AbortSignal) => Promise<T>,
      _gcTime?: number,
      sinal = new AbortController().signal,
    ) => {
      lidos.push(recurso.join('/'));
      const dados = await consultar(sinal);
      guardado.set(recurso.join('/'), dados);
      return dados;
    },
    lido: <T>(recurso: readonly string[]) => guardado.get(recurso.join('/')) as T | undefined,
  };
  const primeira = render(
    createElement(TelaVisaoCaso, {
      paciente,
      fontes: fontes(),
      acessoPerdido: () => false,
      guardadas,
    }),
    { container: raiz },
  );
  await vi.waitFor(() => expect(bloco('tarefas').textContent).toContain('Ligar para a família'));
  primeira.rerender(null);

  let liberar: () => void = () => {};
  const espera = new Promise<void>((resolver) => {
    liberar = resolver;
  });
  const consultarTarefas = vi.fn(async () => {
    await espera;
    return [tarefa('Tarefa relida', 'pendente')];
  });
  lidos.length = 0;
  render(
    createElement(TelaVisaoCaso, {
      paciente,
      fontes: fontes({ tarefas: { consultarTarefas } }),
      acessoPerdido: () => false,
      guardadas,
    }),
    { container: raiz },
  );
  // Antes da resposta: o guardado à vista, recuado, e a releitura já saiu.
  expect(bloco('tarefas').textContent).toContain('Ligar para a família');
  expect(bloco('tarefas').querySelector('[data-forma="recuo"]')).not.toBeNull();
  await vi.waitFor(() => expect(consultarTarefas).toHaveBeenCalledTimes(1));
  expect(lidos).toContain(`visao/${id}/tarefas`);
  liberar();
  await vi.waitFor(() => expect(bloco('tarefas').textContent).toContain('Tarefa relida'));
  expect(bloco('tarefas').querySelector('[data-forma]')).toBeNull();
});

it('monta Etapas uma vez e entrega as prévias autorizadas sem esperar pelo histórico', async () => {
  let concluirHistorico: ((valor: never[]) => void) | undefined;
  const consultarHistorico = vi.fn(async () => ({
    paciente_id: id,
    papel: 'colaborador' as const,
    itens: await new Promise<never[]>((resolve) => {
      concluirHistorico = resolve;
    }),
    proximo_cursor: null,
  }));
  const aoAbrirDestino = vi.fn();
  render(
    createElement(TelaVisaoCaso, {
      paciente,
      acessoPerdido: () => false,
      cadastroGuiado: createElement(
        'section',
        { 'aria-labelledby': 'resumo-cadastro' },
        createElement('h3', { id: 'resumo-cadastro' }, 'Cadastro do caso'),
        createElement('div', null, createElement('progress', { value: 1, max: 6 })),
        createElement('a', { href: '#cadastro' }, 'Continuar cadastro'),
      ),
      etapaEAndamento: createElement('section', null, 'Etapa e andamento'),
      acoesEquipe: ['novo-objetivo'],
      aoAbrirDestino,
      fontes: fontes({
        pendencias: {
          consultar: async () => ({
            paciente_id: id,
            estado: 'em_dia',
            acordo: null,
            ultima_atualizacao_em: null,
            pendencias: [],
            perfil_escrita_acordo: false,
          }),
        },
        linhaTempo: { consultar: consultarHistorico },
        rede: {
          consultar: async () => ({
            versao: 1,
            conteudo: [
              {
                id,
                nome: 'Pessoa fictícia da rede',
                vinculos: ['cuidador'],
                contato: 'Contato interno de teste',
                observacao: 'Observação interna de teste',
              },
            ],
          }),
        },
        documentos: {
          consultar: async () => [
            {
              documento_id: id,
              nome_visivel: 'Anexo fictício',
              categoria: 'Relatório',
              estado: 'indisponivel',
              drive_file_id: 'id-interno-da-fixture',
            },
          ],
        },
      }),
    }),
    { container: raiz },
  );

  await vi.waitFor(() => {
    expect(bloco('rede').textContent).toContain('Pessoa fictícia da rede');
    expect(bloco('documentos').textContent).toContain('Anexo fictício');
    expect(bloco('objetivos').querySelector('button')?.textContent).toBe('Novo objetivo');
  });
  // A retomada fica disponível junto do progresso, sem aguardar a prévia nem ocupar a coluna da história.
  const cadastro = raiz.querySelector('section[aria-labelledby="resumo-cadastro"]');
  expect(cadastro?.querySelector('progress')?.value).toBe(1);
  expect(cadastro?.querySelector('a')?.hash).toBe('#cadastro');
  expect(cadastro?.parentElement?.closest('.visao-caso-abertura')).toBe(
    bloco('anamnese').parentElement,
  );
  expect(bloco('anamnese').contains(cadastro)).toBe(false);
  expect(bloco('tarefas').textContent).toContain('Ligar para a família');
  expect(bloco('historico').querySelector('[aria-busy="true"]')).not.toBeNull();
  expect(bloco('tarefas').closest('.visao-caso-agora')).toBeTruthy();
  expect(bloco('pendencias').nextElementSibling).toBe(raiz.querySelector('.visao-caso-etapa'));
  expect(raiz.textContent).toMatch(
    /Próximos passos.*Continuar cadastro.*História do cuidado.*Pendências e revisão do caso.*Etapa e andamento.*Linha do tempo do acompanhamento/s,
  );
  expect(raiz.textContent?.match(/Etapa e andamento/g)).toHaveLength(1);
  expect(raiz.textContent).not.toContain('Contato interno de teste');
  expect(raiz.textContent).not.toContain('Observação interna de teste');
  expect(bloco('documentos').textContent).toContain('Indisponível');
  expect(raiz.innerHTML).not.toContain('id-interno-da-fixture');
  expect(bloco('documentos').querySelector('a')?.hash).toBe(hashFicha(id, 'documentos'));
  expect(bloco('rede').querySelector('a')?.hash).toBe(hashFicha(id, 'rede'));
  bloco('objetivos').querySelector('button')?.click();
  expect(aoAbrirDestino).toHaveBeenCalledExactlyOnceWith('novo-objetivo');
  expect(consultarHistorico).toHaveBeenCalledExactlyOnceWith(
    id,
    { limite: 5 },
    expect.any(AbortSignal),
  );
  concluirHistorico?.([]);
  await vi.waitFor(() => expect(bloco('historico').textContent).toContain('Nada registrado'));
});

it('sair da Visão cancela o transporte da prévia sem acionar perda de acesso atrasada', async () => {
  const perdeu = vi.fn(() => true);
  let sinalRecebido: AbortSignal | undefined;
  const consultar = vi.fn(
    (_: string, sinal?: AbortSignal) =>
      new Promise<never>((_, rejeitar) => {
        sinalRecebido = sinal;
        sinal?.addEventListener('abort', () => rejeitar(new FalhaApi('sem_permissao', 403)));
      }),
  );
  const desmontar = montarVisaoCaso(raiz, paciente, { documentos: { consultar } }, perdeu);
  await vi.waitFor(() => expect(sinalRecebido?.aborted).toBe(false));
  desmontar();
  expect(sinalRecebido?.aborted).toBe(true);
  await aguardar();
  expect(perdeu).not.toHaveBeenCalled();
});

it('retira a prévia recusada e mantém as demais fontes após confirmar o vínculo', async () => {
  let confirmar: (() => void) | undefined;
  const perdeu = vi.fn(() => true);
  const confirmarVinculoFonte = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        confirmar = resolve;
      }),
  );
  const consultar = vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', 403));
  render(
    createElement(TelaVisaoCaso, {
      paciente,
      acessoPerdido: perdeu,
      confirmarVinculoFonte,
      guardadas: {
        ler: async (_recurso, consultar, _gcTime, sinal) =>
          consultar(sinal ?? new AbortController().signal),
        lido: <T>(recurso: readonly string[]) =>
          recurso.at(-1) === 'documentos'
            ? ([
                {
                  documento_id: id,
                  nome_visivel: 'Resultado anterior',
                  estado: 'disponivel',
                  categoria: 'Relatório',
                },
              ] as T)
            : undefined,
      },
      fontes: fontes({ documentos: { consultar } }),
    }),
    { container: raiz },
  );

  expect(bloco('documentos').textContent).toContain('Resultado anterior');
  await vi.waitFor(() => {
    expect(confirmarVinculoFonte).toHaveBeenCalledTimes(1);
    expect(bloco('objetivos').textContent).toContain('Caminhar todos os dias');
  });
  expect(bloco('documentos').textContent).not.toContain('Resultado anterior');
  confirmar?.();
  await vi.waitFor(() => expect(bloco('documentos').querySelector('[role=alert]')).not.toBeNull());
  expect(bloco('objetivos').textContent).toContain('Caminhar todos os dias');
  expect(perdeu).not.toHaveBeenCalled();
});

it('mostra o contexto registrado e o atalho, sem atribuir falas nem exibir preferências', async () => {
  const consultar = vi.fn(async () => [
    { categoria: 'preferencias', descricao: 'Contato reservado' },
    { categoria: 'rotina', descricao: 'Estuda de manhã.' },
    { categoria: 'recursos', descricao: 'Transporte escolar.' },
    { categoria: 'importante_para_paciente', descricao: 'Quero voltar a nadar.' },
  ]);
  montarVisaoCaso(raiz, paciente, { contexto: { consultar } }, () => false);
  await vi.waitFor(() => expect(bloco('contexto').textContent).toContain('Quero voltar a nadar.'));
  expect(bloco('contexto').querySelector('dd')?.textContent).toBe('Quero voltar a nadar.');
  expect(bloco('contexto').textContent).toContain('Rotina: Estuda de manhã.');
  expect(bloco('contexto').textContent).toContain('Recursos: Transporte escolar.');
  expect(raiz.textContent).not.toContain('Contato reservado');
  expect(bloco('contexto').querySelector('a')?.getAttribute('href')).toBe(
    hashFicha(id, 'contexto'),
  );
  expect(consultar).toHaveBeenCalledExactlyOnceWith(id, expect.any(AbortSignal));
});

it('omite a seção quando há apenas preferências', async () => {
  const consultar = vi.fn(async () => [
    { categoria: 'preferencias', descricao: 'Contato reservado' },
  ]);
  montarVisaoCaso(raiz, paciente, { contexto: { consultar } }, () => false);
  await vi.waitFor(() => expect(consultar).toHaveBeenCalledOnce());
  await aguardar();
  expect(bloco('contexto')).toBeNull();
  expect(raiz.textContent).not.toContain('Contato reservado');
});

it('descarta a Visão ao perder acesso ao contexto e ignora a leitura guardada', async () => {
  const falha = new FalhaApi('sem_permissao', 403);
  const consultar = vi.fn().mockRejectedValue(falha);
  const perdeu = vi.fn(() => true);
  const lido = vi.fn(() => undefined);
  const ler = vi.fn();
  render(
    createElement(TelaVisaoCaso, {
      paciente,
      fontes: { contexto: { consultar } },
      acessoPerdido: perdeu,
      guardadas: { lido, ler },
    }),
    { container: raiz },
  );
  await vi.waitFor(() => expect(perdeu).toHaveBeenCalledExactlyOnceWith(falha));
  expect(raiz.textContent).toBe('');
  expect(lido).not.toHaveBeenCalled();
  expect(ler).not.toHaveBeenCalled();
});

it.each([false, true])('bloco abaixo da dobra aguarda a vista (guardado: %s)', async (guardado) => {
  // Carregamento progressivo (Orca 29): o observador decide quando cada bloco lê.
  const observados = new Map<Element, (entradas: IntersectionObserverEntry[]) => void>();
  class ObservadorFicticio {
    constructor(private readonly avisar: (entradas: IntersectionObserverEntry[]) => void) {}
    observe(alvo: Element) {
      observados.set(alvo, this.avisar);
    }
    disconnect() {
      for (const [alvo, avisar] of observados) if (avisar === this.avisar) observados.delete(alvo);
    }
  }
  vi.stubGlobal('IntersectionObserver', ObservadorFicticio);
  // jsdom não faz layout: todo bloco fica abaixo da dobra até o observador avisar.
  const retangulo = vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockReturnValue({ top: 5000 } as DOMRect);
  try {
    const consultarAnamnese = vi.fn(async () => anamnese);
    const consultarTarefas = vi.fn(async () => [tarefa('Ligar para a família', 'pendente')]);
    const consultarContexto = vi.fn(async () => [
      { categoria: 'rotina', descricao: 'Aula à tarde.' },
    ]);
    const leituras = new Map<string, unknown>();
    if (guardado) leituras.set(`visao/${id}/tarefas`, [tarefa('Tarefa anterior', 'pendente')]);
    render(
      createElement(TelaVisaoCaso, {
        paciente,
        fontes: fontes({
          anamnese: { consultarAnamnese },
          tarefas: { consultarTarefas },
          contexto: { consultar: consultarContexto },
        }),
        acessoPerdido: () => false,
        guardadas: {
          lido: <T>(recurso: readonly string[]) => leituras.get(recurso.join('/')) as T | undefined,
          ler: async (_recurso, consultar, _gcTime, sinal) =>
            consultar(sinal ?? new AbortController().signal),
        },
      }),
      { container: raiz },
    );
    await aguardar();
    expect(consultarAnamnese).not.toHaveBeenCalled();
    expect(consultarTarefas).not.toHaveBeenCalled();
    expect(bloco('anamnese').querySelector('[aria-busy="true"]')).not.toBeNull();
    if (guardado) expect(bloco('tarefas').textContent).toContain('Tarefa anterior');

    expect(consultarContexto).not.toHaveBeenCalled();
    const entrarNoContexto = observados.get(bloco('contexto'));
    entrarNoContexto?.([{ isIntersecting: true } as IntersectionObserverEntry]);
    await vi.waitFor(() => expect(bloco('contexto').textContent).toContain('Aula à tarde.'));
    expect(consultarContexto).toHaveBeenCalledTimes(1);
    const entrarNaVista = observados.get(bloco('tarefas'));
    expect(entrarNaVista).toBeDefined();
    entrarNaVista?.([{ isIntersecting: true } as IntersectionObserverEntry]);
    await vi.waitFor(() => expect(bloco('tarefas').textContent).toContain('Ligar para a família'));
    expect(consultarTarefas).toHaveBeenCalledTimes(1);
    expect(consultarAnamnese).not.toHaveBeenCalled();
  } finally {
    retangulo.mockRestore();
    vi.unstubAllGlobals();
  }
});

describe('bloco que a rolagem pulou', () => {
  // Salto ao fim, tecla End, link ou rolagem rápida: o bloco vai de abaixo para acima da vista
  // sem cruzá-la. Ele lê quando a rolagem PARA e ele está acima da vista; durante uma rolagem
  // em curso nada é lido (caso aberto de passagem não lê o que não foi mostrado).
  let topo = 5000;
  let avisos: ((entradas: IntersectionObserverEntry[]) => void)[] = [];
  class ObservadorFicticio {
    constructor(callback: (entradas: IntersectionObserverEntry[]) => void) {
      avisos.push(callback);
    }
    observe() {}
    disconnect() {}
  }
  const naVista = () => topo + 200 > 0 && topo < window.innerHeight;
  const rolarPara = (novo: number) => {
    topo = novo;
    window.dispatchEvent(new Event('scroll'));
    // Todos os blocos se movem juntos neste modelo; cada observador é avisado.
    for (const avisar of avisos)
      avisar([{ isIntersecting: naVista() } as IntersectionObserverEntry]);
  };
  let retangulo: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    topo = 5000;
    avisos = [];
    vi.stubGlobal('IntersectionObserver', ObservadorFicticio);
    retangulo = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(() => ({ top: topo, bottom: topo + 200 }) as DOMRect);
  });
  afterEach(() => {
    retangulo.mockRestore();
    vi.unstubAllGlobals();
  });

  it('salto ao fim: lê quando a rolagem para (sem scrollend, pela pausa)', async () => {
    // Navegador sem `scrollend`: some com a propriedade da cadeia de protótipos e devolve no fim.
    let dono: object | null = window;
    while (dono && !Object.hasOwn(dono, 'onscrollend')) dono = Object.getPrototypeOf(dono);
    const descritor = dono ? Object.getOwnPropertyDescriptor(dono, 'onscrollend') : undefined;
    if (dono) Reflect.deleteProperty(dono, 'onscrollend');
    onTestFinished(() => {
      if (dono && descritor) Object.defineProperty(dono, 'onscrollend', descritor);
    });
    expect('onscrollend' in window).toBe(false);
    const consultarTarefas = vi.fn(async () => [tarefa('Ligar para a família', 'pendente')]);
    montarVisaoCaso(raiz, paciente, fontes({ tarefas: { consultarTarefas } }), () => false);
    await aguardar();
    expect(consultarTarefas).not.toHaveBeenCalled();
    rolarPara(-8000);
    expect(consultarTarefas).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(bloco('tarefas').textContent).toContain('Ligar para a família'));
    expect(consultarTarefas).toHaveBeenCalledTimes(1);
  });

  it('com scrollend, lê no fim da rolagem', async () => {
    if (!('onscrollend' in window)) {
      Object.defineProperty(window, 'onscrollend', {
        value: null,
        configurable: true,
        writable: true,
      });
      onTestFinished(() => {
        Reflect.deleteProperty(window, 'onscrollend');
      });
    }
    const consultarTarefas = vi.fn(async () => [tarefa('Ligar para a família', 'pendente')]);
    montarVisaoCaso(raiz, paciente, fontes({ tarefas: { consultarTarefas } }), () => false);
    await aguardar();
    rolarPara(-8000);
    await new Promise((resolver) => setTimeout(resolver, 300));
    expect(consultarTarefas).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('scrollend'));
    await vi.waitFor(() => expect(consultarTarefas).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['pela pausa', false],
    ['por scrollend', true],
  ])('rolagem que para com o bloco abaixo da vista não lê (%s)', async (_rotulo, comScrollend) => {
    if (!comScrollend) {
      let dono: object | null = window;
      while (dono && !Object.hasOwn(dono, 'onscrollend')) dono = Object.getPrototypeOf(dono);
      const descritor = dono ? Object.getOwnPropertyDescriptor(dono, 'onscrollend') : undefined;
      if (dono) Reflect.deleteProperty(dono, 'onscrollend');
      onTestFinished(() => {
        if (dono && descritor) Object.defineProperty(dono, 'onscrollend', descritor);
      });
    } else if (!('onscrollend' in window)) {
      Object.defineProperty(window, 'onscrollend', {
        value: null,
        configurable: true,
        writable: true,
      });
      onTestFinished(() => {
        Reflect.deleteProperty(window, 'onscrollend');
      });
    }
    const consultarTarefas = vi.fn(async () => [tarefa('Ligar para a família', 'pendente')]);
    montarVisaoCaso(raiz, paciente, fontes({ tarefas: { consultarTarefas } }), () => false);
    await aguardar();
    rolarPara(3000); // ainda abaixo da vista
    if (comScrollend) window.dispatchEvent(new Event('scrollend'));
    await new Promise((resolver) => setTimeout(resolver, 300));
    expect(consultarTarefas).not.toHaveBeenCalled();
    expect(bloco('tarefas').querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('rolagem que não para não lê, nem quando o bloco cruza a vista', async () => {
    const consultarTarefas = vi.fn(async () => [tarefa('Ligar para a família', 'pendente')]);
    montarVisaoCaso(raiz, paciente, fontes({ tarefas: { consultarTarefas } }), () => false);
    await aguardar();
    // Passagem contínua, um passo a cada 40 ms (abaixo da pausa de parada): o bloco atravessa
    // a vista e sai por cima sem a rolagem parar.
    for (const passo of [3000, 1500, 400, -300, -1500, -4000]) {
      rolarPara(passo);
      await new Promise((resolver) => setTimeout(resolver, 40));
      expect(consultarTarefas).not.toHaveBeenCalled();
    }
    // Volta para baixo da vista antes de parar: nada foi mostrado nem lido.
    rolarPara(6000);
    await new Promise((resolver) => setTimeout(resolver, 300));
    expect(consultarTarefas).not.toHaveBeenCalled();
  });
});

it('bloco que já nasce na vista lê sem esperar o observador', async () => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  try {
    const consultarTarefas = vi.fn(async () => [tarefa('Ligar para a família', 'pendente')]);
    montarVisaoCaso(raiz, paciente, fontes({ tarefas: { consultarTarefas } }), () => false);
    await vi.waitFor(() => expect(bloco('tarefas').textContent).toContain('Ligar para a família'));
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  ['10', '6', '2', 'Mais perto da meta'],
  ['0', '0,5', '1', 'Mais perto da meta'],
  ['Não', 'Sim', 'Sim', 'Na meta'],
  ['Sim', 'Sim', 'Não', 'Sem mudança'],
  ['10 minutos com apoio', '6', '2', null],
  ['10', '6 dias', '2', null],
])(
  'compara somente medidas compatíveis no painel (%s, %s, %s)',
  async (inicial, atual, meta, tendencia) => {
    const registro = objetivo('Organizar a rotina', 'em andamento');
    montarVisaoCaso(
      raiz,
      paciente,
      fontes({
        objetivos: {
          consultarObjetivos: async () => ({
            itens: [
              {
                ...registro,
                objetivo: {
                  ...registro.objetivo,
                  situacaoInicial: inicial,
                  observacaoProgresso: `Indicador da equipe · Valor atual informado: ${atual}`,
                  medida: { resultadoEsperado: meta },
                },
              },
            ],
            proximo_cursor: null,
          }),
        },
      }),
      () => false,
    );
    await vi.waitFor(() => expect(bloco('objetivos').textContent).toContain('Indicador da equipe'));
    expect(
      Array.from(bloco('objetivos').querySelectorAll('dd'), (item) => item.textContent),
    ).toEqual([inicial, atual, meta]);
    expect(bloco('objetivos').querySelector('.visao-medidas strong')?.textContent ?? null).toBe(
      tendencia,
    );
  },
);

it('lista todas as tarefas abertas, desempata por prioridade e respeita o prazo primeiro', async () => {
  const criar = (nome: string, prazo: string, prioridade: string) => {
    const item = tarefa(nome, 'pendente');
    return { ...item, tarefa_id: nome, tarefa: { ...item.tarefa, prazo, prioridade } };
  };
  montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      tarefas: {
        consultarTarefas: async () => [
          criar('Conferir material', '2026-11-15', 'baixa'),
          criar('Revisar agenda', '2026-11-15', 'alta'),
          criar('Confirmar transporte', '2026-11-13', 'media'),
          tarefa('Concluída', 'concluida'),
        ],
      },
    }),
    () => false,
  );
  await vi.waitFor(() => expect(bloco('tarefas').querySelectorAll('li')).toHaveLength(3));
  expect(
    Array.from(bloco('tarefas').querySelectorAll('strong'), (item) => item.textContent),
  ).toEqual(['Confirmar transporte', 'Revisar agenda', 'Conferir material']);
  expect(bloco('tarefas').textContent).toContain('Prioridade média');
});

it('separa o atendimento por ocorrência dos registros recentes e exclui rascunhos e relatos familiares', async () => {
  const evento = {
    fonte: 'diario',
    subtipo: 'evolucao_profissional',
    tipo_evento: 'registro',
    registrado_em: '2026-11-20T12:00:00Z',
    detalhe: {},
  };
  const itens = [
    { ...evento, id: '1', fonte: 'tarefa', subtipo: null },
    { ...evento, id: '2', tipo_evento: 'rascunho', aconteceu_em: '2026-11-19' },
    { ...evento, id: '3', subtipo: 'relato_familiar', aconteceu_em: '2026-11-18' },
    { ...evento, id: '4', aconteceu_em: '2026-11-04' },
    { ...evento, id: '5', aconteceu_em: '2026-11-11', area: 'Rotina' },
  ];
  montarVisaoCaso(
    raiz,
    paciente,
    fontes({
      linhaTempo: {
        consultar: async () => ({
          paciente_id: id,
          papel: 'colaborador',
          itens,
          proximo_cursor: {},
        }),
      },
    }),
    () => false,
  );
  const recente = raiz.querySelector('.visao-caso-recente');
  await vi.waitFor(() =>
    expect(recente?.textContent).toContain('Último atendimento na prévia · 11/11/2026 · Rotina'),
  );
  expect(recente?.textContent).toContain('Último registro Tarefa · 20/11/2026');
});

it('abre a tarefa confirmada pelo título sem colocar o identificador na URL', async () => {
  const aoAbrirTarefa = vi.fn();
  const painel = render(
    createElement(TelaVisaoCaso, {
      paciente,
      fontes: fontes(),
      acessoPerdido: () => false,
      aoAbrirTarefa,
    }),
    { container: raiz },
  );
  const endereco = location.href;
  const destino = await painel.findByRole('button', {
    name: /Ligar para a família Atualizar tarefa/,
  });
  destino.click();
  expect(aoAbrirTarefa).toHaveBeenCalledWith(id);
  expect(location.href).toBe(endereco);
  painel.unmount();
});
