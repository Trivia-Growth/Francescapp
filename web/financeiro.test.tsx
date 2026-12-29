// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElement, StrictMode } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { formatarCentavos, lerCentavos, TelaFinanceiro } from './financeiro';
import { criarAudienciaFinanceira } from './financeiro-audiencia';
import { FalhaApi } from './api';
import { esquecerRetomada } from './retomada-administracao';
import type { ServicoFinanceiro } from './servico-financeiro-http';

/** Dados fictícios. */
const profissional = '10000000-0000-4000-8000-000000000001';
const caso = '20000000-0000-4000-8000-000000000002';
const despesa = '30000000-0000-4000-8000-000000000003';
const financeiroSemHistorico = '30000000-0000-4000-8000-000000000004';
const catalogoFicticio = {
  equipe: [
    {
      usuario_id: profissional,
      nome: 'Ana Fictícia',
      perfil: 'profissional' as const,
      ativo: true,
    },
    {
      usuario_id: despesa,
      nome: 'Bia Fictícia',
      perfil: 'financeiro' as const,
      ativo: true,
      tem_historico_profissional: true,
    },
    {
      usuario_id: financeiroSemHistorico,
      nome: 'Dani Fictícia',
      perfil: 'financeiro' as const,
      ativo: true,
      tem_historico_profissional: false,
    },
    { usuario_id: caso, nome: 'Edi Fictícia', perfil: 'administrador' as const, ativo: true },
  ],
  casos: [{ paciente_id: caso, nome: 'Gabriel Fictício' }],
};

function servicoFalso(parcial: Partial<ServicoFinanceiro> = {}): ServicoFinanceiro {
  return {
    consultarAudiencia: vi.fn(async () => true),
    consultarCatalogo: vi.fn(async () => catalogoFicticio),
    listarValores: vi.fn(async () => []),
    registrarValor: vi.fn(),
    listarDespesas: vi.fn(async () => []),
    registrarDespesa: vi.fn(),
    enviarComprovante: vi.fn(),
    baixarComprovante: vi.fn(),
    consultarApuracao: vi.fn(),
    ...parcial,
  } as unknown as ServicoFinanceiro;
}

function montarEstrito(raiz: HTMLElement, servico: ServicoFinanceiro) {
  document.body.append(raiz);
  return render(createElement(StrictMode, null, createElement(TelaFinanceiro, { servico })), {
    container: raiz,
  }).unmount;
}

function montarFinanceiro(
  raiz: HTMLElement,
  servico: ServicoFinanceiro,
  contexto: { profissionalPadrao?: string; casoPadrao?: string } = {},
) {
  document.body.append(raiz);
  return render(createElement(TelaFinanceiro, { servico, ...contexto }), { container: raiz })
    .unmount;
}

/** Radix ativa a aba no `mousedown` (e no foco), não no `click`. */
function abrirAba(raiz: HTMLElement, nome: string) {
  const aba = [...raiz.querySelectorAll('[role="tab"]')].find((item) => item.textContent === nome);
  if (!aba) throw new Error(`Aba ausente: ${nome}`);
  fireEvent.mouseDown(aba, { button: 0, ctrlKey: false });
}

/** A lista de escolha por nome do painel aberto, já com os nomes carregados. */
async function escolha(raiz: HTMLElement, rotulo: string): Promise<HTMLSelectElement> {
  return vi.waitFor(() => {
    const alvo = [...raiz.querySelectorAll<HTMLSelectElement>('[role="tabpanel"] select')].find(
      (item) => raiz.querySelector(`label[for="${item.id}"]`)?.textContent?.startsWith(rotulo),
    );
    if (!alvo || alvo.disabled) throw new Error(`Escolha ausente: ${rotulo}`);
    return alvo;
  });
}

function botao(raiz: HTMLElement, texto: string): HTMLButtonElement {
  const alvo = [...raiz.querySelectorAll('button')].find((item) => item.textContent === texto);
  if (!alvo) throw new Error(`Botão ausente: ${texto}`);
  return alvo as HTMLButtonElement;
}

describe('valor em centavos (o contrato não carrega texto formatado)', () => {
  it('converte reais digitados para centavos inteiros', () => {
    expect(lerCentavos('1234,56')).toBe(123_456);
    expect(lerCentavos('1234.5')).toBe(123_450);
    expect(lerCentavos('80')).toBe(8_000);
  });

  it('recusa entrada que não é valor monetário, sem arredondar nem adivinhar', () => {
    for (const texto of ['', '-10', '0', '1,234', 'abc', '1e3', '1,2,3'])
      expect(lerCentavos(texto)).toBeNull();
  });

  it('apresenta centavos em reais só na tela', () => {
    expect(formatarCentavos(123_456).replace(/ /g, ' ')).toBe('R$ 1.234,56');
  });
});

