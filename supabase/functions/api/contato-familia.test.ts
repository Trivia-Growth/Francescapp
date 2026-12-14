import { describe, expect, it, vi } from 'vitest';
import * as autenticacao from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import * as cofreNativo from '../../../netlify/functions/_shared/cofre-nativo.ts';
import {
  caminhoAlteracoesContatosFamilia,
  caminhoContatosFamilia,
} from '../../../packages/contracts/src/contato-familia.ts';
import { type CodigoErro, mensagensErro } from '../../../packages/contracts/src/erros.ts';
import { criarCifraAutenticada } from '../_shared/cifra-autenticada.ts';
import * as dependenciasEdge from '../_shared/edge/dependencias-edge.ts';
import {
  criarRotaContatoFamilia,
  type EntradaBancoContatoFamilia,
  executarContatoFamilia,
} from './contato-familia.ts';

const pacienteId = '51000000-0000-4000-8000-000000000001';
const sessao = '51000000-0000-4000-8000-000000000002';
const comandoId = '51000000-0000-4000-8000-000000000003';
const contatoId = '51000000-0000-4000-8000-000000000004';
const instante = '2026-12-14T15:00:00Z';
const cofre = () =>
  criarCifraAutenticada({
    keyIdAtiva: 'teste-efemera',
    chavesDeCifra: { 'teste-efemera': crypto.getRandomValues(new Uint8Array(32)) },
    chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
  });
const aadContato = (id: string) =>
  ({ tabela: 'cadastro.contato_paciente', registro_id: id, campo: 'valor', formato: 1 }) as const;
const aadHistorico = (id: string, campo: 'valor_anterior' | 'valor_novo') =>
  ({
    tabela: 'cadastro.alteracao_contato_familia',
    paciente_id: pacienteId,
    registro_id: id,
    campo,
    formato: 1,
  }) as const;
type Banco = (entrada: EntradaBancoContatoFamilia) => Promise<unknown>;

