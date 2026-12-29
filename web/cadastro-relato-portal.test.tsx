// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  type AndamentoCadastroRelatoPortal,
  type ComandoCadastroRelatoPortal,
  comandoCadastroRelatoPortalSchema,
  definicaoAtualRelatoPortal,
  textoRelatoPortalSchema,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import { FalhaApi } from './api.js';
import { CadastroRelatoPortal } from './cadastro-relato-portal.js';

const caso = '10000000-0000-4000-8000-000000000001';
const rascunho = '10000000-0000-4000-8000-000000000011';
const recibo = '10000000-0000-4000-8000-000000000021';
const texto = '[TESTE] Relato fictício com duas linhas.\n  Outra linha.  ';
const inicial = {
  estado: 'inicial',
  paciente_id: caso,
  conferencia: { comando_id: '10000000-0000-4000-8000-000000000041', prova: 'A'.repeat(43) },
} as const;
const dados = { id: caso, nome: '[TESTE] Pessoa acompanhada', nome_preferencia: null };
const confirmar = 'Conferi os dados e quero continuar';
const enviar = 'Enviar à coordenação';

afterEach(cleanup);

it('retoma em nova sessão e repete o envio com a mesma revisão após resposta perdida', async () => {
  let andamento: AndamentoCadastroRelatoPortal = inicial;
  let versao = 0;
  const acessar = {
    dados,
    acessoPerdido: () => false,
    consultar: async () => andamento,
    executar: vi.fn(async (_caso: string, comando: ComandoCadastroRelatoPortal) => {
      if (comando.acao === 'salvar') {
        andamento = {
          estado: 'rascunho',
          paciente_id: caso,
          revisao: { id: rascunho, versao: ++versao },
          texto: comando.texto,
        };
      } else if (andamento.estado === 'rascunho') {
        andamento = {
          estado: 'enviado',
          paciente_id: caso,
          recibo: { id: recibo, recebido_em: '2026-12-14T11:00:00Z' },
        };
        throw new Error('[TESTE] Resposta perdida após o recebimento simulado.');
      }
      return andamento;
    }),
  };
  const tela = render(<CadastroRelatoPortal {...acessar} escopoSessao="sessao-a" />);
  const avancar = await screen.findByRole('button', { name: confirmar });
  expect(screen.getByText('Pessoa acompanhada')).toBeTruthy();
  expect(screen.queryByText(dados.nome)).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(avancar);

  const campo = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Seu relato' });
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Escreva seu relato' }),
    ),
  );
  expect(screen.queryByText('Pessoa acompanhada')).toBeNull();
  fireEvent.change(campo, { target: { value: texto } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await screen.findByText(/Rascunho salvo/);

  tela.rerender(<CadastroRelatoPortal {...acessar} escopoSessao="sessao-a-nova" />);
  expect(
    (await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Seu relato' })).value,
  ).toBe(texto);
  fireEvent.click(screen.getByRole('button', { name: enviar }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: enviar }));
  await screen.findByRole('heading', { name: 'Relato recebido' });
  expect(screen.queryByRole('textbox')).toBeNull();
  // Comprovante com a data do recebimento (2B): sem identificador, que a família não precisa.
  expect(screen.getByText('14/12/2026 às 08:00')).toBeTruthy();

  const envios = acessar.executar.mock.calls
    .map(([, comando]) => comando)
    .filter((comando) => comando.acao === 'enviar');
  const envio = { acao: 'enviar', revisao: { id: rascunho, versao: 2 } };
  expect(envios).toEqual([envio, envio]);
});