describe('estados das telas financeiras (tarefa 4.1)', () => {
  it('mostra carregamento e depois o estado vazio, só após consulta bem-sucedida', async () => {
    const raiz = document.createElement('div');
    let liberar: (valor: never[]) => void = () => {};
    const listarValores = vi.fn(
      () =>
        new Promise<never[]>((resolve) => {
          liberar = resolve;
        }),
    );
    montarFinanceiro(raiz, servicoFalso({ listarValores } as Partial<ServicoFinanceiro>), {
      profissionalPadrao: profissional,
    });
    botao(raiz, 'Consultar valores').click();
    await vi.waitFor(() => expect(raiz.textContent).toContain('Consultando valores combinados…'));
    expect(raiz.querySelector('[data-forma="vazio"]')).not.toBeNull();
    expect(raiz.textContent).not.toContain('Nenhum valor combinado');
    liberar([]);
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Nenhum valor combinado registrado para esta pessoa.'),
    );
    expect(raiz.querySelector('[data-forma="vazio"]')).toBeNull();
  });

  it('erro não apresenta estado vazio nem dado de exemplo', async () => {
    const raiz = document.createElement('div');
    const listarValores = vi.fn().mockRejectedValue(new FalhaApi('servico_indisponivel'));
    montarFinanceiro(raiz, servicoFalso({ listarValores } as Partial<ServicoFinanceiro>), {
      profissionalPadrao: profissional,
    });
    botao(raiz, 'Consultar valores').click();
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Não foi possível consultar os valores.'),
    );
    expect(raiz.textContent).not.toContain('Nenhum valor combinado registrado');
    expect(raiz.querySelector('[data-financeiro="vazio"]')).toBeNull();
    expect(raiz.querySelector('[data-financeiro="linha"]')).toBeNull();
    expect(raiz.textContent).not.toMatch(/R\$/);
  });

  it('sucesso apresenta os valores formatados em reais', async () => {
    const raiz = document.createElement('div');
    const listarValores = vi.fn(async () => [
      {
        valor_id: '40000000-0000-4000-8000-000000000004',
        profissional_usuario_id: profissional,
        valor_turno_centavos: 20_000,
        vigencia: { inicio: '2026-11-01', fim: null },
        motivo: 'Combinado fictício',
        autor_usuario_id: profissional,
        registrado_em: '2026-11-01T12:00:00.000Z',
      },
    ]);
    montarFinanceiro(raiz, servicoFalso({ listarValores } as Partial<ServicoFinanceiro>), {
      profissionalPadrao: profissional,
    });
    botao(raiz, 'Consultar valores').click();
    await vi.waitFor(() => expect(raiz.textContent).toContain('Combinado fictício'));
    expect(raiz.textContent?.replace(/ /g, ' ')).toContain('R$ 200,00 por turno');
    expect(raiz.textContent).toContain('Combinado fictício');
  });

  it('resposta atrasada não pinta outra aba nem painel desmontado', async () => {
    const raiz = document.createElement('div');
    let liberar: (valor: unknown[]) => void = () => {};
    const listarValores = vi.fn(
      () =>
        new Promise<unknown[]>((resolve) => {
          liberar = resolve;
        }),
    );
    const desmontar = montarFinanceiro(
      raiz,
      servicoFalso({ listarValores } as unknown as Partial<ServicoFinanceiro>),
      { profissionalPadrao: profissional },
    );
    botao(raiz, 'Consultar valores').click();
    await vi.waitFor(() => expect(raiz.textContent).toContain('Consultando valores combinados…'));
    abrirAba(raiz, 'Apuração');
    await vi.waitFor(() => expect(raiz.textContent).toContain('Apurar período'));
    // Volta à aba: é outro painel, sem a consulta anterior.
    abrirAba(raiz, 'Valor por turno');
    await vi.waitFor(() => expect(raiz.textContent).not.toContain('Consultando valores'));
    liberar([
      {
        valor_id: '40000000-0000-4000-8000-000000000004',
        profissional_usuario_id: profissional,
        valor_turno_centavos: 99_900,
        vigencia: { inicio: '2026-11-01', fim: null },
        motivo: 'Resposta atrasada fictícia',
      },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(raiz.textContent).not.toContain('Resposta atrasada fictícia');
    expect(raiz.textContent).not.toMatch(/R\$/);
    desmontar();
    expect(raiz.textContent).toBe('');
  });

  it('consulta mais antiga que volta depois da mais nova não sobrescreve a lista', async () => {
    const raiz = document.createElement('div');
    const valor = (texto: string, centavos: number) => ({
      valor_id: '40000000-0000-4000-8000-000000000004',
      profissional_usuario_id: profissional,
      valor_turno_centavos: centavos,
      vigencia: { inicio: '2026-11-01', fim: null },
      motivo: texto,
    });
    let liberarAntiga: (valores: unknown[]) => void = () => {};
    const listarValores = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<unknown[]>((resolve) => {
            liberarAntiga = resolve;
          }),
      )
      .mockResolvedValue([valor('Lista nova fictícia', 20_000)]);
    const registrarValor = vi.fn(async () => valor('Registrado', 20_000));
    montarFinanceiro(
      raiz,
      servicoFalso({ listarValores, registrarValor } as unknown as Partial<ServicoFinanceiro>),
      { profissionalPadrao: profissional },
    );
    botao(raiz, 'Consultar valores').click();
    await vi.waitFor(() => expect(raiz.textContent).toContain('Consultando valores combinados…'));
    // Gravar um valor relê a lista enquanto a consulta anterior ainda não voltou.
    const formulario = [...raiz.querySelectorAll('form')].at(-1) as HTMLFormElement;
    const texto = [...formulario.querySelectorAll('input[type="text"]')] as HTMLInputElement[];
    const porRotulo = (rotulo: string) =>
      texto.find(
        (item) => formulario.querySelector(`label[for="${item.id}"]`)?.textContent === rotulo,
      );
    (porRotulo('Valor por turno') as HTMLInputElement).value = '200,00';
    (porRotulo('Motivo') as HTMLInputElement).value = 'Motivo fictício';
    (formulario.querySelector('input[type="date"]') as HTMLInputElement).value = '2026-11-01';
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(raiz.textContent).toContain('Lista nova fictícia'));
    liberarAntiga([valor('Lista antiga fictícia', 10_000)]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(raiz.textContent).toContain('Lista nova fictícia');
    expect(raiz.textContent).not.toContain('Lista antiga fictícia');
  });

  it('consulta funciona depois de o painel ser desmontado e remontado (modo estrito)', async () => {
    const raiz = document.createElement('div');
    const listarValores = vi.fn(async () => []);
    montarEstrito(raiz, servicoFalso({ listarValores } as Partial<ServicoFinanceiro>));
    botao(raiz, 'Consultar valores').click();
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Nenhum valor combinado registrado para esta pessoa.'),
    );
    expect(listarValores).toHaveBeenCalledTimes(1);
  });

  it('apuração com falha depois de um sucesso não mantém o total anterior', async () => {
    const raiz = document.createElement('div');
    const consultarApuracao = vi
      .fn()
      .mockResolvedValueOnce({
        origem: 'consulta_aberta' as const,
        consultado_em: '2026-11-19T12:00:10.000Z',
        profissional_usuario_id: profissional,
        periodo_inicio: '2026-11-01',
        periodo_fim: '2026-11-30',
        linhas: [],
        total_centavos: 12_300,
        pendentes: 0,
      })
      .mockRejectedValueOnce(new FalhaApi('servico_indisponivel'));
    montarFinanceiro(raiz, servicoFalso({ consultarApuracao } as Partial<ServicoFinanceiro>));
    abrirAba(raiz, 'Apuração');
    botao(raiz, 'Apurar período').click();
    await vi.waitFor(() => expect(raiz.textContent).toContain('Total R$'));
    botao(raiz, 'Apurar período').click();
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Não foi possível apurar o período.'),
    );
    expect(raiz.textContent).not.toContain('Total');
    expect(raiz.textContent).not.toMatch(/R\$/);
  });

  it('a apuração não mostra total antes da consulta e identifica os turnos pela situação ou horário de encerramento', async () => {
    const raiz = document.createElement('div');
    const consultarApuracao = vi.fn(async () => ({
      origem: 'consulta_aberta' as const,
      consultado_em: '2026-11-19T12:00:10.000Z',
      profissional_usuario_id: profissional,
      periodo_inicio: '2026-11-01',
      periodo_fim: '2026-11-30',
      linhas: [
        {
          turno_id: '00000000-0000-4000-8000-000000000010',
          profissional_usuario_id: profissional,
          situacao: 'pendente_valor' as const,
          data: '2026-11-19T01:15:00Z',
          valor_centavos: null,
          vigencia_id: null,
        },
        {
          turno_id: '00000000-0000-4000-8000-000000000011',
          profissional_usuario_id: profissional,
          situacao: 'pendente_resolucao' as const,
          data: null,
          valor_centavos: null,
          vigencia_id: null,
        },
      ],
      total_centavos: 0,
      pendentes: 2,
    }));
    montarFinanceiro(raiz, servicoFalso({ consultarApuracao } as Partial<ServicoFinanceiro>), {
      profissionalPadrao: profissional,
    });
    abrirAba(raiz, 'Apuração');
    expect(raiz.textContent).not.toMatch(/R\$/);
    botao(raiz, 'Apurar período').click();
    await vi.waitFor(() => expect(raiz.textContent).toContain('19/11/2026 às 09:00:10'));
    expect(raiz.textContent).toContain('18/11/2026 às 22:15:00');
    expect(raiz.textContent).toContain('Em andamento');
    expect(raiz.textContent).not.toContain('00000000-0000-4000-8000-00000000001');
  });
});

