import { expect, it, vi } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { operarTarefaCuidadoNativo } from './tarefa-cuidado-nativo.ts';

const usuario_id = 'a0000000-0000-4000-8000-000000000001';
const session_id = 'b0000000-0000-4000-8000-000000000002';
const paciente_id = 'c0000000-0000-4000-8000-000000000003';
it.each([false, true])(
  'autorização somente é atestada e nunca decifra registros inesperados: %s',
  async (retornaRegistro) => {
    const decifrar = vi.fn();
    const executar = vi.fn(
      async (
        _request: Request,
        transporte: {
          p_transporte: { entrada: Record<string, unknown>; entrada_canonica: string };
        },
      ) => {
        expect(transporte.p_transporte.entrada.autorizacao_somente).toBe(true);
        expect(JSON.parse(transporte.p_transporte.entrada_canonica).autorizacao_somente).toBe(true);
        return {
          ok: true,
          request_id: transporte.p_transporte.entrada.request_id,
          dados: retornaRegistro
            ? [
                {
                  tarefa_id: 'd0000000-0000-4000-8000-000000000004',
                  registro_id: 'e0000000-0000-4000-8000-000000000005',
                  paciente_id,
                  versao: 1,
                  conteudo: {
                    formato: 1,
                    key_id: 'teste',
                    nonce: 'a'.repeat(16),
                    ciphertext: 'YQ',
                    tag: 'a'.repeat(22),
                  },
                },
              ]
            : [],
        };
      },
    );
    const request = new Request('https://exemplo.test/', { headers: { 'x-sessao': session_id } });
    const resultado = await operarTarefaCuidadoNativo(
      request,
      { operacao: 'ler', paciente_id, autorizacao_somente: true },
      {
        autorizar: async () => ({ estado: 'autorizado', identidade: { usuario_id, session_id } }),
        revalidar: async () => ({ estado: 'autorizado', identidade: { usuario_id, session_id } }),
        atestador: criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(3) }),
        cifra: { cifrar: vi.fn(), decifrar },
        idempotencia: { calcularDigestIdempotencia: vi.fn() },
        metadados: (request_id) => ({
          key_id: 'teste',
          request_id,
          emitido_em: '2026-11-04T12:00:00Z',
          expira_em: '2026-11-04T12:00:30Z',
        }),
        executar,
      },
    );
    expect(resultado.ok).toBe(!retornaRegistro);
    expect(decifrar).not.toHaveBeenCalled();
    expect(executar).toHaveBeenCalledTimes(1);
  },
);

it.each(['valida', 'outra', 'repetida', 'fora de ordem', 'paciente', 'limite'])(
  'histórico assinado valida o conjunto antes de decifrar — %s',
  async (cenario) => {
    const tarefa_id = 'd0000000-0000-4000-8000-000000000004';
    const decifrar = vi.fn(async () =>
      JSON.stringify({
        ator_usuario_id: usuario_id,
        data: '2026-12-29T12:00:00Z',
        tarefa: {
          descricao: 'Rotina',
          prazo: '2026-12-30',
          estado: 'pendente',
          prioridade: 'media',
        },
      }),
    );
    const executar = vi.fn(
      async (
        _request: Request,
        {
          p_transporte: p,
        }: { p_transporte: { entrada: Record<string, unknown>; entrada_canonica: string } },
      ) => {
        expect(p.entrada.historico_tarefa_id).toBe(tarefa_id);
        expect(JSON.parse(p.entrada_canonica).historico_tarefa_id).toBe(tarefa_id);
        const id = crypto.randomUUID();
        return {
          ok: true,
          request_id: p.entrada.request_id,
          dados: Array.from({ length: cenario === 'limite' ? 21 : 2 }, (_, i) => ({
            paciente_id: cenario === 'paciente' && i === 1 ? crypto.randomUUID() : paciente_id,
            tarefa_id: cenario === 'outra' && i === 1 ? crypto.randomUUID() : tarefa_id,
            registro_id: cenario === 'repetida' ? id : crypto.randomUUID(),
            versao: cenario === 'fora de ordem' ? i + 1 : 22 - i,
            conteudo: {
              formato: 1,
              key_id: 'teste',
              nonce: 'a'.repeat(16),
              ciphertext: 'YQ',
              tag: 'a'.repeat(22),
            },
          })),
        };
      },
    );
    const autenticado = async () => ({
      estado: 'autorizado' as const,
      identidade: { usuario_id, session_id },
    });
    const r = await operarTarefaCuidadoNativo(
      new Request('https://exemplo.test/', { headers: { 'x-sessao': session_id } }),
      { operacao: 'ler', paciente_id, historico_tarefa_id: tarefa_id },
      {
        autorizar: autenticado,
        revalidar: autenticado,
        atestador: criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(3) }),
        cifra: { cifrar: vi.fn(), decifrar },
        idempotencia: { calcularDigestIdempotencia: vi.fn() },
        metadados: (request_id) => ({
          key_id: 'teste',
          request_id,
          emitido_em: '2026-11-04T12:00:00Z',
          expira_em: '2026-11-04T12:00:30Z',
        }),
        executar,
      },
    );
    expect(executar).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(cenario === 'valida');
    expect(decifrar).toHaveBeenCalledTimes(cenario === 'valida' ? 2 : 0);
  },
);