it('descarta leitura antiga ao mudar de sessão e não mostra texto se o acesso se perde ao salvar', async () => {
  let responder!: (andamento: AndamentoCadastroRelatoPortal) => void;
  let sinalAntigo: AbortSignal | undefined;
  const props = {
    dados,
    executar: vi.fn(async () => {
      throw new Error('[TESTE] Acesso revogado.');
    }),
    acessoPerdido: () => true,
  };
  const consultarAntiga = (_id: string, sinal: AbortSignal) => {
    sinalAntigo = sinal;
    return new Promise<AndamentoCadastroRelatoPortal>((resolver) => {
      responder = resolver;
    });
  };
  const tela = render(
    <CadastroRelatoPortal {...props} consultar={consultarAntiga} escopoSessao="sessao-a" />,
  );
  const novaLeitura: AndamentoCadastroRelatoPortal = {
    estado: 'rascunho',
    paciente_id: caso,
    revisao: { id: rascunho, versao: 1 },
    texto: '[TESTE] Texto da outra conta vinculada.',
  };
  tela.rerender(
    <CadastroRelatoPortal {...props} consultar={async () => novaLeitura} escopoSessao="sessao-b" />,
  );
  const campo = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Seu relato' });
  expect(sinalAntigo?.aborted).toBe(true);
  await act(async () => responder({ ...novaLeitura, texto }));
  expect(campo.value).toBe(novaLeitura.texto);

  fireEvent.change(campo, { target: { value: texto } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await screen.findByRole('heading', { name: 'Dados do caso' });
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByText(/Rascunho salvo/)).toBeNull();
});

it('preserva o texto aceito e recusa envio com autoria ou texto declarados pelo cliente', () => {
  expect(textoRelatoPortalSchema.parse(texto)).toBe(texto);
  expect(textoRelatoPortalSchema.safeParse(' \n ').success).toBe(false);
  const comando = { acao: 'enviar', revisao: { id: rascunho, versao: 1 } };
  expect(comandoCadastroRelatoPortalSchema.safeParse({ ...comando, autor_id: caso }).success).toBe(
    false,
  );
  expect(comandoCadastroRelatoPortalSchema.safeParse({ ...comando, texto }).success).toBe(false);
});

it('repete a mesma chave após perda de resposta e cria outra após confirmação', async () => {
  const salvo: AndamentoCadastroRelatoPortal = {
    estado: 'rascunho',
    paciente_id: caso,
    revisao: { id: rascunho, versao: 1 },
    texto: '',
  };
  const executar = vi.fn(async (_id: string, _pedido: ComandoCadastroRelatoPortal) => salvo);
  executar.mockRejectedValueOnce(new Error('[TESTE] Resposta de gravação perdida.'));
  render(
    <CadastroRelatoPortal
      escopoSessao="sessao-a"
      dados={dados}
      consultar={async () => inicial}
      executar={executar}
      acessoPerdido={() => false}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: confirmar }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: confirmar }));
  const campo = await screen.findByRole('textbox', { name: 'Seu relato' });
  expect(executar.mock.calls[0]?.[1]).toEqual({
    acao: 'salvar',
    revisao: null,
    texto: '',
    comando_id: inicial.conferencia.comando_id,
    prova_conferencia: inicial.conferencia.prova,
  });
  expect(executar.mock.calls[0]?.[1]).toEqual(executar.mock.calls[1]?.[1]);
  fireEvent.change(campo, { target: { value: texto } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await screen.findByText('Rascunho salvo.');
  expect(executar.mock.calls[2]?.[1]).toMatchObject({
    comando_id: expect.any(String),
    revisao: salvo.revisao,
    texto,
  });
  expect(executar.mock.calls[2]?.[1]).not.toMatchObject({
    comando_id:
      executar.mock.calls[0]?.[1].acao === 'salvar' ? executar.mock.calls[0][1].comando_id : '',
  });
});

