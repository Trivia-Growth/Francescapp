// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  definicaoAtualRelatoPortal,
  type RelatoParaIncorporar,
} from '../packages/contracts/src/cadastro-relato-portal.js';
import { FalhaApi } from './api.js';
import { bloquearDialogosDaSessao } from './bloqueio-dialogos-sessao.js';
import { mostraRelatosPortal } from './relatos-portal-acesso.js';
import {
  AnamneseComRelatosPortal,
  PainelRelatosPortal,
  type ServicoRelatosPortal,
} from './relatos-portal-cm.js';

const caso = '41000000-0000-4000-8000-000000000001';
const relatoId = '41000000-0000-4000-8000-000000000002';
const autor = '41000000-0000-4000-8000-000000000003';
const recebido_em = '2026-12-14T13:32:00Z';
const lido: RelatoParaIncorporar = {
  relato: {
    origem: 'portal',
    id: relatoId,
    versao: 1,
    paciente_id: caso,
    autor_id: autor,
    recebido_em,
    texto: '[TESTE] Relato fictício da família.',
  },
  incorporacao: null,
};
const servico = (parcial: Partial<ServicoRelatosPortal> = {}): ServicoRelatosPortal => ({
  listar: vi.fn(async () => ({
    itens: [{ id: relatoId, autor_id: autor, recebido_em, incorporacao: null }],
  })),
  ler: vi.fn(async () => lido),
  incorporar: vi.fn(
    async () => ({ incorporado: true, repeticao: false, anamnese_versao: 8 }) as const,
  ),
  ...parcial,
});
const abrir = (container: HTMLElement) => {
  const detalhes = container.querySelector('details');
  if (!detalhes) throw new Error('Painel ausente');
  detalhes.open = true;
  fireEvent(detalhes, new Event('toggle'));
  return detalhes;
};

afterEach(() => {
  cleanup();
  bloquearDialogosDaSessao(false);
});

it('lê escolhas sem texto com os rótulos do envio e as oculta ao bloquear a sessão', async () => {
  const definicao = {
    ...definicaoAtualRelatoPortal,
    apoio: { pergunta: 'Qual apoio?', opcoes: ['[TESTE] Apoio original'] },
  };
  const s = servico({
    ler: async () => ({
      ...lido,
      relato: {
        ...lido.relato,
        texto: '',
        orientacao: { definicao, escolhas: { apoio: 0, momentos: [1] } },
      },
    }),
  });
  const tela = render(
    <PainelRelatosPortal servico={s} acessoPerdido={() => false} aoIncorporar={vi.fn()} />,
  );
  abrir(tela.container);
  fireEvent.click(await screen.findByRole('button', { name: 'Ler relato' }));
  const original = await screen.findByText(/Apoio original/);
  expect(original.textContent).toBe(
    'Qual apoio?\n[TESTE] Apoio original\n\nEm que momentos a ajuda costuma ser útil?\nnas mudanças de rotina',
  );
  act(() => bloquearDialogosDaSessao(true));
  expect(tela.container.textContent).not.toContain('Apoio original');
});