it('preenche o mês da apuração e explica a data apagada antes de consultar', async () => {
  const raiz = document.createElement('div');
  const consultarApuracao = vi.fn<ServicoFinanceiro['consultarApuracao']>();
  const desmontar = montarFinanceiro(raiz, servicoFalso({ consultarApuracao }), {
    profissionalPadrao: profissional,
  });
  abrirAba(raiz, 'Apuração');
  const campos = Array.from(raiz.querySelectorAll<HTMLInputElement>('input[data-valor-visivel]'));
  const [inicio, fim] = campos;
  if (!inicio || !fim) throw new Error('Campos de período ausentes.');
  expect(inicio.value).toMatch(/^01\/\d{2}\/\d{4}$/);
  expect(fim.value.slice(2)).toBe(inicio.value.slice(2));
  fireEvent.change(fim, { target: { value: '' } });
  fireEvent.click(botao(raiz, 'Apurar período'));
  expect(raiz.textContent).toContain('Escolha o fim do período.');
  expect(fim.getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(fim);
  expect(consultarApuracao).not.toHaveBeenCalled();
  desmontar();
});

describe('falha de persistência na despesa na interface (tarefa 2.7)', () => {
  async function prepararDespesa(
    registrarDespesa: ServicoFinanceiro['registrarDespesa'],
    registrarRevalidacao?: Parameters<typeof TelaFinanceiro>[0]['registrarRevalidacao'],
  ) {
    const raiz = document.createElement('div');
    const servico = servicoFalso({ registrarDespesa });
    document.body.append(raiz);
    render(
      createElement(TelaFinanceiro, {
        servico,
        casoPadrao: caso,
        ...(registrarRevalidacao ? { registrarRevalidacao } : {}),
      }),
      { container: raiz },
    );
    abrirAba(raiz, 'Despesas do caso');
    fireEvent.change(await escolha(raiz, 'Responsável pela despesa'), {
      target: { value: profissional },
    });
    const formulario = [...raiz.querySelectorAll('form')].at(-1) as HTMLFormElement;
    const entradas = [...formulario.querySelectorAll('input')];
    const porRotulo = (texto: string) =>
      entradas.find((item) =>
        formulario.querySelector(`label[for="${item.id}"]`)?.textContent?.startsWith(texto),
      ) as HTMLInputElement;
    porLabelValor(porRotulo('Descrição'), 'Transporte fictício');
    porLabelValor(porRotulo('Valor'), '12,34');
    porLabelValor(porRotulo('Data'), '2026-11-10');
    porLabelValor(porRotulo('Autorização'), 'Autorização fictícia');
    const arquivo = porRotulo('Comprovante');
    // O `File` do jsdom desta versão não implementa `arrayBuffer()`; o dublê entrega os
    // mesmos quatro campos que a tela lê de um arquivo escolhido pela pessoa.
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const ficheiro = {
      name: 'comprovante-ficticio.pdf',
      type: 'application/pdf',
      size: bytes.byteLength,
      arrayBuffer: async () => bytes.buffer,
    } as unknown as File;
    Object.defineProperty(arquivo, 'files', { value: [ficheiro], configurable: true });
    return { raiz, formulario, servico };
  }
  function porLabelValor(entrada: HTMLInputElement, valor: string) {
    entrada.value = valor;
  }

  it('informa a falha, não apresenta sucesso e não repete sozinha', async () => {
    const registrarDespesa = vi
      .fn()
      .mockRejectedValue(
        new FalhaApi('pendencia_externa'),
      ) as unknown as ServicoFinanceiro['registrarDespesa'];
    const { raiz, formulario } = await prepararDespesa(registrarDespesa);
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Não foi possível confirmar se a despesa'),
    );
    expect(raiz.textContent).not.toContain('Despesa registrada');
    // Uma única tentativa: a tela não reenvia por conta própria.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(registrarDespesa).toHaveBeenCalledTimes(1);
  });

  it('a repetição explícita reaproveita o mesmo lançamento e a mesma chave', async () => {
    const chamadas: { despesa_id: string; chave: string }[] = [];
    const registrarDespesa = vi.fn(async (entrada: { despesa_id: string }, chave: string) => {
      chamadas.push({ despesa_id: entrada.despesa_id, chave });
      throw new FalhaApi('pendencia_externa');
    }) as unknown as ServicoFinanceiro['registrarDespesa'];
    const { raiz, formulario } = await prepararDespesa(registrarDespesa);
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(chamadas).toHaveLength(1));
    const repetir = botao(raiz, 'Tentar de novo este mesmo lançamento');
    expect(repetir.hidden).toBe(false);
    repetir.click();
    await vi.waitFor(() => expect(chamadas).toHaveLength(2));
    expect(chamadas[0]?.despesa_id).toBe(chamadas[1]?.despesa_id);
    expect(chamadas[0]?.chave).toBe(chamadas[1]?.chave);
  });

  it('a retomada espera a escrita e preserva a chave usada para conferir a despesa', async () => {
    const gravacao =
      Promise.withResolvers<Awaited<ReturnType<ServicoFinanceiro['registrarDespesa']>>>();
    const registrar = vi
      .fn<ServicoFinanceiro['registrarDespesa']>()
      .mockReturnValue(gravacao.promise);
    let revalidar!: (sinal: AbortSignal) => Promise<void>;
    const { raiz, formulario, servico } = await prepararDespesa(registrar, (prova) => {
      revalidar = prova;
      return () => {};
    });
    botao(raiz, 'Consultar despesas').click();
    await vi.waitFor(() => expect(servico.listarDespesas).toHaveBeenCalledTimes(1));
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    const outraAba = [...raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (item) => item.textContent === 'Apuração',
    );
    await vi.waitFor(() => expect(outraAba?.disabled).toBe(true));

    const retomada = revalidar(new AbortController().signal);
    expect(servico.listarDespesas).toHaveBeenCalledTimes(1);
    gravacao.reject(new FalhaApi('pendencia_externa'));
    await retomada;
    expect(servico.listarDespesas).toHaveBeenCalledTimes(2);
    expect(registrar).toHaveBeenCalledTimes(1);

    botao(raiz, 'Tentar de novo este mesmo lançamento').click();
    await vi.waitFor(() => expect(registrar).toHaveBeenCalledTimes(2));
    expect(registrar.mock.calls[1]?.[0].despesa_id).toBe(registrar.mock.calls[0]?.[0].despesa_id);
    expect(registrar.mock.calls[1]?.[1]).toBe(registrar.mock.calls[0]?.[1]);
  });

  it('a aba não troca durante a gravacao da despesa', async () => {
    let liberar: (valor: unknown) => void = () => {};
    const chamadas: { despesa_id: string; chave: string }[] = [];
    const registrarDespesa = vi.fn(
      (entrada: { despesa_id: string }, chave: string) =>
        new Promise((resolve) => {
          chamadas.push({ despesa_id: entrada.despesa_id, chave });
          liberar = resolve;
        }),
    ) as unknown as ServicoFinanceiro['registrarDespesa'];
    const { raiz, formulario } = await prepararDespesa(registrarDespesa);
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(chamadas).toHaveLength(1));
    const outra = [...raiz.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (item) => item.textContent === 'Apuração',
    );
    await vi.waitFor(() => expect(outra?.disabled).toBe(true));
    abrirAba(raiz, 'Apuração');
    expect(raiz.textContent).toContain('Registrando despesa…');
    expect(raiz.textContent).not.toContain('Apurar período');
    liberar(undefined);
  });

  // Item 35, A4: a despesa ficava gravada com o comprovante recusado, a tela dizia que não
  // tinha salvo e repetir dava 409. Agora o arquivo segue no mesmo pedido do lançamento.
  it('lançamento e comprovante vão num pedido só, sem segundo envio', async () => {
    const registrarDespesa = vi.fn(async () => ({}) as never);
    const { raiz, formulario, servico } = await prepararDespesa(
      registrarDespesa as unknown as ServicoFinanceiro['registrarDespesa'],
    );
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Despesa registrada com o comprovante.'),
    );
    const [entrada] = registrarDespesa.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(entrada.arquivo_base64).toBe('JVBERg==');
    expect(servico.enviarComprovante).not.toHaveBeenCalled();
  });

  it('arquivo recusado diz que nada foi registrado e não oferece repetir o mesmo', async () => {
    const registrarDespesa = vi
      .fn()
      .mockRejectedValue(
        new FalhaApi('entrada_invalida', 422),
      ) as unknown as ServicoFinanceiro['registrarDespesa'];
    const { raiz, formulario } = await prepararDespesa(registrarDespesa);
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() => expect(raiz.textContent).toContain('A despesa não foi registrada'));
    expect(botao(raiz, 'Tentar de novo este mesmo lançamento').hidden).toBe(true);
  });

  it('comprovante que não abre pode ser enviado de novo pela própria despesa', async () => {
    const raiz = document.createElement('div');
    const linha = {
      despesa_id: '0e000000-0000-4000-8000-000000000001',
      paciente_id: caso,
      descricao: 'Material fictício',
      valor_centavos: 2000,
      data: '2026-12-05',
      responsavel_usuario_id: profissional,
      autorizacao: 'Autorização fictícia',
      autor_usuario_id: profissional,
      registrado_em: '2026-12-05T12:00:00.000Z',
      versao: 1,
      retificacao_de_versao: null,
      motivo_retificacao: null,
      tem_comprovante: true,
    };
    const enviarComprovante = vi.fn(async () => {});
    const servico = servicoFalso({
      listarDespesas: vi.fn(async () => [linha]) as never,
      baixarComprovante: vi.fn(async () => {
        throw new FalhaApi('servico_indisponivel', 503);
      }) as never,
      enviarComprovante: enviarComprovante as never,
    });
    montarFinanceiro(raiz, servico, { casoPadrao: caso });
    abrirAba(raiz, 'Despesas do caso');
    fireEvent.click(botao(raiz, 'Consultar despesas'));
    await vi.waitFor(() => expect(raiz.textContent).toContain('Material fictício'));
    fireEvent.click(botao(raiz, 'Abrir comprovante'));
    await vi.waitFor(() => expect(raiz.textContent).toContain('envie-o abaixo'));
    const entrada = [...raiz.querySelectorAll<HTMLInputElement>('input[type="file"]')].find(
      (item) =>
        raiz.querySelector(`label[for="${item.id}"]`)?.textContent?.startsWith('Comprovante desta'),
    );
    if (!entrada) throw new Error('Campo de reenvio ausente.');
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const ficheiro = {
      name: 'comprovante-ficticio.pdf',
      type: 'application/pdf',
      size: bytes.byteLength,
      arrayBuffer: async () => bytes.buffer,
    } as unknown as File;
    Object.defineProperty(entrada, 'files', { value: [ficheiro], configurable: true });
    fireEvent.click(botao(raiz, 'Enviar comprovante'));
    await vi.waitFor(() => expect(raiz.textContent).toContain('Comprovante enviado.'));
    expect(enviarComprovante).toHaveBeenCalledWith(
      caso,
      linha.despesa_id,
      { arquivo_base64: 'JVBERg==', mime_type: 'application/pdf', tamanho_bytes: 4 },
      expect.any(String),
    );
  });

  it('sem_permissao não oferece repetição', async () => {
    const registrarDespesa = vi
      .fn()
      .mockRejectedValue(
        new FalhaApi('sem_permissao', 403),
      ) as unknown as ServicoFinanceiro['registrarDespesa'];
    const { raiz, formulario } = await prepararDespesa(registrarDespesa);
    formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    await vi.waitFor(() =>
      expect(raiz.textContent).toContain('Sua conta não pode registrar despesas.'),
    );
    expect(botao(raiz, 'Tentar de novo este mesmo lançamento').hidden).toBe(true);
  });
});

