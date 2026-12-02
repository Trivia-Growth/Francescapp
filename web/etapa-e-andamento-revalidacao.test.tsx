// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { FalhaApi } from './api.js';
import { EtapaEAndamento, type FontesEtapaEAndamento } from './etapa-e-andamento.js';

type EtapaAtual = Awaited<ReturnType<FontesEtapaEAndamento['etapa']['ler']>>;
type Historico = Awaited<ReturnType<FontesEtapaEAndamento['historico']>>;
type Revalidar = (sinal: AbortSignal) => Promise<void>;

const atual: EtapaAtual = {
  etapa: 'diagnostico',
  versao: 4,
  pode_alterar: true,
  motivos_atencao: [],
};
const motivo = 'Motivo fictício da edição.';
const motivoHistorico = 'Registro fictício da segunda página.';

function adiar<T>() {
  let resolver!: (valor: T) => void;
  let rejeitar!: (erro: unknown) => void;
  const promessa = new Promise<T>((resolve, reject) => {
    resolver = resolve;
    rejeitar = reject;
  });
  return { promessa, resolver, rejeitar };
}

function montar() {
  let callback: Revalidar | undefined;
  const primeiroEnvio = adiar<void>();
  const lerEtapa = vi.fn<FontesEtapaEAndamento['etapa']['ler']>().mockResolvedValue(atual);
  const registrar = vi
    .fn<FontesEtapaEAndamento['registrar']>()
    .mockImplementationOnce(() => primeiroEnvio.promessa)
    .mockResolvedValue(undefined);
  const historico = vi
    .fn<FontesEtapaEAndamento['historico']>()
    .mockResolvedValue({ itens: [], proxima_versao: 3 });
  const fontes: FontesEtapaEAndamento = {
    etapa: { ler: lerEtapa },
    andamento: { ler: async () => ({ andamento: null }) },
    historico,
    registrar,
    invalidarEtapa: vi.fn(),
    confirmarVinculo: async () => ({}),
  };
  const acessoPerdido = vi.fn(() => true);
  const alteracaoPendente = vi.fn();
  const registrarRevalidacao = (revalidar: Revalidar) => {
    callback = revalidar;
    return () => {
      if (callback === revalidar) callback = undefined;
    };
  };
  const tela = (oculta = false, escopo = 'conta-e-caso-originais') => (
    <>
      <button type="button">Outro controle</button>
      <main hidden={oculta}>
        <EtapaEAndamento
          key={escopo}
          fontes={fontes}
          acessoPerdido={acessoPerdido}
          alteracaoPendente={alteracaoPendente}
          registrarRevalidacao={registrarRevalidacao}
        />
      </main>
    </>
  );
  const { rerender, unmount } = render(tela());
  const revalidar = (sinal = new AbortController().signal) => {
    if (!callback) throw new Error('A Etapa não registrou sua reconfirmação com a Ficha.');
    return callback(sinal);
  };
  return {
    alterarHospedeiro: (oculta: boolean, escopo?: string) => rerender(tela(oculta, escopo)),
    possuiRegistro: () => callback !== undefined,
    revalidar,
    unmount,
    lerEtapa,
    registrar,
    historico,
    primeiroEnvio,
    alteracaoPendente,
  };
}

