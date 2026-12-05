import { expect, it } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { consultarRegrasAtendimentoNativa } from './regras-atendimento-nativa.ts';

const usuario_id = '10000000-0000-4000-8000-000000000001';
const session_id = '20000000-0000-4000-8000-000000000001';

it.each(['', '?acolhimento=1'])(
  'isola uma publicação institucional inválida da ajuda FR-041 (%s)',
  async (busca) => {
    const pedido = new Request(`http://localhost/api/regras-atendimento${busca}`, {
      headers: { 'x-sessao': session_id },
    });
    const autorizar = async () => ({
      estado: 'autorizado' as const,
      identidade: { usuario_id, session_id },
    });
    const regra = {
      chave: 'ffcm.regras.canais',
      versao: 1,
      atualizado_em: '2026-12-04T12:00:00.000Z',
      rotulo: 'Onde pedir ajuda',
      valor: 'Fale com a equipe pelo Diário.',
    };
    const resultado = await consultarRegrasAtendimentoNativa(pedido, {
      autorizar,
      revalidar: autorizar,
      metadados: (request_id) => ({
        request_id,
        key_id: 'fixture',
        emitido_em: new Date().toISOString(),
        expira_em: new Date(Date.now() + 20_000).toISOString(),
      }),
      atestador: criarAtestadorOperacao({ keyId: 'fixture', chave: new Uint8Array(32).fill(7) }),
      executar: async (_, { p_transporte }) => ({
        ok: true,
        request_id: p_transporte.entrada.request_id,
        dados: [
          {
            ...regra,
            chave: 'ffcm.acolhimento.equipe.1',
            valor: [
              'autorizacao_externa_confirmada',
              'Pessoa fictícia',
              'Case Manager',
              '1',
              'QUJD',
            ],
          },
          regra,
        ],
      }),
    });
    expect(resultado).toMatchObject({ ok: true, dados: [regra] });
  },
);
