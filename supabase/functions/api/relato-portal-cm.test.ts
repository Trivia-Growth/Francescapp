import { describe, expect, it, vi } from 'vitest';
import * as autenticacao from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import * as cofreNativo from '../../../netlify/functions/_shared/cofre-nativo.ts';
import type { SecaoAnamnese } from '../../../packages/contracts/src/anamnese.ts';
import {
  caminhoIncorporacaoRelatoPortal,
  caminhoRelatosPortalCm,
  definicaoAtualRelatoPortal,
  type OriginalRelatoPortal,
  secaoRelatoPortal,
} from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import { type CodigoErro, mensagensErro } from '../../../packages/contracts/src/erros.ts';
import { criarCifraAutenticada } from '../_shared/cifra-autenticada.ts';
import * as dependenciasEdge from '../_shared/edge/dependencias-edge.ts';
import {
  criarRotaRelatoPortalCm,
  incorporarRelatoPortal,
  lerRelatoParaIncorporar,
  prepararIncorporacaoPortal,
} from './relato-portal-cm.ts';

const pacienteId = '31000000-0000-4000-8000-000000000001';
const relatoId = '31000000-0000-4000-8000-000000000002';
const autor = '31000000-0000-4000-8000-000000000003';
const vinculo = '31000000-0000-4000-8000-000000000004';
const sessao = '31000000-0000-4000-8000-000000000005';
const relato = (id = relatoId, recebido_em = '2026-12-14T13:32:00Z'): OriginalRelatoPortal => ({
  origem: 'portal',
  id,
  versao: 1,
  paciente_id: pacienteId,
  autor_id: autor,
  recebido_em,
  texto: '[TESTE] Relato fictício.\nCom duas linhas.',
});
const outraSecao: SecaoAnamnese = {
  id: 'Rotina e autonomia',
  camposEsperados: ['Como é um dia típico'],
  respostas: [{ campo: 'Como é um dia típico', estado: 'pendente' }],
};