async function editar() {
  const usuario = userEvent.setup();
  await usuario.click(await screen.findByRole('button', { name: 'Alterar etapa' }));
  await usuario.selectOptions(screen.getByRole('combobox', { name: 'Nova etapa' }), 'planejamento');
  await usuario.type(screen.getByRole('textbox', { name: 'Motivo (opcional)' }), motivo);
  return usuario;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('reexibe a edição após o acesso e só repete a intenção incerta por ação explícita', async () => {
  const gravarNoAparelho = vi.spyOn(Storage.prototype, 'setItem');
  const componente = montar();
  const usuario = await editar();
  await usuario.click(screen.getByRole('button', { name: 'Salvar etapa' }));
  const [comando, chave, sinal] = componente.registrar.mock.calls[0] ?? [];
  expect(comando).toEqual({ etapa: 'planejamento', versao_esperada: 4, motivo });
  expect(chave).toEqual(expect.any(String));

  componente.alterarHospedeiro(true);
  await act(() => componente.primeiroEnvio.rejeitar(new FalhaApi('servico_indisponivel', 503)));
  expect(sinal?.aborted).toBe(false);
  expect(screen.queryByRole('textbox', { name: 'Motivo (opcional)' })).toBeNull();

  const confirmando = adiar<EtapaAtual>();
  componente.lerEtapa.mockReturnValueOnce(confirmando.promessa);
  let acesso!: Promise<void>;
  act(() => {
    acesso = componente.revalidar();
  });
  expect(screen.queryByRole('button', { name: 'Conferir a mesma solicitação' })).toBeNull();
  expect(componente.registrar).toHaveBeenCalledTimes(1);
  await act(async () => {
    confirmando.resolver({ ...atual, etapa: 'planejamento', versao: 5 });
    await acesso;
    componente.alterarHospedeiro(false);
  });

  const campo = screen.getByRole('textbox', { name: 'Motivo (opcional)' }) as HTMLTextAreaElement;
  expect(campo.value).toBe(motivo);
  expect((screen.getByRole('combobox', { name: 'Nova etapa' }) as HTMLSelectElement).value).toBe(
    'planejamento',
  );
  expect(componente.registrar).toHaveBeenCalledTimes(1);
  await usuario.click(screen.getByRole('button', { name: 'Conferir a mesma solicitação' }));
  expect(componente.registrar).toHaveBeenCalledTimes(2);
  expect(componente.registrar.mock.calls[1]?.slice(0, 2)).toEqual([comando, chave]);
  expect(await screen.findByText('Etapa registrada.')).toBeDefined();
  expect(gravarNoAparelho).not.toHaveBeenCalled();
});

it.each([403, 404, 'sem alçada'] as const)(
  'descarta o editor e a intenção quando a reconfirmação da Etapa retorna %s',
  async (estado) => {
    const componente = montar();
    const usuario = await editar();
    await usuario.click(screen.getByRole('button', { name: 'Salvar etapa' }));
    const sinal = componente.registrar.mock.calls[0]?.[2];
    componente.alterarHospedeiro(true);
    if (estado === 'sem alçada')
      componente.lerEtapa.mockResolvedValueOnce({ ...atual, pode_alterar: false });
    else
      componente.lerEtapa.mockRejectedValueOnce(
        new FalhaApi(estado === 403 ? 'sem_permissao' : 'nao_encontrado', estado),
      );
    await act(async () => {
      await componente.revalidar();
      componente.alterarHospedeiro(false);
    });

    expect(sinal?.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: 'Conferir a mesma solicitação' })).toBeNull();
    expect(screen.queryByText(motivo)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Alterar etapa' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Andamento do plano' })).toBeDefined();
    expect(componente.alteracaoPendente).toHaveBeenLastCalledWith(false);
    await act(() => componente.primeiroEnvio.resolver());
    expect(screen.queryByText('Etapa registrada.')).toBeNull();
  },
);

it('propaga falha transitória e 401 ao hospedeiro, que mantém neutro ou desmonta a Ficha', async () => {
  const componente = montar();
  const usuario = await editar();
  await usuario.click(screen.getByRole('button', { name: 'Salvar etapa' }));
  const sinal = componente.registrar.mock.calls[0]?.[2];
  componente.alterarHospedeiro(true);
  const transitoria = new FalhaApi('servico_indisponivel', 503);
  const sessaoPerdida = new FalhaApi('nao_autenticado', 401);
  componente.lerEtapa.mockRejectedValueOnce(transitoria).mockRejectedValueOnce(sessaoPerdida);
  await expect(componente.revalidar()).rejects.toBe(transitoria);
  expect(sinal?.aborted).toBe(false);
  expect(screen.queryByRole('textbox', { name: 'Motivo (opcional)' })).toBeNull();
  await expect(componente.revalidar()).rejects.toBe(sessaoPerdida);
  componente.unmount();
  expect(sinal?.aborted).toBe(true);
  expect(componente.possuiRegistro()).toBe(false);
  expect(componente.registrar).toHaveBeenCalledTimes(1);
});

