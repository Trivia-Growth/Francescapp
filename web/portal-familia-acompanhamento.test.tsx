// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AcompanhamentoFamilia } from '../packages/contracts/src/portal-familia.js';
import { SecaoAcompanhamentoFamilia } from './acompanhamento-familia.js';
import { FalhaApi } from './api.js';
import { type AcessoPortalFamilia, PortalFamilia } from './portal-familia.js';

/** Dados fictícios. Transporte simulado: prova só a composição local da região. */
const caso = '10000000-0000-4000-8000-00000000000a';
const retorno = '70000000-0000-4000-8000-000000000001';
const secoes = [
  'dados',
  'agenda-familiar',
  'mensagens-familia',
  'diario',
  'falar-com-equipe',
  'documentos',
];
const indisponivel = () => new FalhaApi('servico_indisponivel', 503);
const dados: AcompanhamentoFamilia = {
  paciente_id: caso,
  identidade: null,
  compromissos: [],
  recados: [
    {
      id: '89000000-0000-4000-8000-000000000001',
      instante: '2026-12-02T10:00:00Z',
      texto: 'Recado antigo.',
    },
  ],
  retorno: {
    instante: '2026-12-03T10:00:00Z',
    diario_registro_id: retorno,
    trecho: 'Obrigada pelo relato, seguimos com a leitura.',
  },
};

function acesso(consultarAcompanhamento: AcessoPortalFamilia['consultarAcompanhamento']) {
  return {
    consultarAcompanhamento,
    consultarUltimoTurno: () => new Promise(() => {}),
    consultarFeed: async () => ({
      paciente_id: caso,
      itens: [],
      corte: '2026-12-03T00:00:00Z',
      equipe: [],
      proximo_cursor: null,
    }),
    consultarPlano: async () => ({ itens: [], mais: false }),
    marcarVisto: async (corte: string) => ({ visto_ate: corte }),
    aoPerderAcesso: vi.fn(),
    confirmarEscopo: async () => {},
    aoDesativar: vi.fn(),
    aoNegarPlano: vi.fn(),
    marca: { corte: undefined },
  } satisfies AcessoPortalFamilia;
}

const montar = (portas: AcessoPortalFamilia) =>
  render(
    <PortalFamilia
      pacienteId={caso}
      acesso={portas}
      legado={null}
      secoes={secoes}
      pontos={undefined}
    />,
  );