describe('a família mantém os próprios contatos (2C-2)', () => {
  it('inclui com o AAD do contato (a equipe lê como hoje) e o histórico em domínio próprio', async () => {
    const cifra = criarCifraAutenticada({
      keyIdAtiva: 'k',
      chavesDeCifra: { k: crypto.getRandomValues(new Uint8Array(32)) },
      chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
    });
    const banco = vi.fn<Banco>(async (cmd) => {
      if (cmd.acao !== 'incluir') throw new Error('[TESTE] Esperava incluir.');
      return {
        paciente_id: pacienteId,
        contatos: [
          {
            id: cmd.contato_id,
            tipo: cmd.contato_tipo,
            valor: cmd.valor,
            versao: 1,
            ultima_alteracao: { tipo: 'inclusao', em: instante },
          },
        ],
        alteracao: {
          id: cmd.id,
          contato_id: cmd.contato_id,
          valor_novo: cmd.valor_novo,
          repeticao: false,
        },
      };
    });
    const estado = await executarContatoFamilia(
      {
        acao: 'incluir',
        contato: { tipo: 'telefone', valor: '(11) 91234-5678' },
        comando_id: comandoId,
      },
      pacienteId,
      cifra,
      banco,
    );
    expect(estado.contatos[0]).toMatchObject({
      tipo: 'telefone',
      valor: '(11) 91234-5678',
      versao: 1,
    });
    const cmd = banco.mock.calls[0]?.[0];
    if (cmd?.acao !== 'incluir') throw new Error('[TESTE] Inclusão ausente.');
    await expect(cifra.decifrar(cmd.valor, aadContato(cmd.contato_id))).resolves.toBe(
      '(11) 91234-5678',
    );
    await expect(cifra.decifrar(cmd.valor, aadHistorico(cmd.id, 'valor_novo'))).rejects.toThrow();
    // O histórico dos contatos não abre no domínio do histórico do nome de preferência (2C-1).
    await expect(
      cifra.decifrar(cmd.valor_novo, {
        ...aadHistorico(cmd.id, 'valor_novo'),
        tabela: 'cadastro.alteracao_cadastro_familia',
      }),
    ).rejects.toThrow();
  });

  it('corrige só o próprio contato, guardando o anterior, e recusa replay com outro texto', async () => {
    const cifra = cofre();
    const atual = await cifra.cifrar('[TESTE] antigo@exemplo.com', aadContato(contatoId));
    const estado = {
      paciente_id: pacienteId,
      contatos: [{ id: contatoId, tipo: 'email', valor: atual, versao: 2, ultima_alteracao: null }],
    };
    const outroId = '51000000-0000-4000-8000-0000000000aa';
    const banco = vi
      .fn<Banco>()
      .mockResolvedValueOnce(estado)
      .mockResolvedValueOnce({
        ...estado,
        alteracao: {
          id: outroId,
          contato_id: contatoId,
          valor_novo: await cifra.cifrar(
            '[TESTE] outro@exemplo.com',
            aadHistorico(outroId, 'valor_novo'),
          ),
          repeticao: true,
        },
      });
    await expect(
      executarContatoFamilia(
        {
          acao: 'corrigir',
          contato_id: contatoId,
          contato: { tipo: 'email', valor: 'novo@exemplo.com' },
          versao_esperada: 2,
          comando_id: comandoId,
        },
        pacienteId,
        cifra,
        banco,
      ),
    ).rejects.toMatchObject({ codigo: 'conflito_idempotencia' });
    const cmd = banco.mock.calls[1]?.[0];
    if (cmd?.acao !== 'corrigir') throw new Error('[TESTE] Correção ausente.');
    await expect(
      cifra.decifrar(cmd.valor_anterior, aadHistorico(cmd.id, 'valor_anterior')),
    ).resolves.toBe('[TESTE] antigo@exemplo.com');
  });

  it('não corrige contato que não é da conta nem troca o tipo', async () => {
    const cifra = cofre();
    const banco = vi.fn<Banco>().mockResolvedValue({ paciente_id: pacienteId, contatos: [] });
    await expect(
      executarContatoFamilia(
        {
          acao: 'corrigir',
          contato_id: contatoId,
          contato: { tipo: 'email', valor: 'x@exemplo.com' },
          versao_esperada: 1,
          comando_id: comandoId,
        },
        pacienteId,
        cifra,
        banco,
      ),
    ).rejects.toMatchObject({ codigo: 'nao_encontrado' });
    expect(banco).toHaveBeenCalledTimes(1);
  });

  it('desfazer uma inclusão retira o contato; desfazer uma correção devolve o anterior', async () => {
    const cifra = cofre();
    const incl = '51000000-0000-4000-8000-0000000000bb';
    const corr = '51000000-0000-4000-8000-0000000000cc';
    const item = async (
      id: string,
      tipo: 'inclusao' | 'correcao',
      anterior: string | null,
      novo: string,
    ) => ({
      id,
      contato_id: contatoId,
      contato_tipo: 'telefone',
      tipo,
      criado_em: instante,
      valor_anterior:
        anterior === null ? null : await cifra.cifrar(anterior, aadHistorico(id, 'valor_anterior')),
      valor_novo: await cifra.cifrar(novo, aadHistorico(id, 'valor_novo')),
      desfeita: false,
      pode_desfazer: true,
    });
    const itens = [
      await item(corr, 'correcao', '11 1111-1111', '11 2222-2222'),
      await item(incl, 'inclusao', null, '11 1111-1111'),
    ];
    const banco = vi.fn<Banco>().mockResolvedValue({ itens });
    await executarContatoFamilia(
      { acao: 'desfazer', alteracao_id: corr, comando_id: comandoId },
      pacienteId,
      cifra,
      banco,
    );
    // A busca vai pelo ID da alteração (não depende da página de 20).
    expect(banco.mock.calls[0]?.[0]).toEqual({ acao: 'historico', alteracao_id: corr });
    const correcao = banco.mock.calls[1]?.[0];
    if (correcao?.acao !== 'desfazer' || !correcao.valor_novo)
      throw new Error('[TESTE] Reversão ausente.');
    // O contato não é recifrado pela Edge: o banco restaura o envelope anterior que guardou.
    expect(correcao).not.toHaveProperty('valor');
    await expect(
      cifra.decifrar(correcao.valor_novo, aadHistorico(correcao.id, 'valor_novo')),
    ).resolves.toBe('11 1111-1111');
    await executarContatoFamilia(
      { acao: 'desfazer', alteracao_id: incl, comando_id: comandoId },
      pacienteId,
      cifra,
      banco,
    );
    const inclusao = banco.mock.calls[3]?.[0];
    if (inclusao?.acao !== 'desfazer') throw new Error('[TESTE] Reversão ausente.');
    expect(inclusao).not.toHaveProperty('valor');
    expect(inclusao.valor_novo).toBeNull();
    await expect(
      cifra.decifrar(inclusao.valor_anterior, aadHistorico(inclusao.id, 'valor_anterior')),
    ).resolves.toBe('11 1111-1111');
  });
});