describe('incorporação do relato à Anamnese (2B)', () => {
  it('cria a seção com uma entrada datada, íntegra e com a referência imutável', () => {
    const secoes = prepararIncorporacaoPortal({ secoes: [outraSecao] }, relato());
    expect(secoes).toEqual([
      outraSecao,
      {
        id: secaoRelatoPortal,
        camposEsperados: [],
        respostas: [
          {
            campo: 'Relato enviado em 14/12/2026 às 10:32',
            estado: 'informado',
            valor: '[TESTE] Relato fictício.\nCom duas linhas.',
            fonte: 'Portal da família',
            data: '2026-12-14',
            origem_portal: { relato_id: relatoId, versao: 1 },
          },
        ],
      },
    ]);
  });

  it('incorpora os rótulos históricos e a observação intacta em uma entrada com proveniência', () => {
    const original = {
      ...relato(),
      orientacao: {
        definicao: {
          ...definicaoAtualRelatoPortal,
          versao: 7,
          apoio: { pergunta: '[TESTE] Pergunta histórica', opcoes: ['[TESTE] Rótulo histórico'] },
        },
        escolhas: { apoio: 0, momentos: [0, 2] },
      },
    };
    expect(prepararIncorporacaoPortal({ secoes: [outraSecao] }, original)).toMatchObject([
      outraSecao,
      {
        id: secaoRelatoPortal,
        respostas: [
          {
            valor: [
              '[TESTE] Pergunta histórica\n[TESTE] Rótulo histórico',
              'Em que momentos a ajuda costuma ser útil?\nao organizar os passos\nem deslocamentos',
              `O que costuma ajudar?\n${original.texto}`,
            ].join('\n\n'),
            origem_portal: { relato_id: relatoId, versao: 1 },
          },
        ],
      },
    ]);
  });

  it('anexa sem sobrescrever, separa o mesmo minuto e usa a data local perto da meia-noite', () => {
    const primeiro = prepararIncorporacaoPortal(null, relato());
    const segundoId = '31000000-0000-4000-8000-0000000000aa';
    const segundo = prepararIncorporacaoPortal(
      { secoes: primeiro ?? [] },
      relato(segundoId, '2026-12-14T13:32:40Z'),
    );
    const terceiro = prepararIncorporacaoPortal(
      { secoes: segundo ?? [] },
      relato('31000000-0000-4000-8000-0000000000bb', '2026-12-15T02:30:00Z'),
    );
    const respostas = terceiro?.find((secao) => secao.id === secaoRelatoPortal)?.respostas ?? [];
    expect(respostas.map((r) => [r.campo, r.estado === 'informado' ? r.data : ''])).toEqual([
      ['Relato enviado em 14/12/2026 às 10:32', '2026-12-14'],
      ['Relato enviado em 14/12/2026 às 10:32 · 2', '2026-12-14'],
      ['Relato enviado em 14/12/2026 às 23:30', '2026-12-14'],
    ]);
  });

  it('não incorpora de novo um relato que já está na Anamnese', () => {
    const uma = prepararIncorporacaoPortal(null, relato());
    expect(prepararIncorporacaoPortal({ secoes: uma ?? [] }, relato())).toBeNull();
  });

  it('decifra o original só no domínio da 2A e recusa resposta de outro caso', async () => {
    const cifra = criarCifraAutenticada({
      keyIdAtiva: 'teste-efemera',
      chavesDeCifra: { 'teste-efemera': crypto.getRandomValues(new Uint8Array(32)) },
      chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
    });
    const aad = {
      tabela: 'cadastro.cadastro_relato_portal_original',
      paciente_id: pacienteId,
      autor_id: autor,
      registro_id: relatoId,
      vinculo_id: vinculo,
      versao: 1,
      rascunho_versao: 3,
      campo: 'conteudo',
      formato: 1,
    } as const;
    const conteudo = await cifra.cifrar(JSON.stringify(relato().texto), aad);
    const linha = {
      id: relatoId,
      paciente_id: pacienteId,
      autor_id: autor,
      vinculo_id: vinculo,
      rascunho_versao: 3,
      recebido_em: '2026-12-14T13:32:00Z',
      origem: 'portal',
      versao: 1,
      conteudo,
      incorporacao: null,
    };
    const decifrar = (envelope: typeof conteudo, alvo: typeof aad) =>
      cifra.decifrar(envelope, alvo);
    await expect(
      lerRelatoParaIncorporar(relatoId, pacienteId, decifrar, async () => linha),
    ).resolves.toEqual({ relato: relato(), incorporacao: null });
    // O mesmo envelope com outra revisão do rascunho no AAD não abre.
    await expect(
      lerRelatoParaIncorporar(relatoId, pacienteId, decifrar, async () => ({
        ...linha,
        rascunho_versao: 2,
      })),
    ).rejects.toThrow();
    await expect(
      lerRelatoParaIncorporar(relatoId, pacienteId, decifrar, async () => ({
        ...linha,
        paciente_id: autor,
      })),
    ).rejects.toMatchObject({ codigo: 'servico_indisponivel' });
    await expect(
      lerRelatoParaIncorporar(relatoId, pacienteId, decifrar, async () => ({
        erro: { codigo: 'sem_permissao' },
      })),
    ).rejects.toMatchObject({ codigo: 'sem_permissao' });
  });
});

