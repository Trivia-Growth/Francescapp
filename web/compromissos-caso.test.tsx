// @vitest-environment jsdom
// J5/J6: a tela respeita a projeção do servidor (colega sem conteúdo nem ação), mantém os
// turnos quando os compromissos falham e envia criação e pedido com os dados esperados.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  CompromissoFamilia,
  CompromissosCaso,
} from '../packages/contracts/src/compromisso-caso.js';
import { CompromissosFamilia, SecaoAcompanhamentoFamilia } from './acompanhamento-familia.js';
import { AgendaOperacao } from './agenda-operacao.js';
import { FalhaApi } from './api.js';
import { lerRota } from './casca-react.js';
import { PedidosRemarcacao, type ServicoCompromissos } from './compromissos-caso.js';
import { hashCompromissoFamilia, lerRotaFicha } from './ficha-paciente.js';
import { hashCompromissoAgenda, lerDestaqueAgenda } from './rota-compromisso.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.location.hash = '';
});

const caso = '10000000-0000-4000-8000-000000000002';
const eu = '10000000-0000-4000-8000-000000000003';
const colega = '10000000-0000-4000-8000-000000000004';

function servico(dados: CompromissosCaso | Error, extra: Partial<ServicoCompromissos> = {}) {
  return {
    ler: vi.fn(() => (dados instanceof Error ? Promise.reject(dados) : Promise.resolve(dados))),
    criar: vi.fn().mockResolvedValue({ id: caso, paciente_id: caso, versao: 1 }),
    alterar: vi.fn(),
    lerRemarcacoes: vi.fn().mockResolvedValue({ itens: [], expirados: [] }),
    decidir: vi.fn(),
    ...extra,
  } satisfies ServicoCompromissos;
}

// A Agenda abre na semana corrente de São Paulo. Os horários da fixture ficam
// no mesmo dia civil, inclusive quando esta suíte roda no domingo à noite.
const agora = new Date('2026-12-07T15:00:00Z');
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(agora);
});
const inicio = new Date(agora.getTime() + 60 * 60 * 1000).toISOString();
const fim = new Date(agora.getTime() + 2 * 60 * 60 * 1000).toISOString();
const dados: CompromissosCaso = {
  itens: [
    {
      id: '20000000-0000-4000-8000-000000000001',
      paciente_id: caso,
      paciente_nome: 'Gabriel fictício',
      versao: 1,
      inicio,
      fim,
      tipo: 'sessao',
      situacao: 'previsto',
      completo: true,
      profissional_id: eu,
      profissional_nome: 'Ana fictícia',
      modalidade: 'online',
      local: null,
      audiencia: 'equipe_e_familia',
      remarcacao_aberta: false,
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      paciente_id: caso,
      paciente_nome: 'Gabriel fictício',
      versao: 1,
      inicio,
      fim,
      tipo: 'consulta',
      situacao: 'previsto',
      completo: false,
    },
  ],
  casos: [{ paciente_id: caso, nome: 'Gabriel fictício', gere: false, equipe: [] }],
};

it('mostra ao colega só horário e tipo, sem ação de alterar', async () => {
  render(
    <AgendaOperacao
      ler={vi.fn().mockResolvedValue([])}
      revalidacao={0}
      compromissos={servico(dados)}
      usuarioId={eu}
    />,
  );
  const alheio = (await screen.findByText('Compromisso de colega do caso')).closest('li');
  expect(alheio?.getAttribute('data-completo')).toBe('false');
  expect(within(alheio as HTMLElement).queryByRole('button')).toBeNull();
  const proprio = (await screen.findByText('Visível à família')).closest('li') as HTMLElement;
  expect(proprio.getAttribute('data-completo')).toBe('true');
  expect(within(proprio).getByRole('button', { name: /Alterar Sessão/ })).toBeTruthy();
});

it('mantém os turnos quando os compromissos falham e cala o interruptor desligado', async () => {
  const turno = {
    id: '30000000-0000-4000-8000-000000000001',
    paciente_id: caso,
    profissional_id: eu,
    paciente_nome: 'Gabriel fictício',
    profissional_nome: 'Ana fictícia',
    inicio,
    fim,
    tipo: 'previsto' as const,
    observado_em: null,
  };
  const ler = vi.fn().mockResolvedValue([turno]);
  const { rerender } = render(
    <AgendaOperacao
      ler={ler}
      revalidacao={0}
      compromissos={servico(new FalhaApi('servico_indisponivel', 503))}
      usuarioId={eu}
    />,
  );
  expect(await screen.findByText(/compromissos do caso não carregaram/)).toBeTruthy();
  expect(screen.getByText('Turno previsto')).toBeTruthy();

  rerender(
    <AgendaOperacao
      ler={ler}
      revalidacao={1}
      compromissos={servico(new FalhaApi('nao_encontrado', 404))}
      usuarioId={eu}
    />,
  );
  await waitFor(() => expect(screen.queryByText(/não carregaram/)).toBeNull());
  expect(await screen.findByText('Turno previsto')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Novo compromisso/ })).toBeNull();
});