it('lista só ao abrir, lê, confirma e incorpora um passo de cada vez', async () => {
  const s = servico();
  const aoIncorporar = vi.fn();
  const tela = render(
    <PainelRelatosPortal servico={s} acessoPerdido={() => false} aoIncorporar={aoIncorporar} />,
  );
  expect(s.listar).not.toHaveBeenCalled();
  abrir(tela.container);
  expect(await screen.findByText(/Enviado pelo Portal da família em/)).toBeTruthy();
  expect(screen.getByText('Novo: ainda não está na Anamnese')).toBeTruthy();
  expect(screen.queryByText(lido.relato.texto)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Ler relato' }));
  expect(await screen.findByText(lido.relato.texto)).toBeTruthy();
  expect(screen.getByText(/o relato original continua guardado/)).toBeTruthy();
  expect(s.incorporar).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Incorporar à Anamnese' }));
  expect(screen.getByRole('heading', { name: 'Incorporar este relato?' })).toBeTruthy();
  expect(screen.getByText(/O original não muda/)).toBeTruthy();
  expect(s.incorporar).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Incorporar' }));
  expect(await screen.findByText(/faz parte da Anamnese \(versão 8\)/)).toBeTruthy();
  expect(s.incorporar).toHaveBeenCalledWith(relatoId, expect.any(AbortSignal));
  expect(aoIncorporar).toHaveBeenCalledTimes(1);
  expect(s.listar).toHaveBeenCalledTimes(2);
});

it('relato já incorporado aparece marcado e sem o botão de incorporar', async () => {
  const s = servico({
    listar: vi.fn(async () => ({
      itens: [
        {
          id: relatoId,
          autor_id: autor,
          recebido_em,
          incorporacao: { anamnese_versao: 7, incorporado_em: recebido_em },
        },
      ],
    })),
    ler: vi.fn(async () => ({
      ...lido,
      incorporacao: { anamnese_versao: 7, incorporado_em: recebido_em },
    })),
  });
  const tela = render(
    <PainelRelatosPortal servico={s} acessoPerdido={() => false} aoIncorporar={vi.fn()} />,
  );
  abrir(tela.container);
  expect(await screen.findByText('Já está na Anamnese (versão 7)')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ler relato' }));
  expect(await screen.findByText(/já está na Anamnese \(versão 7\)/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Incorporar à Anamnese' })).toBeNull();
});

it('explica conflito e tamanho máximo sem perder o relato aberto', async () => {
  const incorporar = vi
    .fn()
    .mockRejectedValueOnce(new FalhaApi('conflito_versao', 409))
    .mockRejectedValueOnce(new FalhaApi('anamnese_cheia', 422));
  const tela = render(
    <PainelRelatosPortal
      servico={servico({ incorporar })}
      acessoPerdido={() => false}
      aoIncorporar={vi.fn()}
    />,
  );
  abrir(tela.container);
  fireEvent.click(await screen.findByRole('button', { name: 'Ler relato' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Incorporar à Anamnese' }));
  fireEvent.click(screen.getByRole('button', { name: 'Incorporar' }));
  expect(await screen.findByText(/foi atualizada enquanto você lia/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Incorporar' }));
  expect(await screen.findByText(/A Anamnese está cheia/)).toBeTruthy();
});

it.each([
  [403, 'sem_permissao'],
  [404, 'nao_encontrado'],
] as const)('%s dá a mesma mensagem e não derruba a sessão', async (status, codigo) => {
  const acessoPerdido = vi.fn(() => true);
  const tela = render(
    <PainelRelatosPortal
      servico={servico({ ler: vi.fn().mockRejectedValue(new FalhaApi(codigo, status)) })}
      acessoPerdido={acessoPerdido}
      aoIncorporar={vi.fn()}
    />,
  );
  abrir(tela.container);
  fireEvent.click(await screen.findByRole('button', { name: 'Ler relato' }));
  expect(await screen.findByText('Não foi possível abrir este relato agora.')).toBeTruthy();
  expect(acessoPerdido).not.toHaveBeenCalled();
  expect(screen.queryByText(lido.relato.texto)).toBeNull();
});

it('401 pede novo acesso', async () => {
  const acessoPerdido = vi.fn(() => true);
  const tela = render(
    <PainelRelatosPortal
      servico={servico({ listar: vi.fn().mockRejectedValue(new FalhaApi('nao_autenticado', 401)) })}
      acessoPerdido={acessoPerdido}
      aoIncorporar={vi.fn()}
    />,
  );
  abrir(tela.container);
  await vi.waitFor(() => expect(acessoPerdido).toHaveBeenCalledTimes(1));
});

it('troca de caso cancela a leitura e descarta a resposta antiga', async () => {
  let responder!: (valor: RelatoParaIncorporar) => void;
  const ler = vi.fn(
    (_id: string, _sinal: AbortSignal) =>
      new Promise<RelatoParaIncorporar>((resolve) => {
        responder = resolve;
      }),
  );
  const s = servico({ ler });
  const tela = render(
    <PainelRelatosPortal
      key={caso}
      servico={s}
      acessoPerdido={() => false}
      aoIncorporar={vi.fn()}
    />,
  );
  abrir(tela.container);
  fireEvent.click(await screen.findByRole('button', { name: 'Ler relato' }));
  const sinal = ler.mock.calls[0]?.[1];
  tela.rerender(
    <PainelRelatosPortal
      key="outro"
      servico={s}
      acessoPerdido={() => false}
      aoIncorporar={vi.fn()}
    />,
  );
  expect(sinal?.aborted).toBe(true);
  await act(async () => responder(lido));
  expect(screen.queryByText(lido.relato.texto)).toBeNull();
});

it('remonta a Anamnese depois de uma incorporação nova', async () => {
  let montagens = 0;
  function Anamnese() {
    montagens++;
    return <section aria-label="Anamnese" />;
  }
  const tela = render(
    <AnamneseComRelatosPortal
      servico={servico()}
      acessoPerdido={() => false}
      anamnese={<Anamnese />}
    />,
  );
  const antes = montagens;
  abrir(tela.container);
  fireEvent.click(await screen.findByRole('button', { name: 'Ler relato' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Incorporar à Anamnese' }));
  fireEvent.click(screen.getByRole('button', { name: 'Incorporar' }));
  await screen.findByText(/faz parte da Anamnese/);
  expect(montagens).toBeGreaterThan(antes);
  expect(screen.getByRole('region', { name: 'Anamnese' })).toBeTruthy();
});

it('a Administradora e o case manager veem o painel; outros perfis não (D2B-3)', () => {
  expect(mostraRelatosPortal({ perfil: 'administrador' })).toBe(true);
  expect(mostraRelatosPortal({ perfil: 'profissional', funcao: 'case_manager' })).toBe(true);
  expect(mostraRelatosPortal({ perfil: 'profissional', funcao: 'terapeuta' })).toBe(false);
  expect(mostraRelatosPortal({ perfil: 'familia' })).toBe(false);
  expect(mostraRelatosPortal({ perfil: 'financeiro' })).toBe(false);
});

it.each([403, 404])(
  'lista com %s explica quem incorpora, sem "Tentar novamente"',
  async (status) => {
    const listar = vi.fn().mockRejectedValue(new FalhaApi('sem_permissao', status));
    const acessoPerdido = vi.fn(() => true);
    const tela = render(
      <PainelRelatosPortal
        servico={servico({ listar })}
        acessoPerdido={acessoPerdido}
        aoIncorporar={vi.fn()}
      />,
    );
    abrir(tela.container);
    expect(
      await screen.findByText(/case manager titular do caso ou a Administradora/),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
    expect(acessoPerdido).not.toHaveBeenCalled();
    expect(listar).toHaveBeenCalledTimes(1);
  },
);

it('Anamnese cheia tem mensagem própria', async () => {
  const tela = render(
    <PainelRelatosPortal
      servico={servico({
        incorporar: vi.fn().mockRejectedValue(new FalhaApi('anamnese_cheia', 422)),
      })}
      acessoPerdido={() => false}
      aoIncorporar={vi.fn()}
    />,
  );
  abrir(tela.container);
  fireEvent.click(await screen.findByRole('button', { name: 'Ler relato' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Incorporar à Anamnese' }));
  fireEvent.click(screen.getByRole('button', { name: 'Incorporar' }));
  expect(await screen.findByText(/A Anamnese está cheia/)).toBeTruthy();
});

it('ao voltar à Anamnese, o relato antigo só pode ser lido após uma nova prova de alçada', async () => {
  const listar = vi
    .fn<ServicoRelatosPortal['listar']>()
    .mockResolvedValueOnce({
      itens: [{ id: relatoId, autor_id: autor, recebido_em, incorporacao: null }],
    })
    .mockRejectedValueOnce(new FalhaApi('sem_permissao', 403));
  const s = servico({ listar });
  const tela = render(
    <AnamneseComRelatosPortal
      servico={s}
      acessoPerdido={() => false}
      anamnese={<p>[TESTE] Anamnese autorizada pelo vínculo</p>}
    />,
  );
  abrir(tela.container);
  fireEvent.click(await screen.findByRole('button', { name: 'Ler relato' }));
  await screen.findByText(lido.relato.texto);
  act(() => bloquearDialogosDaSessao(true));
  expect(tela.container.textContent).not.toContain(lido.relato.texto);
  act(() => bloquearDialogosDaSessao(false));
  expect(screen.getByText('[TESTE] Anamnese autorizada pelo vínculo')).toBeTruthy();
  expect(screen.queryByText(lido.relato.texto)).toBeNull();

  abrir(tela.container);
  await screen.findByText(/Quem incorpora relatos da família é o case manager titular/);
  expect(listar).toHaveBeenCalledTimes(2);
  expect(s.ler).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(lido.relato.texto)).toBeNull();
});