const atalhos = () =>
  within(screen.getByRole('navigation', { name: 'Ações do acompanhamento' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Portal da família · agenda, mensagens e Pedir retorno', () => {
  it('leva ao início das novidades sem marcar a leitura pela família', async () => {
    const portas = acesso(async () => dados);
    const marcarVisto = vi.fn(portas.marcarVisto);
    const feed = await portas.consultarFeed();
    montar({
      ...portas,
      marcarVisto,
      consultarFeed: async () => ({
        ...feed,
        itens: [{ tipo: 'diario', id: retorno, novo: true, publicado_em: '2026-12-02T10:00:00Z' }],
      }),
    });
    const ir = await screen.findByRole('button', { name: 'Ver novidades da equipe' });
    const titulo = screen.getByRole('heading', { name: 'Atualizações do caso' });
    titulo.scrollIntoView = vi.fn();
    fireEvent.click(ir);
    expect(document.activeElement).toBe(titulo);
    expect(marcarVisto).not.toHaveBeenCalled();
  });

  it('reserva as regiões antes da primeira leitura e conserva Pedir retorno em 503', async () => {
    let falhar!: (erro: unknown) => void;
    const leitura = vi.fn(
      () =>
        new Promise<AcompanhamentoFamilia>((_, rejeitar) => {
          falhar = rejeitar;
        }),
    );
    montar(acesso(leitura));
    // Espera própria: as regiões aparecem ocupadas e a ordem dos atalhos já é a final.
    await vi.waitFor(() => expect(leitura).toHaveBeenCalledTimes(1));
    const agenda = screen.getByRole('region', { name: 'Próximos compromissos' });
    expect(agenda.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'Mensagens da equipe' })).toBeTruthy();
    const ordem = atalhos();
    expect(ordem).toEqual(['Contar como foi o dia', 'Documentos', 'Agenda', 'Pedir retorno']);

    await act(async () => falhar(indisponivel()));
    // O Diário é independente da leitura da agenda: comunicação e histórico continuam.
    expect(atalhos()).toEqual(ordem);
    const mensagens = screen.getByRole('region', { name: 'Mensagens da equipe' });
    expect(within(mensagens).getByRole('link', { name: /Ver conversas no Diário/ })).toBeTruthy();
    expect(within(agenda).getByRole('alert').textContent).toContain('agenda e as mensagens');
  });

  it('mostra o trecho do retorno mais recente com destino localizado no Diário', async () => {
    montar(acesso(async () => dados));
    const mensagens = await screen.findByRole('region', { name: 'Mensagens da equipe' });
    await vi.waitFor(() => expect(mensagens.textContent).toContain(dados.retorno?.trecho));
    expect(mensagens.textContent).not.toContain('Recado antigo.');
    const destino = within(mensagens).getByRole('link', { name: /Ler o retorno no Diário/ });
    expect(destino.getAttribute('href')).toBe(`#paciente/${caso}/diario`);
    expect(destino.dataset.registroDiario).toBe(retorno);
  });

  it('recolhe Pedir retorno quando o Diário não está liberado', async () => {
    render(
      <PortalFamilia
        pacienteId={caso}
        acesso={acesso(async () => dados)}
        legado={null}
        secoes={secoes.filter((secao) => secao !== 'diario')}
        pontos={undefined}
      />,
    );
    await screen.findByText(dados.retorno?.trecho ?? '');
    expect(atalhos()).toEqual(['Documentos', 'Agenda']);
    expect(screen.queryByRole('link', { name: /Ler o retorno no Diário/ })).toBeNull();
  });
});

describe('Mensagens da equipe em página própria', () => {
  it('após 503 o retry por teclado leva o foco ao título da região', async () => {
    const leituras = [Promise.reject(indisponivel()), new Promise<AcompanhamentoFamilia>(() => {})];
    for (const leitura of leituras) leitura.catch(() => {});
    const consultar = vi.fn(() => leituras.shift() as Promise<AcompanhamentoFamilia>);
    render(
      <SecaoAcompanhamentoFamilia
        tipo="mensagens-familia"
        pacienteId={caso}
        consultar={consultar}
        diarioLiberado
        aoPerderAcesso={vi.fn()}
      />,
    );
    const tentar = await screen.findByRole('button', { name: 'Tentar novamente' });
    expect(screen.getByRole('link', { name: 'Ver conversas no Diário' })).toBeTruthy();
    tentar.focus();
    fireEvent.click(tentar);
    await vi.waitFor(() => expect(consultar).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Mensagens da equipe' }),
    );
    // O Diário continua disponível enquanto a releitura não volta.
    expect(screen.getByRole('link', { name: 'Ver conversas no Diário' })).toBeTruthy();
  });
});

it('mostra a previsão de revisão e o título de apresentação no resumo do plano', async () => {
  render(
    <PortalFamilia
      pacienteId={caso}
      acesso={{
        ...acesso(async () => dados),
        consultarPlano: async () => ({
          itens: [
            {
              id: caso,
              descricao: '[TESTE] Caminhar no parque',
              estado: 'revisar',
              dataRevisao: '2020-01-10',
            },
          ],
          mais: false,
        }),
      }}
      legado={null}
      secoes={[...secoes, 'plano']}
      pontos={undefined}
    />,
  );
  await screen.findByText('Caminhar no parque');
  expect(screen.getByText('A equipe precisa revisar este objetivo')).toBeTruthy();
  expect(screen.getByText(/A revisão estava prevista para/)).toBeTruthy();
  expect(screen.queryByText(/\[TESTE\]/)).toBeNull();
});