describe('guardas HTTP do painel do CM (2B)', () => {
  const origem = 'https://example.test';
  const lista = caminhoRelatosPortalCm.replace(':paciente_id', pacienteId);
  const incorporacao = caminhoIncorporacaoRelatoPortal
    .replace(':paciente_id', pacienteId)
    .replace(':relato_id', relatoId);
  const fonte = {
    FFCM_APP_ORIGIN: origem,
    FFCM_SUPABASE_URL: 'https://supabase.example.test',
    FFCM_SUPABASE_ANON_KEY: 'chave-ficticia',
  };
  const cabecalhos = { 'X-Sessao': sessao, Origin: origem, 'Content-Type': 'application/json' };

  async function provarRecusa({
    caminho = incorporacao,
    metodo = 'POST',
    headers = cabecalhos,
    body = '{}',
    status,
    codigo,
    ligada = true,
  }: {
    caminho?: string;
    metodo?: string;
    headers?: HeadersInit;
    body?: string;
    status: number;
    codigo: CodigoErro;
    ligada?: boolean;
  }) {
    const verificar = vi
      .spyOn(autenticacao, 'verificarTokenAcesso')
      .mockResolvedValue({ estado: 'nao_autenticado' });
    const dependencias = vi
      .spyOn(dependenciasEdge, 'configurarDependenciasEdge')
      .mockImplementation(() => {
        throw new Error('[TESTE] Banco não deveria ser alcançado.');
      });
    const abrirCofre = vi
      .spyOn(cofreNativo, 'carregarCofreNativo')
      .mockRejectedValue(new Error('[TESTE] Cofre não deveria ser alcançado.'));
    const fetch = vi.fn().mockRejectedValue(new Error('[TESTE] I/O inesperado.'));
    vi.stubGlobal('fetch', fetch);
    try {
      const rota = criarRotaRelatoPortalCm(
        ligada ? { ...fonte, FFCM_CADASTRO_RELATO_PORTAL_ATIVADO: 'true' } : fonte,
      );
      const resposta = await rota(
        new Request(`${origem}${caminho}`, {
          method: metodo,
          headers,
          body: metodo === 'GET' ? null : body,
        }),
      );
      expect(resposta.status).toBe(status);
      expect(resposta.headers.get('cache-control')).toBe('private, no-store');
      expect(await resposta.json()).toEqual({
        erro: { codigo, mensagem: mensagensErro[codigo] },
        request_id: expect.any(String),
      });
      expect(verificar).not.toHaveBeenCalled();
      expect(dependencias).not.toHaveBeenCalled();
      expect(abrirCofre).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  }

  it.each([lista, incorporacao])('desligada responde 404 antes de autenticar (%s)', (caminho) =>
    provarRecusa({ caminho, metodo: 'GET', ligada: false, status: 404, codigo: 'nao_encontrado' }),
  );
  it('não incorpora pela lista nem aceita outros métodos', async () => {
    await provarRecusa({ caminho: lista, status: 404, codigo: 'nao_encontrado' });
    await provarRecusa({ metodo: 'DELETE', status: 404, codigo: 'nao_encontrado' });
  });
  it('recusa query, sessão ausente e origem diferente', async () => {
    await provarRecusa({
      caminho: `${lista}?todos=1`,
      metodo: 'GET',
      status: 422,
      codigo: 'entrada_invalida',
    });
    await provarRecusa({
      headers: { Origin: origem, 'Content-Type': 'application/json' },
      status: 401,
      codigo: 'nao_autenticado',
    });
    await provarRecusa({
      headers: { ...cabecalhos, Origin: 'https://outra.example.test' },
      status: 403,
      codigo: 'sem_permissao',
    });
  });
  it('recusa corpo com texto, versão ou autoria vindos do navegador', async () => {
    for (const corpo of [
      { texto: '[TESTE] outro texto' },
      { versao_esperada: 3 },
      { autor_id: autor },
    ])
      await provarRecusa({ body: JSON.stringify(corpo), status: 422, codigo: 'entrada_invalida' });
  });
});

describe('fluxo da incorporação na Edge (revisão do #370)', () => {
  const lido = { relato: relato(), incorporacao: null };
  const portas = (parcial: Partial<Parameters<typeof incorporarRelatoPortal>[1]> = {}) => ({
    reler: vi.fn(async () => lido),
    lerAnamnese: vi.fn(async () => ({
      ok: true as const,
      dados: { versao: 4, secoes: [outraSecao] },
    })),
    gravarAnamnese: vi.fn(
      async (
        _versao: number,
        _secoes: SecaoAnamnese[],
        incorporarNoBanco: (anamnese: Record<string, unknown>) => Promise<unknown>,
      ) => {
        await incorporarNoBanco({ transporte: '[TESTE]' });
        return { ok: true as const, dados: { versao: 5, secoes: [] } };
      },
    ),
    incorporarNoBanco: vi.fn(async () => ({ ok: true })),
    ...parcial,
  });

  it('incorpora sobre a versão lida e devolve o recibo novo', async () => {
    const p = portas();
    await expect(incorporarRelatoPortal(lido, p)).resolves.toEqual({
      incorporado: true,
      repeticao: false,
      anamnese_versao: 5,
    });
    expect(p.gravarAnamnese.mock.calls[0]?.[0]).toBe(4);
    expect(p.incorporarNoBanco).toHaveBeenCalledTimes(1);
  });

  it('já incorporado devolve o recibo sem ler nem gravar a Anamnese', async () => {
    const p = portas();
    await expect(
      incorporarRelatoPortal(
        { ...lido, incorporacao: { anamnese_versao: 3, incorporado_em: '2026-12-14T13:40:00Z' } },
        p,
      ),
    ).resolves.toEqual({ incorporado: true, repeticao: true, anamnese_versao: 3 });
    expect(p.lerAnamnese).not.toHaveBeenCalled();
    expect(p.gravarAnamnese).not.toHaveBeenCalled();
  });

  it('Anamnese cheia: código próprio e nada vai ao banco', async () => {
    const cheia: SecaoAnamnese = {
      id: 'Rotina e autonomia',
      camposEsperados: [],
      respostas: [
        {
          campo: 'Como é um dia típico',
          estado: 'informado',
          valor: 'x'.repeat(23_900),
          fonte: '[TESTE]',
          data: '2026-12-01',
        },
      ],
    };
    const p = portas({
      lerAnamnese: vi.fn(async () => ({
        ok: true as const,
        dados: { versao: 4, secoes: [cheia] },
      })),
    });
    await expect(incorporarRelatoPortal(lido, p)).resolves.toEqual({ erro: 'anamnese_cheia' });
    expect(p.gravarAnamnese).not.toHaveBeenCalled();
    expect(p.incorporarNoBanco).not.toHaveBeenCalled();
  });

  it('conflito de versão: devolve o recibo se outra pessoa incorporou, senão o conflito', async () => {
    const recusado = vi.fn(
      async (
        _versao: number,
        _secoes: SecaoAnamnese[],
        incorporarNoBanco: (anamnese: Record<string, unknown>) => Promise<unknown>,
      ) => {
        await incorporarNoBanco({});
        return { ok: false as const, erro: { codigo: 'servico_indisponivel' as const } };
      },
    );
    const outraPessoa = portas({
      gravarAnamnese: recusado,
      incorporarNoBanco: vi.fn(async () => ({ erro: { codigo: 'conflito_versao' } })),
      reler: vi.fn(async () => ({
        ...lido,
        incorporacao: { anamnese_versao: 6, incorporado_em: '2026-12-14T13:40:00Z' },
      })),
    });
    await expect(incorporarRelatoPortal(lido, outraPessoa)).resolves.toEqual({
      incorporado: true,
      repeticao: true,
      anamnese_versao: 6,
    });
    const mudouAnamnese = portas({
      gravarAnamnese: recusado,
      incorporarNoBanco: vi.fn(async () => ({ erro: { codigo: 'conflito_versao' } })),
    });
    await expect(incorporarRelatoPortal(lido, mudouAnamnese)).resolves.toEqual({
      erro: 'conflito_versao',
    });
    // Recusa definitiva não vira convite para tentar de novo.
    const definitiva = portas({
      gravarAnamnese: recusado,
      incorporarNoBanco: vi.fn(async () => ({ erro: { codigo: 'entrada_invalida' } })),
    });
    await expect(incorporarRelatoPortal(lido, definitiva)).resolves.toEqual({
      erro: 'entrada_invalida',
    });
    expect(definitiva.reler).not.toHaveBeenCalled();
  });
});