it.each(['apoio', 'texto'])(
  'confere a gravação sem resposta antes de concluir a reversão de %s',
  async (tipo) => {
    const orientado = tipo === 'apoio';
    const definicao = definicaoAtualRelatoPortal;
    const salvo: AndamentoCadastroRelatoPortal = {
      estado: 'rascunho',
      paciente_id: caso,
      revisao: { id: rascunho, versao: 1 },
      texto: orientado ? '' : 'A',
      ...(orientado ? { orientacao: { definicao, escolhas: { apoio: null, momentos: [] } } } : {}),
    };
    const recebido = {
      ...salvo,
      revisao: { id: rascunho, versao: 2 },
      texto: orientado ? '' : 'B',
      ...(orientado ? { orientacao: { definicao, escolhas: { apoio: 0, momentos: [] } } } : {}),
    };
    const consultar = vi.fn().mockResolvedValueOnce(salvo).mockResolvedValueOnce(recebido);
    const executar = vi
      .fn()
      .mockRejectedValueOnce(new Error('[TESTE] Gravação concluída sem resposta.'))
      .mockResolvedValueOnce({ ...salvo, revisao: { id: rascunho, versao: 3 } });
    render(
      <CadastroRelatoPortal
        dados={dados}
        escopoSessao="sessao-a"
        consultar={consultar}
        executar={executar}
        acessoPerdido={() => false}
      />,
    );
    if (orientado) {
      fireEvent.click(await screen.findByRole('button', { name: 'Responder' }));
      fireEvent.click(screen.getByRole('radio', { name: 'começa sozinha' }));
    } else {
      fireEvent.change(await screen.findByRole('textbox'), { target: { value: 'B' } });
    }
    const salvar = orientado ? 'Salvar e continuar depois' : 'Salvar rascunho';
    fireEvent.click(screen.getByRole('button', { name: salvar }));
    await screen.findByRole('alert');
    if (orientado) {
      fireEvent.click(screen.getByRole('button', { name: 'Limpar escolha' }));
    } else {
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A' } });
    }
    fireEvent.click(screen.getByRole('button', { name: orientado ? 'Responder depois' : salvar }));
    expect(screen.queryByText('Rascunho salvo.')).toBeNull();
    expect(executar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('confirmar a gravação anterior');
    fireEvent.click(screen.getByRole('button', { name: 'Consultar revisão atual' }));
    await screen.findByText(/Mantivemos suas respostas/);
    if (orientado) {
      expect(screen.getAllByRole<HTMLInputElement>('radio').every((item) => !item.checked)).toBe(
        true,
      );
    }
    fireEvent.click(screen.getByRole('button', { name: orientado ? 'Salvar a remoção' : salvar }));
    await screen.findByText('Rascunho salvo.');
    expect(executar.mock.calls[1]?.[1]).toMatchObject({
      acao: 'salvar',
      revisao: recebido.revisao,
      texto: salvo.texto,
      ...(orientado ? { respostas: { apoio: null, momentos: [] } } : {}),
    });
  },
);

it('abre o rascunho sem orientação criado em outra sessão durante a conferência', async () => {
  const consultar = vi
    .fn()
    .mockResolvedValueOnce(inicial)
    .mockResolvedValueOnce({
      estado: 'rascunho',
      paciente_id: caso,
      revisao: { id: rascunho, versao: 1 },
      texto,
    });
  const executar = vi.fn().mockRejectedValue(new FalhaApi('conflito_versao', 409));
  render(
    <CadastroRelatoPortal
      escopoSessao="sessao-a"
      dados={dados}
      consultar={consultar}
      executar={executar}
      acessoPerdido={() => false}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: confirmar }));
  fireEvent.click(await screen.findByRole('button', { name: 'Conferir os dados novamente' }));
  const campo = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Seu relato' });
  expect(campo.value).toBe(texto);
  expect(executar).toHaveBeenCalledTimes(1);
});