it.each(['outro caso', 'outra conta', 'vínculo revogado'])(
  'descarta o editor por desmontagem do escopo de %s',
  async (escopo) => {
    const componente = montar();
    const usuario = await editar();
    await usuario.click(screen.getByRole('button', { name: 'Salvar etapa' }));
    const sinal = componente.registrar.mock.calls[0]?.[2];
    if (escopo === 'vínculo revogado') {
      componente.unmount();
      expect(componente.possuiRegistro()).toBe(false);
    } else {
      componente.alterarHospedeiro(false, escopo);
      await screen.findByRole('button', { name: 'Alterar etapa' });
    }
    expect(sinal?.aborted).toBe(true);
    await act(() => componente.primeiroEnvio.resolver());
    expect(screen.queryByRole('textbox', { name: 'Motivo (opcional)' })).toBeNull();
    expect(screen.queryByText('Etapa registrada.')).toBeNull();
    expect(componente.registrar).toHaveBeenCalledTimes(1);
  },
);

function paginaAnterior(): Historico {
  return {
    itens: [
      {
        id: '10000000-0000-4000-8000-000000000001',
        ator_usuario_id: '20000000-0000-4000-8000-000000000001',
        versao: 2,
        etapa: 'coordenacao',
        etapa_anterior: null,
        criada_em: '2026-12-01T18:00:00Z',
        motivo: motivoHistorico,
      },
    ],
    proxima_versao: null,
  };
}

it.each(['sucesso', 'erro recuperável', '404', 'foco externo'])(
  'mantém foco previsível ao paginar Histórico em %s',
  async (cenario) => {
    const componente = montar();
    const pagina = adiar<Historico>();
    componente.historico.mockResolvedValueOnce({ itens: [], proxima_versao: 3 });
    componente.historico.mockReturnValueOnce(pagina.promessa);
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole('button', { name: 'Ver histórico de etapas' }));
    const regiao = within(screen.getByRole('region', { name: 'Histórico de etapas' }));
    await usuario.click(await regiao.findByRole('button', { name: 'Mudanças anteriores' }));
    expect(document.activeElement).toBe(regiao.getByRole('heading'));
    expect(regiao.queryByText('Nenhuma mudança de etapa registrada.')).toBeNull();
    expect(componente.historico.mock.calls[1]?.[1]).toBe(3);

    const outro = screen.getByRole('button', { name: 'Outro controle' });
    if (cenario === 'foco externo') outro.focus();
    await act(() => {
      if (cenario === 'erro recuperável') {
        pagina.rejeitar(new FalhaApi('servico_indisponivel', 503));
      } else if (cenario === '404') {
        pagina.rejeitar(new FalhaApi('nao_encontrado', 404));
      } else pagina.resolver(paginaAnterior());
    });
    expect(document.activeElement).toBe(
      cenario === 'foco externo' ? outro : regiao.getByRole('heading'),
    );
    if (cenario === 'erro recuperável') {
      expect(regiao.getByRole('alert')).toBeDefined();
      componente.historico.mockResolvedValueOnce(paginaAnterior());
      await usuario.click(regiao.getByRole('button', { name: 'Tentar novamente' }));
      expect(componente.historico.mock.calls[2]?.[1]).toBe(3);
      expect(await regiao.findByText(motivoHistorico)).toBeDefined();
      expect(document.activeElement).toBe(regiao.getByRole('heading'));
    } else if (cenario === '404') {
      expect(regiao.getByText('Esta área está indisponível.')).toBeDefined();
    } else expect(regiao.getByText(motivoHistorico)).toBeDefined();
  },
);

it('ignora a página que chega após fechar o Histórico', async () => {
  const componente = montar();
  const pagina = adiar<Historico>();
  componente.historico.mockResolvedValueOnce({ itens: [], proxima_versao: 3 });
  componente.historico.mockReturnValueOnce(pagina.promessa);
  const usuario = userEvent.setup();
  await usuario.click(await screen.findByRole('button', { name: 'Ver histórico de etapas' }));
  await usuario.click(await screen.findByRole('button', { name: 'Mudanças anteriores' }));
  const sinal = componente.historico.mock.calls[1]?.[0];
  await usuario.click(screen.getByRole('button', { name: 'Fechar histórico' }));
  expect(sinal?.aborted).toBe(true);
  await act(() => pagina.resolver(paginaAnterior()));
  expect(screen.queryByText(motivoHistorico)).toBeNull();
  expect(document.activeElement).toBe(
    screen.getByRole('button', { name: 'Ver histórico de etapas' }),
  );
});
