import { describe, expect, it, vi } from 'vitest';
import { comandoCadastroRelatoPortalHttpSchema } from '../../../packages/contracts/src/cadastro-relato-portal.ts';
import {
  type AadCadastroRelatoPortal,
  criarRotaCadastroRelatoPortal,
  executarCadastroRelatoPortal,
} from './cadastro-relato-portal.ts';

const pacienteId = '11000000-0000-4000-8000-000000000001';
const ator = '11000000-0000-4000-8000-000000000002';
const registro = '11000000-0000-4000-8000-000000000003';
const comandoId = '11000000-0000-4000-8000-000000000004';
const escopo = { pacienteId, ator };
const revisao = { id: registro, versao: 1 };
const texto = '[TESTE] Texto fictício.\n   Espaços preservados. ';
const envelope = { formato: 1, key_id: 'teste', nonce: 'AA', ciphertext: 'AA', tag: 'AA' } as const;
const cifrado = { estado: 'rascunho', paciente_id: pacienteId, revisao, conteudo: envelope };
const enviado = {
  estado: 'enviado',
  paciente_id: pacienteId,
  recibo: { id: registro, recebido_em: '2026-12-14T15:00:00Z' },
};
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
  versao: 1,
  campo: 'conteudo',
  formato: 1,
};

describe('cadastro e relato no Portal', () => {
  it('mantém a entrada desligada antes de autenticar ou abrir o cofre', async () => {
    const adaptar = vi.fn();
    const rota = criarRotaCadastroRelatoPortal({}, adaptar);
    const resposta = await rota(
      new Request(`https://example.test/api/familiar/pacientes/${pacienteId}/cadastro-relato`),
    );
    expect(resposta.status).toBe(404);
    expect(adaptar).not.toHaveBeenCalled();
  });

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
    expect(banco).toHaveBeenNthCalledWith(2, { acao: 'enviar', id: registro, versao_esperada: 1 });
  });

  it('separa AAD do original e devolve referência, texto e autoria apenas na leitura clínica autorizada', async () => {
    const cofre = cifra();
    const aadOriginal = { ...autorizar, tabela: 'cadastro.cadastro_relato_portal_original' };
    const banco = vi.fn().mockResolvedValueOnce(cifrado).mockResolvedValueOnce(enviado);
    await expect(
      executarCadastroRelatoPortal({ acao: 'enviar', revisao }, escopo, cofre, banco),
    ).resolves.toEqual(enviado);
    expect(cofre.cifrar).toHaveBeenCalledWith(JSON.stringify(texto), aadOriginal);
    expect(banco).toHaveBeenNthCalledWith(2, {
      acao: 'enviar',
      id: registro,
      versao_esperada: 1,
      conteudo: envelope,
    });

    banco.mockResolvedValueOnce({
      id: registro,
      origem: 'portal',
      versao: 1,
      paciente_id: pacienteId,
      autor_id: ator,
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