it('recarrega a revisão concorrente sem gravar automaticamente nem perder o texto local', async () => {
  const salvo: AndamentoCadastroRelatoPortal = {
    estado: 'rascunho',
    paciente_id: caso,
    revisao: { id: rascunho, versao: 1 },
    texto: '',
  };
  const atual: AndamentoCadastroRelatoPortal = {
    ...salvo,
    revisao: { id: rascunho, versao: 2 },
    texto: '[TESTE] Outra aba.',
  };
  const consultar = vi.fn().mockResolvedValueOnce(salvo).mockResolvedValueOnce(atual);
  const executar = vi
    .fn(async (_id: string, pedido: ComandoCadastroRelatoPortal) =>
      pedido.acao === 'salvar' ? { ...atual, texto: pedido.texto } : atual,
    )
    .mockRejectedValueOnce(new FalhaApi('conflito_versao', 409));
  render(
    <CadastroRelatoPortal
      escopoSessao="sessao-a"
      dados={dados}
      consultar={consultar}
      executar={executar}
      acessoPerdido={() => false}
    />,
  );
  const campo = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Seu relato' });
  fireEvent.change(campo, { target: { value: texto } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Consultar revisão atual' }));
  await screen.findByText(/Mantivemos suas respostas/);
  expect(campo.value).toBe(texto);
  expect(executar).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await screen.findByText('Rascunho salvo.');
  expect(executar.mock.calls[1]?.[1]).toMatchObject({ revisao: atual.revisao, texto });
});

it.each(['somente escolha', 'escolhas múltiplas', 'somente texto'] as const)(
  'guia um grupo por vez e permite enviar %s',
  async (modo) => {
    let andamento: AndamentoCadastroRelatoPortal = inicial;
    const definicao = definicaoAtualRelatoPortal;
    const executar = vi.fn(async (_id: string, comando: ComandoCadastroRelatoPortal) => {
      if (comando.acao === 'enviar') {
        andamento = {
          estado: 'enviado',
          paciente_id: caso,
          recibo: {
            id: rascunho,
            recebido_em: '2026-12-14T11:00:00Z',
          },
        };
      } else {
        andamento = {
          estado: 'rascunho',
          paciente_id: caso,
          revisao: { id: rascunho, versao: (comando.revisao?.versao ?? 0) + 1 },
          texto: comando.texto,
          orientacao: {
            definicao,
            escolhas: {
              apoio: comando.respostas?.apoio ?? null,
              momentos: comando.respostas?.momentos ?? [],
            },
          },
        };
      }
      return andamento;
    });
    const props = { dados, consultar: async () => andamento, executar, acessoPerdido: () => false };
    const tela = render(<CadastroRelatoPortal {...props} escopoSessao="sessao-a" />);
    const conferir = await screen.findByRole('button', { name: confirmar });
    expect(screen.queryByRole('heading', { name: 'Relato para a equipe' })).toBeNull();
    fireEvent.click(conferir);
    fireEvent.click(await screen.findByRole('button', { name: 'Responder' }));
    expect(screen.getAllByRole<HTMLInputElement>('radio').every((opcao) => !opcao.checked)).toBe(
      true,
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Responder depois' }));
    expect(executar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('heading', { name: 'Relato recebido' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Responder' }));

    if (modo === 'somente escolha') {
      fireEvent.click(screen.getByRole('radio', { name: 'ainda não consegui observar' }));
      fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }));
      await screen.findByText('Rascunho salvo.');
      tela.rerender(<CadastroRelatoPortal {...props} escopoSessao="sessao-b" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Continuar relato' }));
      expect(
        screen.getByRole<HTMLInputElement>('radio', { name: 'ainda não consegui observar' })
          .checked,
      ).toBe(true);
    }

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((opcao) => !opcao.checked)).toBe(
      true,
    );
    if (modo === 'escolhas múltiplas') {
      fireEvent.click(screen.getByRole('checkbox', { name: 'em deslocamentos' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'ao organizar os passos' }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
    const observacao = screen.getByRole('textbox', { name: /O que costuma ajudar/ });
    expect(observacao.getAttribute('placeholder')).toBe(`ex.: ${definicao.observacao.exemplo}`);
    if (modo === 'somente texto') {
      expect(screen.queryByRole('button', { name: 'Enviar para revisão' })).toBeNull();
      fireEvent.change(observacao, { target: { value: texto } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para revisão' }));
    await screen.findByRole('heading', { name: 'Relato recebido' });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(executar.mock.calls.map(([, comando]) => comando).slice(-2)).toMatchObject([
      {
        acao: 'salvar',
        texto: modo === 'somente texto' ? texto : '',
        respostas: {
          versao: 1,
          apoio: modo === 'somente escolha' ? 3 : null,
          momentos: modo === 'escolhas múltiplas' ? [0, 2] : [],
        },
      },
      { acao: 'enviar', revisao: { id: rascunho, versao: 2 } },
    ]);
  },
);

it('preserva a escolha editada localmente e acolhe os outros campos da revisão concorrente', async () => {
  const salvo: AndamentoCadastroRelatoPortal = {
    estado: 'rascunho',
    paciente_id: caso,
    revisao: { id: rascunho, versao: 1 },
    texto: '',
    orientacao: {
      definicao: definicaoAtualRelatoPortal,
      escolhas: { apoio: null, momentos: [] },
    },
  };
  const atual: AndamentoCadastroRelatoPortal = {
    ...salvo,
    revisao: { id: rascunho, versao: 2 },
    texto,
    orientacao: { definicao: definicaoAtualRelatoPortal, escolhas: { apoio: 0, momentos: [2] } },
  };
  const consultar = vi.fn().mockResolvedValueOnce(salvo).mockResolvedValueOnce(atual);
  const executar = vi
    .fn(async (_id: string, _pedido: ComandoCadastroRelatoPortal) => atual)
    .mockRejectedValueOnce(new FalhaApi('conflito_versao', 409));
  render(
    <CadastroRelatoPortal
      escopoSessao="sessao-a"
      dados={dados}
      consultar={consultar}
      executar={executar}
      acessoPerdido={() => false}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Responder' }));
  fireEvent.click(screen.getByRole('radio', { name: 'precisa de um lembrete' }));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Consultar revisão atual' }));
  await screen.findByText(/Mantivemos suas respostas/);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }));
  await screen.findByText('Rascunho salvo.');
  expect(executar.mock.calls[1]?.[1]).toMatchObject({
    revisao: atual.revisao,
    texto,
    respostas: { versao: 1, apoio: 1, momentos: [2] },
  });
});

it('pede nova conferência após a recusa da prova anterior e só grava após novo clique', async () => {
  const conferencia = { comando_id: '10000000-0000-4000-8000-000000000042', prova: 'B'.repeat(43) };
  const consultar = vi
    .fn()
    .mockResolvedValueOnce(inicial)
    .mockResolvedValueOnce({ ...inicial, conferencia });
  const executar = vi
    .fn(
      async (
        _id: string,
        _comando: ComandoCadastroRelatoPortal,
      ): Promise<AndamentoCadastroRelatoPortal> => ({
        estado: 'rascunho',
        paciente_id: caso,
        revisao: { id: rascunho, versao: 1 },
        texto: '',
        orientacao: {
          definicao: definicaoAtualRelatoPortal,
          escolhas: { apoio: null, momentos: [] },
        },
      }),
    )
    .mockRejectedValueOnce(new FalhaApi('conflito_versao', 409));
  render(
    <CadastroRelatoPortal
      escopoSessao="sessao-a"
      dados={dados}
      consultar={consultar}
      executar={executar}
      acessoPerdido={() => false}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: confirmar }));
  fireEvent.click(await screen.findByRole('button', { name: 'Conferir os dados novamente' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Conferir os dados novamente' })).toBeNull(),
  );
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dados do caso' }));
  expect(executar).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('heading', { name: 'Relato para a equipe' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: confirmar }));
  await screen.findByRole('heading', { name: 'Relato para a equipe' });
  expect(executar.mock.calls.map(([, comando]) => comando)).toMatchObject([
    { comando_id: inicial.conferencia.comando_id, prova_conferencia: inicial.conferencia.prova },
    { comando_id: conferencia.comando_id, prova_conferencia: conferencia.prova },
  ]);
});

it.each([
  { tipo: 'radio', apoio: 0, momentos: [], observacao: '' },
  { tipo: 'múltipla', apoio: null, momentos: [0, 2], observacao: '' },
  { tipo: 'texto', apoio: null, momentos: [], observacao: texto },
])(
  'salva a retirada de $tipo e reabre vazio, sem recibo',
  async ({ tipo, apoio, momentos, observacao }) => {
    const definicao = definicaoAtualRelatoPortal;
    let salvo: AndamentoCadastroRelatoPortal = {
      estado: 'rascunho',
      paciente_id: caso,
      revisao: { id: rascunho, versao: 5 },
      texto: observacao,
      orientacao: { definicao, escolhas: { apoio, momentos } },
    };
    const executar = vi.fn(async (_id: string, comando: ComandoCadastroRelatoPortal) => {
      if (comando.acao !== 'salvar' || !comando.respostas)
        throw new Error('[TESTE] Esperava uma gravação.');
      salvo = {
        ...salvo,
        revisao: { id: rascunho, versao: 6 },
        texto: comando.texto,
        orientacao: {
          definicao,
          escolhas: { apoio: comando.respostas.apoio, momentos: comando.respostas.momentos },
        },
      };
      return salvo;
    });
    const props = { dados, consultar: async () => salvo, executar, acessoPerdido: () => false };
    const tela = render(<CadastroRelatoPortal {...props} escopoSessao="sessao-a" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar relato' }));
    const continuar = () => fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    if (tipo === 'radio') {
      fireEvent.click(screen.getByRole('button', { name: 'Limpar escolha' }));
    } else {
      continuar();
      if (tipo === 'múltipla') {
        fireEvent.click(screen.getByRole('checkbox', { name: 'ao organizar os passos' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'em deslocamentos' }));
      } else {
        continuar();
        fireEvent.change(screen.getByRole('textbox', { name: /O que costuma ajudar/ }), {
          target: { value: '' },
        });
      }
    }
    expect(screen.queryByRole('button', { name: 'Responder depois' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar a remoção' }));
    await screen.findByText('Rascunho salvo.');
    expect(executar).toHaveBeenCalledTimes(1);
    expect(executar.mock.calls[0]?.[1]).toMatchObject({
      acao: 'salvar',
      revisao: { id: rascunho, versao: 5 },
      texto: '',
      respostas: { versao: 1, apoio: null, momentos: [] },
    });

    tela.rerender(<CadastroRelatoPortal {...props} escopoSessao="sessao-b" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Responder' }));
    expect(screen.getAllByRole<HTMLInputElement>('radio').every((item) => !item.checked)).toBe(
      true,
    );
    continuar();
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').every((item) => !item.checked)).toBe(
      true,
    );
    continuar();
    expect(
      screen.getByRole<HTMLTextAreaElement>('textbox', { name: /O que costuma ajudar/ }).value,
    ).toBe('');
    expect(screen.queryByRole('button', { name: 'Enviar para revisão' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Responder depois' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Relato recebido' })).toBeNull();
  },
);
