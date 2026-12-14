import { describe, expect, it, vi } from 'vitest';
import * as autenticacao from '../../../netlify/functions/_shared/auth-nativo/autenticacao-pedido.ts';
import * as cofreNativo from '../../../netlify/functions/_shared/cofre-nativo.ts';
import {
  type AadCadastroRelatoPortal,
  aadCadastroRelatoPortalSchema,
  caminhoCadastroRelatoPortal,
  caminhoDisponibilidadeRelatoPortal,
  caminhoOriginalRelatoPortal,
  comandoCadastroRelatoPortalHttpSchema,
} from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import { type CodigoErro, mensagensErro } from '../../../packages/contracts/src/erros.ts';
import { criarCifraAutenticada } from '../_shared/cifra-autenticada.ts';
import * as dependenciasEdge from '../_shared/edge/dependencias-edge.ts';
import {
  criarRotaCadastroRelatoPortal,
  executarCadastroRelatoPortal,
} from './cadastro-relato-portal.ts';

const pacienteId = '11000000-0000-4000-8000-000000000001';
const ator = '11000000-0000-4000-8000-000000000002';
const registro = '11000000-0000-4000-8000-000000000003';
const comandoId = '11000000-0000-4000-8000-000000000004';
const vinculo = '11000000-0000-4000-8000-000000000005';
const escopo = { pacienteId, ator };
const revisao = { id: registro, versao: 1 };
const texto = '[TESTE] Texto fictício.\n   Espaços preservados. ';
const envelope = { formato: 1, key_id: 'teste', nonce: 'AA', ciphertext: 'AA', tag: 'AA' } as const;
const cifrado = {
  estado: 'rascunho',
  paciente_id: pacienteId,
  vinculo_id: vinculo,
  revisao,
  conteudo: envelope,
};
const reciboPublico = {
  estado: 'enviado',
  paciente_id: pacienteId,
  recibo: { id: registro, recebido_em: '2026-12-14T15:00:00Z' },
};
const enviado = { ...reciboPublico, vinculo_id: vinculo };
const cifra = () => ({
  cifrar: vi.fn(async (_texto: string, _aad: AadCadastroRelatoPortal) => envelope),
  decifrar: vi.fn(
    async (
      _envelope: Parameters<Parameters<typeof executarCadastroRelatoPortal>[2]['decifrar']>[0],
      _aad: AadCadastroRelatoPortal,
    ) => JSON.stringify(texto),
  ),
});
const autorizar = {
  tabela: 'cadastro.cadastro_relato_portal_rascunho',
  registro_id: registro,
  paciente_id: pacienteId,
  autor_id: ator,
  vinculo_id: vinculo,
  versao: 1,
  campo: 'conteudo',
  formato: 1,
};

