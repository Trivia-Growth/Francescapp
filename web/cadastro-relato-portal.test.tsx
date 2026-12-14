// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  type AndamentoCadastroRelatoPortal,
  type ComandoCadastroRelatoPortal,
  comandoCadastroRelatoPortalSchema,
  textoRelatoPortalSchema,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import { CadastroRelatoPortal } from './cadastro-relato-portal.js';

const caso = '10000000-0000-4000-8000-000000000001';
const rascunho = '10000000-0000-4000-8000-000000000011';
const recibo = '10000000-0000-4000-8000-000000000021';
const texto = '[TESTE] Relato fictício com duas linhas.\n  Outra linha.  ';
const inicial = { estado: 'inicial', paciente_id: caso } as const;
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
  expect(screen.getByText(dados.nome)).toBeTruthy();
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(avancar);

  const campo = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Seu relato' });
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Escreva seu relato' }));
  expect(screen.queryByText(dados.nome)).toBeNull();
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
  await screen.findByRole('heading', { name: 'Cadastro e relato' });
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