it.each([false, true])(
  'cria para a própria pessoa e só publica após escolha explícita (%s)',
  async (publicar) => {
    const s = servico(dados);
    render(
      <AgendaOperacao
        ler={vi.fn().mockResolvedValue([])}
        revalidacao={0}
        compromissos={s}
        usuarioId={eu}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Novo compromisso/ }));
    const familia = await screen.findByRole<HTMLInputElement>('checkbox', {
      name: /Mostrar à família/,
    });
    expect(familia.checked).toBe(false);
    if (publicar) fireEvent.click(familia);
    fireEvent.change(await screen.findByLabelText(/^Local/), {
      target: { value: 'Consultório fictício' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Criar compromisso' }));
    await waitFor(() => expect(s.criar).toHaveBeenCalledTimes(1));
    const entrada = s.criar.mock.calls[0]?.[0];
    expect(entrada).toMatchObject({
      paciente_id: caso,
      profissional_id: eu,
      audiencia: publicar ? 'equipe_e_familia' : 'equipe',
      local: 'Consultório fictício',
      tipo: 'sessao',
    });
    expect(Date.parse(entrada.fim) - Date.parse(entrada.inicio)).toBe(60 * 60 * 1000);
  },
);

const familiar: CompromissoFamilia = {
  id: '20000000-0000-4000-8000-000000000001',
  versao: 2,
  inicio: new Date(agora.getTime() + 48 * 3_600_000).toISOString(),
  fim: new Date(agora.getTime() + 49 * 3_600_000).toISOString(),
  tipo: 'sessao',
  modalidade: 'presencial',
  local: 'Consultório fictício',
  situacao: 'previsto',
  pode_pedir: true,
  pedido: null,
};

it('oferece pedir remarcação só quando o servidor permite e mostra a recusa com motivo', () => {
  const item = (c: CompromissoFamilia) => ({
    id: c.id,
    titulo: 'Sessão',
    inicio: c.inicio,
    fim: c.fim,
    profissional: null,
    caso: c,
  });
  render(
    <CompromissosFamilia
      aoPedir={vi.fn()}
      itens={[
        item(familiar),
        item({
          ...familiar,
          id: '20000000-0000-4000-8000-000000000009',
          pode_pedir: false,
          pedido: { estado: 'recusado', motivo_decisao: 'Agenda da equipe cheia.' },
        }),
      ]}
    />,
  );
  expect(screen.getAllByRole('button', { name: 'Pedir remarcação' })).toHaveLength(1);
  expect(screen.getByText(/Motivo: Agenda da equipe cheia\./)).toBeTruthy();
  expect(screen.getAllByText(/Presencial · Consultório fictício/)).toHaveLength(2);
});

it('envia o pedido com a versão vista e orienta o Diário quando o prazo já passou', async () => {
  const pedir = vi.fn().mockRejectedValue(new FalhaApi('conflito', 409));
  render(
    <SecaoAcompanhamentoFamilia
      tipo="agenda-familiar"
      pacienteId={caso}
      diarioLiberado
      aoPerderAcesso={vi.fn()}
      pedirRemarcacao={pedir}
      consultar={vi.fn().mockResolvedValue({
        paciente_id: caso,
        identidade: null,
        recados: [],
        retorno: null,
        compromissos: [
          {
            id: familiar.id,
            titulo: 'Sessão',
            inicio: familiar.inicio,
            fim: familiar.fim,
            profissional: null,
            caso: familiar,
          },
        ],
      })}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Pedir remarcação' }));
  fireEvent.change(await screen.findByLabelText('Por que precisa remarcar?'), {
    target: { value: 'Viagem da família.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido' }));
  expect(await screen.findByText(/fale com a equipe pelo Diário/)).toBeTruthy();
  expect(pedir).toHaveBeenCalledWith(
    familiar.id,
    expect.objectContaining({ versao: 2, motivo: 'Viagem da família.', sugestao_inicio: null }),
  );
});

// J14: destinos da busca global. O dia vem do fuso de São Paulo, não do UTC.
it('monta e lê o endereço de um compromisso na Agenda e na Agenda da família', () => {
  const id = '20000000-0000-4000-8000-000000000001';
  const hash = hashCompromissoAgenda(id, '2026-12-08T02:00:00Z');
  expect(hash).toBe(`#agenda/compromisso/${id}/2026-12-07`);
  expect(lerDestaqueAgenda(hash)).toEqual({ id, dia: '2026-12-07' });
  expect(lerRota(hash)).toEqual({ tipo: 'agenda' });
  expect(lerDestaqueAgenda('#agenda/compromisso/nao-uuid/2026-12-07')).toBeNull();
  expect(lerRota('#agenda/compromisso/nao-uuid/2026-12-07').tipo).toBe('carteira');

  expect(lerRotaFicha(hashCompromissoFamilia(caso, id))).toEqual({
    id: caso,
    secao: 'agenda-familiar',
    item: id,
  });
  expect(lerRotaFicha(`#paciente/${caso}/plano/${id}`)).toBeNull();
  expect(lerRotaFicha(`#paciente/${caso}/agenda-familiar/x`)).toBeNull();
});

it('abre a Agenda no dia do compromisso da busca, com o cartão em destaque e focado', async () => {
  const destino = dados.itens[0];
  window.location.hash = hashCompromissoAgenda(destino?.id ?? '', destino?.inicio ?? '');
  const s = servico(dados);
  render(
    <AgendaOperacao
      ler={vi.fn().mockResolvedValue([])}
      revalidacao={0}
      compromissos={s}
      usuarioId={eu}
    />,
  );
  await waitFor(() =>
    expect(document.activeElement?.getAttribute('data-compromisso-id')).toBe(destino?.id),
  );
  expect(document.activeElement?.getAttribute('data-destaque')).toBe('true');
  expect(screen.getByRole('button', { name: 'Dia' }).getAttribute('aria-pressed')).toBe('true');
  const pedido = s.ler.mock.calls[0]?.[0] as { inicio: string; fim: string };
  expect(Date.parse(pedido.fim) - Date.parse(pedido.inicio)).toBeLessThanOrEqual(25 * 3_600_000);
});

it('destaca na Agenda da família o compromisso vindo da busca', async () => {
  window.location.hash = hashCompromissoFamilia(caso, familiar.id);
  render(
    <SecaoAcompanhamentoFamilia
      tipo="agenda-familiar"
      pacienteId={caso}
      diarioLiberado
      aoPerderAcesso={vi.fn()}
      consultar={vi.fn().mockResolvedValue({
        paciente_id: caso,
        identidade: null,
        recados: [],
        retorno: null,
        compromissos: [
          {
            id: familiar.id,
            titulo: 'Sessão',
            inicio: familiar.inicio,
            fim: familiar.fim,
            profissional: null,
            caso: familiar,
          },
        ],
      })}
    />,
  );
  await waitFor(() => expect(document.activeElement?.getAttribute('data-destaque')).toBe('true'));
  expect(document.activeElement?.getAttribute('aria-current')).toBe('true');
});

// Decisão de 07/12/2026: o pedido que chega ao início do compromisso sem resposta expira.
it('mostra a quem gere o caso os pedidos que expiraram sem resposta, sem ação', async () => {
  const lerRemarcacoes = vi.fn().mockResolvedValue({
    itens: [],
    expirados: [
      {
        id: '30000000-0000-4000-8000-000000000001',
        compromisso_id: '20000000-0000-4000-8000-000000000001',
        paciente_id: caso,
        paciente_nome: 'Gabriel fictício',
        inicio,
        tipo: 'consulta',
        criado_em: '2026-12-01T12:00:00Z',
        expirado_em: inicio,
      },
    ],
  });
  render(
    <PedidosRemarcacao
      servico={servico(dados, { lerRemarcacoes })}
      revalidacao={0}
      aoDecidir={vi.fn()}
    />,
  );
  const lista = await screen.findByRole('list', {
    name: 'Expiraram sem resposta (últimos 7 dias)',
  });
  expect(within(lista).getByText(/Gabriel fictício/)).toBeTruthy();
  expect(screen.getByText('Nenhum pedido aguardando resposta.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Remarcar' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Recusar' })).toBeNull();
});

it('diz à família que o pedido expirou sem resposta', () => {
  render(
    <CompromissosFamilia
      aoPedir={vi.fn()}
      itens={[
        {
          id: familiar.id,
          titulo: 'Sessão',
          inicio: familiar.inicio,
          fim: familiar.fim,
          profissional: null,
          caso: {
            ...familiar,
            pode_pedir: false,
            pedido: { estado: 'sem_resposta', motivo_decisao: null },
          },
        },
      ]}
    />,
  );
  expect(screen.getByText('Seu pedido de remarcação expirou sem resposta da equipe.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Pedir remarcação' })).toBeNull();
});