describe('guardas HTTP do cadastro e relato no Portal', () => {
  const origem = 'https://example.test';
  const familiar = caminhoCadastroRelatoPortal.replace(':paciente_id', pacienteId);
  const clinico = caminhoOriginalRelatoPortal
    .replace(':paciente_id', pacienteId)
    .replace(':relato_id', registro);
  const fonte = {
    FFCM_APP_ORIGIN: origem,
    FFCM_SUPABASE_URL: 'https://supabase.example.test',
    FFCM_SUPABASE_ANON_KEY: 'chave-ficticia',
  };
  const corpo = JSON.stringify({
    acao: 'salvar',
    revisao: null,
    comando_id: comandoId,
    texto: `${texto} 🙂`,
  });
  const cabecalhos = { 'X-Sessao': registro, Origin: origem, 'Content-Type': 'application/json' };

  async function provarRecusa({
    caminho = familiar,
    metodo = 'GET',
    headers = cabecalhos,
    body,
    status,
    codigo,
    ligada = true,
    sessaoDoToken,
  }: {
    caminho?: string;
    metodo?: string;
    headers?: HeadersInit;
    body?: BodyInit;
    status: number;
    codigo: CodigoErro;
    ligada?: boolean;
    sessaoDoToken?: string;
  }) {
    const verificar = vi
      .spyOn(autenticacao, 'verificarTokenAcesso')
      .mockResolvedValue(
        sessaoDoToken
          ? { estado: 'autenticado', usuarioId: ator, sessionId: sessaoDoToken }
          : { estado: 'nao_autenticado' },
      );
    const dependencias = vi
      .spyOn(dependenciasEdge, 'configurarDependenciasEdge')
      .mockImplementation(() => {
        throw new Error('[TESTE] Banco não deveria ser alcançado.');
      });
    const cofre = vi
      .spyOn(cofreNativo, 'carregarCofreNativo')
      .mockRejectedValue(new Error('[TESTE] Cofre não deveria ser alcançado.'));
    const fetch = vi.fn().mockRejectedValue(new Error('[TESTE] I/O inesperado.'));
    vi.stubGlobal('fetch', fetch);
    try {
      const rota = criarRotaCadastroRelatoPortal(
        ligada ? { ...fonte, FFCM_CADASTRO_RELATO_PORTAL_ATIVADO: 'true' } : fonte,
      );
      const resposta = await rota(
        new Request(`${origem}${caminho}`, { method: metodo, headers, body }),
      );
      expect(resposta.status).toBe(status);
      expect(resposta.headers.get('cache-control')).toBe('private, no-store');
      expect(resposta.headers.get('referrer-policy')).toBe('no-referrer');
      expect(resposta.headers.get('x-content-type-options')).toBe('nosniff');
      expect(resposta.headers.has('set-cookie')).toBe(false);
      expect(await resposta.json()).toEqual({
        erro: { codigo, mensagem: mensagensErro[codigo] },
        request_id: expect.any(String),
      });
      expect(verificar).toHaveBeenCalledTimes(sessaoDoToken ? 1 : 0);
      expect(dependencias).not.toHaveBeenCalled();
      expect(cofre).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  }

  it.each([familiar, clinico, caminhoDisponibilidadeRelatoPortal])(
    'desliga %s antes de autenticar',
    (caminho) => provarRecusa({ caminho, ligada: false, status: 404, codigo: 'nao_encontrado' }),
  );

  it('sondagem ligada responde sem sessão, sem banco, cofre ou rede', async () => {
    const verificar = vi.spyOn(autenticacao, 'verificarTokenAcesso');
    const dependencias = vi.spyOn(dependenciasEdge, 'configurarDependenciasEdge');
    const cofre = vi.spyOn(cofreNativo, 'carregarCofreNativo');
    const fetch = vi.fn().mockRejectedValue(new Error('[TESTE] I/O inesperado.'));
    vi.stubGlobal('fetch', fetch);
    try {
      const rota = criarRotaCadastroRelatoPortal({
        ...fonte,
        FFCM_CADASTRO_RELATO_PORTAL_ATIVADO: 'true',
      });
      const resposta = await rota(new Request(`${origem}${caminhoDisponibilidadeRelatoPortal}`));
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get('cache-control')).toBe('private, no-store');
      expect(await resposta.json()).toEqual({
        dados: { disponivel: true },
        request_id: expect.any(String),
      });
      expect(verificar).not.toHaveBeenCalled();
      expect(dependencias).not.toHaveBeenCalled();
      expect(cofre).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ['POST', '', 404, 'nao_encontrado'],
    ['GET', '?x=1', 422, 'entrada_invalida'],
  ] as const)('sondagem recusa %s%s', (metodo, query, status, codigo) =>
    provarRecusa({
      caminho: `${caminhoDisponibilidadeRelatoPortal}${query}`,
      metodo,
      status,
      codigo,
    }),
  );

  it.each(['HEAD', 'PUT', 'OPTIONS'])('recusa %s na rota familiar', (metodo) =>
    provarRecusa({ metodo, status: 404, codigo: 'nao_encontrado' }),
  );

  it('recusa POST na leitura do original', () =>
    provarRecusa({ caminho: clinico, metodo: 'POST', status: 404, codigo: 'nao_encontrado' }));

  it.each([undefined, 'https://outra-origem.example.test'])(
    'recusa POST com Origin %s',
    (origemPedido) => {
      const headers = new Headers(cabecalhos);
      if (origemPedido) headers.set('origin', origemPedido);
      else headers.delete('origin');
      return provarRecusa({
        metodo: 'POST',
        body: corpo,
        headers,
        status: 403,
        codigo: 'sem_permissao',
      });
    },
  );

  it.each([undefined, 'sessao-invalida'])('recusa x-sessao ausente ou inválido (%s)', (sessao) =>
    provarRecusa({
      headers: sessao ? { 'x-sessao': sessao } : {},
      status: 401,
      codigo: 'nao_autenticado',
    }),
  );

  it('recusa x-sessao divergente da sessão autenticada antes do banco e cofre', () =>
    provarRecusa({ sessaoDoToken: vinculo, status: 401, codigo: 'nao_autenticado' }));

  it.each([undefined, 'text/plain'])('recusa POST com content-type %s', (tipo) => {
    const headers = new Headers(cabecalhos);
    if (tipo) headers.set('content-type', tipo);
    else headers.delete('content-type');
    return provarRecusa({
      metodo: 'POST',
      body: new TextEncoder().encode(corpo),
      headers,
      status: 422,
      codigo: 'entrada_invalida',
    });
  });

  it.each([`${familiar}?ignorar=1`, `${clinico}#fragmento`])(
    'recusa query ou fragmento em %s',
    (caminho) => provarRecusa({ caminho, status: 422, codigo: 'entrada_invalida' }),
  );

  it('aceita 8.192 bytes e recusa 8.193 bytes antes de autenticar', async () => {
    const bytes = new TextEncoder().encode(corpo).byteLength;
    await provarRecusa({
      metodo: 'POST',
      body: corpo + ' '.repeat(8_192 - bytes),
      sessaoDoToken: vinculo,
      status: 401,
      codigo: 'nao_autenticado',
    });
    await provarRecusa({
      metodo: 'POST',
      body: corpo + ' '.repeat(8_193 - bytes),
      status: 422,
      codigo: 'entrada_invalida',
    });
  });
});

describe('cadastro e relato no Portal', () => {
  it('reconhece confirmação da primeira gravação mesmo quando a resposta anterior se perdeu', async () => {
    const cofre = cifra();
    // A RPC devolve o envelope persistido para o mesmo comando, com o ID gerado na tentativa anterior.
    const banco = vi.fn().mockResolvedValue(cifrado);
    const salvar = { acao: 'salvar', comando_id: comandoId, texto, revisao: null } as const;
    await expect(executarCadastroRelatoPortal(salvar, escopo, cofre, banco)).resolves.toMatchObject(
      { revisao, texto },
    );
    expect(banco).toHaveBeenCalledWith({
      acao: 'salvar',
      id: expect.any(String),
      versao_esperada: 0,
      comando_id: comandoId,
      vinculo_id: vinculo,
      conteudo: envelope,
    });
    expect(cofre.decifrar).toHaveBeenCalledWith(envelope, autorizar);
    await expect(
      executarCadastroRelatoPortal(
        { ...salvar, texto: '[TESTE] Outro texto.' },
        escopo,
        cofre,
        banco,
      ),
    ).rejects.toMatchObject({ codigo: 'conflito_idempotencia' });
  });

  it('não envia rascunho com versão concorrente e reautoriza todo replay do comprovante', async () => {
    const cofre = cifra();
    const pedido = { acao: 'enviar', revisao } as const;
    const banco = vi.fn().mockResolvedValueOnce({ ...cifrado, revisao: { ...revisao, versao: 2 } });
    await expect(executarCadastroRelatoPortal(pedido, escopo, cofre, banco)).rejects.toMatchObject({
      codigo: 'conflito_versao',
    });
    expect(banco).toHaveBeenCalledTimes(1);
    expect(cofre.decifrar).not.toHaveBeenCalled();

    banco
      .mockReset()
      .mockResolvedValueOnce(enviado)
      .mockResolvedValueOnce({ erro: { codigo: 'sem_permissao' } });
    await expect(executarCadastroRelatoPortal(pedido, escopo, cofre, banco)).rejects.toMatchObject({
      codigo: 'sem_permissao',
    });
    expect(banco).toHaveBeenNthCalledWith(2, {
      acao: 'enviar',
      id: registro,
      versao_esperada: 1,
      vinculo_id: vinculo,
    });
  });

  it('separa AAD do original e devolve referência, texto e autoria apenas na leitura clínica autorizada', async () => {
    const cofre = cifra();
    const aadOriginal = {
      ...autorizar,
      rascunho_versao: 1,
      tabela: 'cadastro.cadastro_relato_portal_original',
    };
    const banco = vi.fn().mockResolvedValueOnce(cifrado).mockResolvedValueOnce(enviado);
    await expect(
      executarCadastroRelatoPortal({ acao: 'enviar', revisao }, escopo, cofre, banco),
    ).resolves.toEqual(reciboPublico);
    expect(cofre.cifrar).toHaveBeenCalledWith(JSON.stringify(texto), aadOriginal);
    expect(banco).toHaveBeenNthCalledWith(2, {
      acao: 'enviar',
      id: registro,
      versao_esperada: 1,
      vinculo_id: vinculo,
      conteudo: envelope,
    });

    banco.mockResolvedValueOnce({
      id: registro,
      origem: 'portal',
      versao: 1,
      paciente_id: pacienteId,
      autor_id: ator,
      vinculo_id: vinculo,
      rascunho_versao: 1,
      recebido_em: enviado.recibo.recebido_em,
      conteudo: envelope,
    });
    await expect(
      executarCadastroRelatoPortal(
        { acao: 'ler_original', id: registro },
        { pacienteId, ator: comandoId },
        cofre,
        banco,
      ),
    ).resolves.toMatchObject({ autor_id: ator, origem: 'portal', id: registro, versao: 1, texto });
    expect(cofre.decifrar).toHaveBeenLastCalledWith(envelope, aadOriginal);

    banco.mockResolvedValueOnce({ erro: { codigo: 'sem_permissao' } });
    await expect(
      executarCadastroRelatoPortal({ acao: 'ler_original', id: registro }, escopo, cofre, banco),
    ).rejects.toMatchObject({ codigo: 'sem_permissao' });
    expect(cofre.decifrar).toHaveBeenCalledTimes(2);
  });

  it('valida os campos do AAD e não entrega texto se a gravação cruzar o vínculo', async () => {
    expect(aadCadastroRelatoPortalSchema.safeParse(autorizar).success).toBe(true);
    expect(aadCadastroRelatoPortalSchema.safeParse({ ...autorizar, vinculo_id: '' }).success).toBe(
      false,
    );
    expect(aadCadastroRelatoPortalSchema.safeParse({ ...autorizar, versao: 0 }).success).toBe(
      false,
    );
    const cofre = cifra();
    const banco = vi
      .fn()
      .mockResolvedValueOnce(cifrado)
      .mockResolvedValueOnce({ ...cifrado, vinculo_id: comandoId });
    await expect(
      executarCadastroRelatoPortal(
        { acao: 'salvar', revisao, texto, comando_id: comandoId },
        escopo,
        cofre,
        banco,
      ),
    ).rejects.toMatchObject({ codigo: 'sem_permissao' });
    expect(cofre.decifrar).not.toHaveBeenCalled();
  });

  it('preserva 1.000 unidades UTF-16 do rascunho até a abertura do original com AES-GCM', async () => {
    const textoLimite = '[TESTE]\r\n\uD800'.padEnd(1_000, '🙂');
    expect(textoLimite.length).toBe(1_000);
    const cofre = criarCifraAutenticada({
      keyIdAtiva: 'teste-efemera',
      chavesDeCifra: { 'teste-efemera': crypto.getRandomValues(new Uint8Array(32)) },
      chaveHmac: crypto.getRandomValues(new Uint8Array(32)),
    });
    const inicial = { estado: 'inicial', paciente_id: pacienteId, vinculo_id: vinculo };
    type Banco = Parameters<typeof executarCadastroRelatoPortal>[3];
    const banco = vi
      .fn<Banco>()
      .mockResolvedValueOnce(inicial)
      .mockImplementationOnce(async (cmd) => {
        if (cmd.acao !== 'salvar') throw new Error('[TESTE] Esperava salvar.');
        return { ...cifrado, revisao: { id: cmd.id, versao: 1 }, conteudo: cmd.conteudo };
      });
    const salvo = await executarCadastroRelatoPortal(
      { acao: 'salvar', revisao: null, comando_id: comandoId, texto: textoLimite },
      escopo,
      cofre,
      banco,
    );
    if (!('estado' in salvo) || salvo.estado !== 'rascunho')
      throw new Error('[TESTE] Rascunho ausente.');
    expect(salvo.texto).toBe(textoLimite);
    const cmdSalvar = banco.mock.calls[1]?.[0];
    if (cmdSalvar?.acao !== 'salvar') throw new Error('[TESTE] Gravação ausente.');
    const id = salvo.revisao.id;
    const recibo = { ...enviado, recibo: { ...enviado.recibo, id } };
    banco
      .mockResolvedValueOnce({
        ...cifrado,
        revisao: salvo.revisao,
        conteudo: cmdSalvar.conteudo,
      })
      .mockResolvedValueOnce(recibo);
    await executarCadastroRelatoPortal(
      { acao: 'enviar', revisao: salvo.revisao },
      escopo,
      cofre,
      banco,
    );
    const cmdEnviar = banco.mock.calls[3]?.[0];
    if (cmdEnviar?.acao !== 'enviar' || !cmdEnviar.conteudo)
      throw new Error('[TESTE] Envio ausente.');
    banco.mockResolvedValueOnce({
      id,
      paciente_id: pacienteId,
      autor_id: ator,
      vinculo_id: vinculo,
      versao: 1,
      rascunho_versao: 1,
      origem: 'portal',
      recebido_em: enviado.recibo.recebido_em,
      conteudo: cmdEnviar.conteudo,
    });
    await expect(
      executarCadastroRelatoPortal(
        { acao: 'ler_original', id },
        { ...escopo, ator: comandoId },
        cofre,
        banco,
      ),
    ).resolves.toMatchObject({ texto: textoLimite });
  });

  it('exige id de comando ao salvar e recusa autoria ou origem declaradas pelo navegador', () => {
    const salvar = { acao: 'salvar', revisao: null, texto };
    expect(comandoCadastroRelatoPortalHttpSchema.safeParse(salvar).success).toBe(false);
    expect(
      comandoCadastroRelatoPortalHttpSchema.safeParse({ ...salvar, comando_id: comandoId }).success,
    ).toBe(true);
    const enviar = { acao: 'enviar', revisao };
    expect(
      comandoCadastroRelatoPortalHttpSchema.safeParse({ ...enviar, autor_id: ator }).success,
    ).toBe(false);
    expect(
      comandoCadastroRelatoPortalHttpSchema.safeParse({ ...enviar, origem: 'portal' }).success,
    ).toBe(false);
  });
});
