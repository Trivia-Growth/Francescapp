import { describe, expect, it, vi } from 'vitest';
import { criarRotaRedeFamilia } from '../../../supabase/functions/api/rede-familia.ts';

/* Item 27 (ecomapa) · fronteira do servidor. A RPC entrega o envelope cifrado só a familiar
 * autorizado (provado em `supabase/tests/rede_cuidado_familia_local.sql`); esta rota é quem
 * decifra e corta o conteúdo. Se ela vazar natureza, contato, observação ou pessoa não
 * publicada, nenhum teste de banco percebe. Cofre e Supabase simulados: prova só a rota. */

const paciente = '44000000-0000-4000-8000-000000000001';
const registro = '55000000-0000-4000-8000-000000000001';
const sessao = '22000000-0000-4000-8000-000000000009';
const envelope = { formato: 1, key_id: 'k', nonce: 'n', ciphertext: 'c', tag: 't' };
const rede = [
  {
    id: 'a',
    nome: 'Maria Lima',
    vinculos: ['familiar'],
    contato: '(11) 90000-0000',
    observacao: 'Conflito com o irmão.',
    natureza: 'tensao',
    publicar_familia: true,
  },
  { id: 'b', nome: 'Tio não publicado', vinculos: ['familiar'], contato: null, observacao: null },
];

function montar(dadosRpc: unknown, opcoes: { erroRpc?: boolean; usuario?: boolean } = {}) {
  const rpc = vi.fn(() => ({
    abortSignal: async () => ({
      data: opcoes.erroRpc ? null : dadosRpc,
      error: opcoes.erroRpc ? { message: 'x' } : null,
      status: 200,
    }),
  }));
  const decifrar = vi.fn(async () => JSON.stringify(rede));
  const rota = criarRotaRedeFamilia(
    {} as never,
    () => ({ pool: {}, referencias: {}, keyIdAtestado: 'k' }) as never,
    (() => ({
      cliente: {
        auth: {
          getUser: async () => ({
            data: { user: opcoes.usuario === false ? null : { id: 'u' } },
            error: null,
          }),
        },
        schema: () => ({ rpc }),
      },
      cookiesAlterados: false,
      origem: 'https://app.example.test',
    })) as never,
    (async () => ({ cifra: { decifrar } })) as never,
  );
  const pedir = (cabecalhos: Record<string, string> = { 'x-sessao': sessao }, consulta = '') =>
    rota(
      new Request(`https://app.example.test/api/familiar/pacientes/${paciente}/rede${consulta}`, {
        headers: cabecalhos,
      }),
      {
        fonte: {},
        caminho: `/api/familiar/pacientes/${paciente}/rede`,
        padrao: '/api/familiar/pacientes/:paciente_id/rede',
        parametros: { paciente_id: paciente },
      },
    );
  return { pedir, rpc, decifrar };
}

describe('rota da rede de cuidado da família', () => {
  it('decifra com o AAD da versão e devolve só o publicado, sem natureza, contato ou observação', async () => {
    const { pedir, rpc, decifrar } = montar({
      registro: { registro_id: registro, paciente_id: paciente, versao: 3, conteudo: envelope },
    });
    const resposta = await pedir();
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    const corpo = await resposta.json();
    expect(corpo.dados).toEqual({
      pessoas: [{ id: 'a', nome: 'Maria Lima', grupo: 'familia', servico: null }],
    });
    for (const proibido of ['tensao', 'natureza', '90000', 'Conflito', 'Tio não publicado'])
      expect(JSON.stringify(corpo)).not.toContain(proibido);
    expect(rpc).toHaveBeenCalledWith(
      'rede_cuidado_familia',
      expect.objectContaining({ p_sessao_id: sessao, p_paciente_id: paciente }),
    );
    expect(decifrar).toHaveBeenCalledWith(envelope, {
      tabela: 'cadastro.rede_cuidado_versao',
      paciente_id: paciente,
      registro_id: registro,
      versao: 3,
      campo: 'conteudo',
      formato: 1,
    });
  });

  it('sem versão registrada devolve a lista vazia sem abrir o cofre', async () => {
    const { pedir, decifrar } = montar({ registro: null });
    const resposta = await pedir();
    expect(await resposta.json()).toMatchObject({ dados: { pessoas: [] } });
    expect(decifrar).not.toHaveBeenCalled();
  });

  it('repassa a recusa do banco sem decifrar nada', async () => {
    for (const [codigo, status] of [
      ['sem_permissao', 403],
      ['nao_autenticado', 401],
      ['nao_encontrado', 404],
    ] as const) {
      const { pedir, decifrar } = montar({ erro: { codigo } });
      const resposta = await pedir();
      expect(resposta.status).toBe(status);
      expect(decifrar).not.toHaveBeenCalled();
    }
  });

  it('recusa versão de outro caso, sessão ausente, consulta extra e falta de usuário', async () => {
    const outro = montar({
      registro: {
        registro_id: registro,
        paciente_id: '44000000-0000-4000-8000-000000000002',
        versao: 1,
        conteudo: envelope,
      },
    });
    expect((await outro.pedir()).status).toBe(503);
    expect(outro.decifrar).not.toHaveBeenCalled();
    const { pedir, rpc } = montar({ registro: null });
    expect((await pedir({})).status).toBe(401);
    expect((await pedir({ 'x-sessao': sessao }, '?x=1')).status).toBe(422);
    expect(rpc).not.toHaveBeenCalled();
    expect((await montar({ registro: null }, { usuario: false }).pedir()).status).toBe(401);
  });
});