describe('guardas HTTP dos contatos da família', () => {
  const origem = 'https://example.test';
  const familiar = caminhoContatosFamilia.replace(':paciente_id', pacienteId);
  const equipe = caminhoAlteracoesContatosFamilia.replace(':paciente_id', pacienteId);
  const fonte = {
    FFCM_APP_ORIGIN: origem,
    FFCM_SUPABASE_URL: 'https://supabase.example.test',
    FFCM_SUPABASE_ANON_KEY: 'chave-ficticia',
  };
  const corpo = JSON.stringify({
    acao: 'incluir',
    contato: { tipo: 'email', valor: 'a@exemplo.com' },
    comando_id: comandoId,
  });
  const cabecalhos = { 'X-Sessao': sessao, Origin: origem, 'Content-Type': 'application/json' };

  async function provarRecusa({
    caminho = familiar,
    metodo = 'POST',
    headers = cabecalhos,
    body = corpo,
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
      const rota = criarRotaContatoFamilia(
        ligada ? { ...fonte, FFCM_CONTATOS_FAMILIA_ATIVADO: 'true' } : fonte,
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

  it.each([familiar, equipe])('desligada responde 404 antes de autenticar (%s)', (caminho) =>
    provarRecusa({ caminho, metodo: 'GET', ligada: false, status: 404, codigo: 'nao_encontrado' }),
  );
  it('recusa query, sessão ausente e origem diferente', async () => {
    await provarRecusa({ caminho: `${familiar}?x=1`, status: 422, codigo: 'entrada_invalida' });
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
  it.each([
    [
      'tipo fora da regra',
      { acao: 'incluir', contato: { tipo: 'endereco', valor: 'Rua X' }, comando_id: comandoId },
    ],
    [
      'e-mail inválido',
      { acao: 'incluir', contato: { tipo: 'email', valor: 'não é e-mail' }, comando_id: comandoId },
    ],
    [
      'telefone com letras',
      {
        acao: 'incluir',
        contato: { tipo: 'telefone', valor: '11 9abc-1234' },
        comando_id: comandoId,
      },
    ],
    [
      'dono vindo do navegador',
      {
        acao: 'incluir',
        contato: { tipo: 'email', valor: 'a@exemplo.com' },
        comando_id: comandoId,
        familia_usuario_id: sessao,
      },
    ],
    ['sem comando', { acao: 'incluir', contato: { tipo: 'email', valor: 'a@exemplo.com' } }],
  ])('recusa corpo com %s antes de autenticar', (_nome, entrada) =>
    provarRecusa({ body: JSON.stringify(entrada), status: 422, codigo: 'entrada_invalida' }),
  );
  it('recusa desfazer com campo a mais', () =>
    provarRecusa({
      caminho: equipe,
      body: JSON.stringify({ alteracao_id: comandoId, comando_id: comandoId, valor: 'x' }),
      status: 422,
      codigo: 'entrada_invalida',
    }));
});