describe('audiência financeira na interface (tarefa 4.2)', () => {
  it('renovar na mesma sessão revoga e avisa; a audiência vale até a resposta chegar', async () => {
    let resposta = true;
    let liberar: () => void = () => {};
    const aoMudar = vi.fn();
    const audiencia = criarAudienciaFinanceira(async () => {
      const valor = resposta;
      await new Promise<void>((resolve) => {
        liberar = resolve;
      });
      return valor;
    }, aoMudar);
    audiencia.sondar({ session_id: 's6', perfil: 'profissional' });
    liberar();
    await vi.waitFor(() => expect(audiencia.permitidaPara('s6')).toBe(true));
    aoMudar.mockClear();
    resposta = false;
    audiencia.sondar({ session_id: 's6', perfil: 'profissional' }, true);
    expect(audiencia.permitidaPara('s6')).toBe(true);
    liberar();
    await vi.waitFor(() => expect(aoMudar).toHaveBeenCalledTimes(1));
    expect(audiencia.permitidaPara('s6')).toBe(false);
  });

  it('sem renovar, a sessão já sondada não pergunta de novo', async () => {
    const consultar = vi.fn(async () => true);
    const audiencia = criarAudienciaFinanceira(consultar, () => {});
    audiencia.sondar({ session_id: 's7', perfil: 'profissional' });
    audiencia.sondar({ session_id: 's7', perfil: 'profissional' });
    expect(consultar).toHaveBeenCalledTimes(1);
  });

  // Isto SOMA aos testes de servidor (`netlify/functions/_shared/financeiro-nativo.test.ts`)
  // e de banco (`supabase/tests/financeiro_*_local.sql`). Ocultar a área NÃO é autorização:
  // a autorização continua no servidor e no banco, e estes casos só provam que a superfície
  // não aparece para quem o servidor já disse que não tem audiência.
  it('familiar nem chega a perguntar e nunca fica permitido', async () => {
    const consultar = vi.fn(async () => true);
    const audiencia = criarAudienciaFinanceira(consultar, () => {});
    audiencia.sondar({ session_id: 's1', perfil: 'familia' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(consultar).not.toHaveBeenCalled();
    expect(audiencia.permitidaPara('s1')).toBe(false);
  });

  it('profissional sem concessão financeira não libera a área', async () => {
    const audiencia = criarAudienciaFinanceira(
      async () => false,
      () => {},
    );
    audiencia.sondar({ session_id: 's2', perfil: 'profissional' });
    await vi.waitFor(() => expect(audiencia.permitidaPara('s2')).toBe(false));
  });

  it('profissional com concessão financeira libera a área só para a própria sessão', async () => {
    const audiencia = criarAudienciaFinanceira(
      async () => true,
      () => {},
    );
    audiencia.sondar({ session_id: 's3', perfil: 'profissional' });
    await vi.waitFor(() => expect(audiencia.permitidaPara('s3')).toBe(true));
    expect(audiencia.permitidaPara('outra-sessao')).toBe(false);
  });

  it('falha da sondagem mantém a área escondida', async () => {
    const audiencia = criarAudienciaFinanceira(
      async () => {
        throw new FalhaApi('servico_indisponivel');
      },
      () => {},
    );
    audiencia.sondar({ session_id: 's4', perfil: 'administrador' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(audiencia.permitidaPara('s4')).toBe(false);
  });

  it('sair esquece a audiência', async () => {
    const audiencia = criarAudienciaFinanceira(
      async () => true,
      () => {},
    );
    audiencia.sondar({ session_id: 's5', perfil: 'administrador' });
    await vi.waitFor(() => expect(audiencia.permitidaPara('s5')).toBe(true));
    audiencia.esquecer();
    expect(audiencia.permitidaPara('s5')).toBe(false);
  });
});

describe('conforto no celular (tarefa 4.3)', () => {
  it('o campo de valor pede teclado numérico e os alvos de toque são declarados', () => {
    const raiz = document.createElement('div');
    montarFinanceiro(raiz, servicoFalso());
    const valor = [...raiz.querySelectorAll('input')].find(
      (item) => item.getAttribute('inputmode') === 'decimal',
    );
    expect(valor).toBeDefined();
    expect(valor?.type).toBe('text');
    // Alvo de toque e foco visível vêm das primitivas do Sistema (`Campo`, 46px e
    // `focus-visible`); a medida real fica com `administracao-primitivas.pw.ts`.
    expect(raiz.querySelector('[role="tab"]')).not.toBeNull();
    expect(valor?.closest('.grid')?.querySelector(`label[for="${valor?.id}"]`)).not.toBeNull();
  });

  it('todo campo visível tem rótulo associado', () => {
    const raiz = document.createElement('div');
    montarFinanceiro(raiz, servicoFalso());
    const entradas = [...raiz.querySelectorAll('input:not([aria-hidden="true"])')];
    expect(entradas.some((entrada) => entrada.hasAttribute('data-valor-visivel'))).toBe(true);
    for (const entrada of entradas)
      expect(raiz.querySelector(`label[for="${entrada.id}"]`)).not.toBeNull();
  });

  it('nenhuma superfície financeira apresenta conteúdo clínico', () => {
    const raiz = document.createElement('div');
    montarFinanceiro(raiz, servicoFalso());
    for (const termo of ['medicaç', 'aferiç', 'passagem', 'ocorrência', 'prescriç', 'rotina'])
      expect(raiz.textContent?.toLowerCase()).not.toContain(termo);
  });
});

/* Redesign 3.4: aba e identificador consultado voltam ao reabrir na mesma sessão, sem nova
 * leitura automática; outra identidade começa vazia. */
describe('filtros retomáveis do financeiro', () => {
  it('recusa de consulta desmontada não apaga o filtro autorizado da aba atual', async () => {
    esquecerRetomada();
    let recusar = (erro: Error) => {
      throw erro;
    };
    const listarDespesas = vi.fn(
      () =>
        new Promise<never[]>((_, rejeitar) => {
          recusar = rejeitar;
        }),
    );
    const servico = {
      ...servicoFalso({ listarDespesas }),
      identidade: { usuario_id: profissional, session_id: caso },
    };
    const raiz = document.createElement('div');
    const desmontar = montarFinanceiro(raiz, servico, { casoPadrao: caso });
    abrirAba(raiz, 'Despesas do caso');
    fireEvent.click(botao(raiz, 'Consultar despesas'));
    await vi.waitFor(() => expect(listarDespesas).toHaveBeenCalledWith(caso));
    abrirAba(raiz, 'Valor por turno');
    fireEvent.change(await escolha(raiz, 'Profissional'), { target: { value: profissional } });
    fireEvent.click(botao(raiz, 'Consultar valores'));
    await vi.waitFor(() => expect(raiz.textContent).toContain('Nenhum valor combinado registrado'));
    await act(async () => recusar(new FalhaApi('sem_permissao', 403)));
    desmontar();
    raiz.remove();

    const volta = document.createElement('div');
    const desmontarVolta = montarFinanceiro(volta, servico);
    try {
      expect((await escolha(volta, 'Profissional')).value).toBe(profissional);
    } finally {
      desmontarVolta();
      volta.remove();
      esquecerRetomada();
    }
  });

  it('reabre na aba e com o identificador consultado, sem consultar sozinho', async () => {
    esquecerRetomada();
    const identidade = { usuario_id: profissional, session_id: caso };
    const listarDespesas = vi.fn(async () => []);
    const servico = { ...servicoFalso({ listarDespesas }), identidade } as ServicoFinanceiro;
    const raiz = document.createElement('div');
    const desmontar = montarFinanceiro(raiz, servico);
    abrirAba(raiz, 'Despesas do caso');
    fireEvent.change(await escolha(raiz, 'Caso'), { target: { value: caso } });
    botao(raiz, 'Consultar despesas').click();
    await vi.waitFor(() => expect(listarDespesas).toHaveBeenCalledWith(caso));
    desmontar();
    raiz.remove();

    const volta = document.createElement('div');
    const desmontarVolta = montarFinanceiro(volta, servico);
    expect(volta.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Despesas do caso',
    );
    expect((await escolha(volta, 'Caso')).value).toBe(caso);
    expect(listarDespesas).toHaveBeenCalledTimes(1);
    desmontarVolta();
    volta.remove();

    const outra = document.createElement('div');
    montarFinanceiro(outra, {
      ...servico,
      identidade: { usuario_id: despesa, session_id: caso },
    } as ServicoFinanceiro);
    expect(outra.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      'Valor por turno',
    );
    outra.remove();
    esquecerRetomada();
  });
});

/* Fatia 7: pessoa e caso escolhidos pelo nome, em vez de identificador digitado. */
describe('listas por nome no financeiro (fatia 7)', () => {
  it('escolhe o profissional pelo nome e consulta pelo identificador dele', async () => {
    const raiz = document.createElement('div');
    const listarValores = vi.fn(async () => []);
    montarFinanceiro(raiz, servicoFalso({ listarValores } as Partial<ServicoFinanceiro>));
    const lista = await escolha(raiz, 'Profissional');
    // Financeiro aparece como histórico apenas quando o catálogo confirma atuação anterior.
    expect([...lista.options].map((opcao) => opcao.textContent)).toEqual([
      'Selecione',
      'Ana Fictícia',
      'Bia Fictícia (histórico)',
    ]);
    expect(raiz.textContent).not.toContain('identificador');
    fireEvent.change(lista, { target: { value: profissional } });
    botao(raiz, 'Consultar valores').click();
    await vi.waitFor(() => expect(listarValores).toHaveBeenCalledWith(profissional));
  });

  it('usa a mesma elegibilidade na Apuração e mantém Financeiro ativo nas despesas', async () => {
    const raiz = document.createElement('div');
    montarFinanceiro(raiz, servicoFalso());
    abrirAba(raiz, 'Apuração');
    expect(
      [...(await escolha(raiz, 'Profissional')).options].map((opcao) => opcao.textContent),
    ).toEqual(['Selecione', 'Ana Fictícia', 'Bia Fictícia (histórico)']);
    abrirAba(raiz, 'Despesas do caso');
    expect(
      [...(await escolha(raiz, 'Responsável pela despesa')).options].map((opcao) => opcao.value),
    ).toContain(financeiroSemHistorico);
  });

  it('falha dos nomes não vira lista vazia e oferece carregar de novo', async () => {
    const raiz = document.createElement('div');
    const consultarCatalogo = vi
      .fn()
      .mockRejectedValueOnce(new FalhaApi('servico_indisponivel'))
      .mockResolvedValue(catalogoFicticio);
    montarFinanceiro(raiz, servicoFalso({ consultarCatalogo } as Partial<ServicoFinanceiro>));
    await vi.waitFor(() => expect(raiz.textContent).toContain('Os nomes não vieram agora.'));
    expect(raiz.textContent).not.toContain('Nenhum profissional com acesso ativo.');
    botao(raiz, 'Carregar os nomes de novo').click();
    await vi.waitFor(async () =>
      expect([...(await escolha(raiz, 'Profissional')).options][1]?.textContent).toBe(
        'Ana Fictícia',
      ),
    );
    expect(consultarCatalogo).toHaveBeenCalledTimes(2);
  });

  it('a despesa mostra o caso e o responsável pelo nome', async () => {
    const raiz = document.createElement('div');
    const listarDespesas = vi.fn(async () => [
      {
        despesa_id: despesa,
        paciente_id: caso,
        descricao: 'Transporte fictício',
        valor_centavos: 1234,
        data: '2026-11-10',
        responsavel_usuario_id: profissional,
        autorizacao: 'Autorização fictícia',
        autor_usuario_id: profissional,
        registrado_em: '2026-11-10T12:00:00.000Z',
        versao: 1,
        retificacao_de_versao: null,
        motivo_retificacao: null,
        tem_comprovante: false,
      },
    ]);
    montarFinanceiro(raiz, servicoFalso({ listarDespesas } as Partial<ServicoFinanceiro>));
    abrirAba(raiz, 'Despesas do caso');
    const lista = await escolha(raiz, 'Caso');
    expect([...lista.options].at(-1)?.textContent).toBe('Gabriel Fictício');
    fireEvent.change(lista, { target: { value: caso } });
    botao(raiz, 'Consultar despesas').click();
    await vi.waitFor(() => expect(raiz.textContent).toContain('Responsável: Ana Fictícia'));
  });
});

it('quem não recebe valor novo continua escolhível para o histórico, sem registrar valor', async () => {
  const raiz = document.createElement('div');
  const registrarValor = vi.fn();
  montarFinanceiro(raiz, servicoFalso({ registrarValor } as Partial<ServicoFinanceiro>));
  fireEvent.change(await escolha(raiz, 'Profissional'), { target: { value: despesa } });
  const formulario = [...raiz.querySelectorAll('form')].at(-1) as HTMLFormElement;
  const valor = [...formulario.querySelectorAll('input')].find(
    (item) => item.getAttribute('inputmode') === 'decimal',
  ) as HTMLInputElement;
  valor.value = '200,00';
  formulario.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  await vi.waitFor(() =>
    expect(raiz.textContent).toContain('Valor novo só para profissional com acesso ativo'),
  );
  expect(registrarValor).not.toHaveBeenCalled();
});
