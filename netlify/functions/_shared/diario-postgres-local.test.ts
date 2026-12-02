import pg from 'pg';
import { expect, it } from 'vitest';
import { criarAtestadorOperacao } from '../../../supabase/functions/_shared/atestado-operacao.ts';
import { criarCifraAutenticada } from '../../../supabase/functions/_shared/cifra-autenticada.ts';
import { operarDiarioNativo } from './diario-nativo.ts';
import { criarIdempotenciaNativa } from './idempotencia-nativa.ts';

it.skipIf(!process.env.FFCM_PG_SOCKET)(
  'repete criação de evolução após perda da resposta e revalida a permissão no banco',
  async () => {
    const pool = new pg.Pool({
      host: process.env.FFCM_PG_SOCKET,
      port: 55471,
      user: 'diario_fixture',
      database: 'ffcm_cadeia_local',
    });
    const usuario_id = '10000000-0000-4000-8000-000000000002';
    const session_id = '20000000-0000-4000-8000-000000000002';
    const paciente_id = '40000000-0000-4000-8000-000000000001';
    const chave = 'evolucao_ficticia_idempotente';
    const request = new Request(`https://example.test/api/pacientes/${paciente_id}/diario`, {
      method: 'POST',
      headers: { 'x-sessao': session_id, 'x-chave-idempotencia': chave },
    });
    const cifra = criarCifraAutenticada({
      keyIdAtiva: 'teste',
      chavesDeCifra: { teste: new Uint8Array(32).fill(2) },
      chaveHmac: new Uint8Array(32).fill(4),
    });
    // Mantém a identidade na porta para a negativa exercitar a autorização real da RPC.
    const autorizado = async () => ({
      estado: 'autorizado' as const,
      identidade: { usuario_id, session_id },
    });
    const portas: Parameters<typeof operarDiarioNativo>[2] = {
      autorizar: autorizado,
      revalidar: autorizado,
      cifra,
      idempotencia: criarIdempotenciaNativa(cifra),
      atestador: criarAtestadorOperacao({ keyId: 'teste', chave: new Uint8Array(32).fill(0x42) }),
      metadados: (request_id) => ({
        key_id: 'teste',
        request_id,
        emitido_em: new Date(Date.now() - 1000).toISOString(),
        expira_em: new Date(Date.now() + 20_000).toISOString(),
      }),
      async executar(_request, { p_transporte }) {
        const conexao = await pool.connect();
        try {
          await conexao.query('begin');
          await conexao.query("select set_config('request.jwt.claims', $1, true)", [
            JSON.stringify({ sub: usuario_id, session_id, amr: [{ method: 'oauth' }] }),
          ]);
          await conexao.query('set local role authenticated');
          const { rows } = await conexao.query('select api.diario_privado($1::jsonb) as resposta', [
            p_transporte,
          ]);
          await conexao.query('commit');
          return rows[0].resposta;
        } catch (erro) {
          await conexao.query('rollback');
          throw erro;
        } finally {
          conexao.release();
        }
      },
    };
    const evolucao = {
      operacao: 'gravar',
      paciente_id,
      versao_esperada: 0,
      tipo: 'evolucao_profissional',
      estado: 'publicado',
      audiencia: 'equipe',
      atencao: false,
      retorno_solicitado: false,
      origem_conteudo: 'texto',
      conteudo: { data: '2026-11-10', area: 'Fictícia', atividade: 'Síntese fictícia' },
    } as const;

    try {
      let gravada: unknown;
      const perda = await operarDiarioNativo(request, evolucao, {
        ...portas,
        executar: async (...args) => {
          gravada = await portas.executar(...args);
          throw new Error('Resposta perdida depois do commit.');
        },
      });
      expect(perda).toMatchObject({ ok: false, erro: { codigo: 'pendencia_externa' } });
      expect(gravada).toMatchObject({ ok: true, repeticao: false, dados: { versao: 1 } });

      const repetida = await operarDiarioNativo(request, evolucao, portas);
      expect(repetida.ok ? null : repetida.erro.codigo).toBeNull();
      expect(repetida).toMatchObject({
        ok: true,
        dados: { versao: 1, conteudo: evolucao.conteudo },
      });
      if (!repetida.ok || !repetida.dados || Array.isArray(repetida.dados)) throw new Error();
      expect(gravada).toMatchObject({
        dados: {
          diario_registro_id: repetida.dados.diario_registro_id,
          registro_id: repetida.dados.registro_id,
        },
      });

      for (const alteracao of [
        { conteudo: { ...evolucao.conteudo, atividade: 'Outra síntese fictícia' } },
        { audiencia: 'equipe_e_familia' },
      ]) {
        const conflito = await operarDiarioNativo(request, { ...evolucao, ...alteracao }, portas);
        expect(conflito).toMatchObject({ ok: false, erro: { codigo: 'conflito_idempotencia' } });
      }

      const revisao = {
        ...evolucao,
        diario_registro_id: repetida.dados.diario_registro_id,
        versao_esperada: 1,
        estado: 'retificado',
        justificativa: 'Retificação fictícia',
      } as const;
      const pedidoRevisao = new Request(request, {
        headers: {
          'x-sessao': session_id,
          'x-chave-idempotencia': 'diario_revisao_ficticia',
        },
      });
      const revisada = await operarDiarioNativo(pedidoRevisao, revisao, portas);
      expect(revisada).toMatchObject({ ok: true, dados: { versao: 2 } });
      if (!revisada.ok) throw new Error();
      expect(await operarDiarioNativo(pedidoRevisao, revisao, portas)).toMatchObject({
        ok: true,
        dados: revisada.dados,
      });
      for (const alteracao of [
        { audiencia: 'equipe_e_familia' },
        { atencao: true },
        { retorno_solicitado: true },
        { origem_conteudo: 'audio_transcrito' },
        { responde_registro_id: crypto.randomUUID() },
        { tarefa_id: crypto.randomUUID() },
      ]) {
        const conflito = await operarDiarioNativo(
          pedidoRevisao,
          { ...revisao, ...alteracao },
          portas,
        );
        expect(conflito).toMatchObject({ ok: false, erro: { codigo: 'conflito_idempotencia' } });
      }

      const revisaoLegada = { ...revisao, versao_esperada: 2 };
      const pedidoLegado = new Request(request, {
        headers: {
          'x-sessao': session_id,
          'x-chave-idempotencia': 'diario_revisao_com_digest_legado',
        },
      });
      const gravadaAntes = await operarDiarioNativo(pedidoLegado, revisaoLegada, {
        ...portas,
        idempotencia: {
          calcularDigestIdempotencia: () =>
            portas.idempotencia.calcularDigestIdempotencia(
              portas.atestador.canonicalizar({
                paciente_id,
                diario_registro_id: revisaoLegada.diario_registro_id,
                versao_esperada: revisaoLegada.versao_esperada,
                estado: revisaoLegada.estado,
                conteudo: revisaoLegada.conteudo,
                justificativa: revisaoLegada.justificativa,
              }),
            ),
        },
      });
      expect(gravadaAntes).toMatchObject({ ok: true, dados: { versao: 3 } });
      if (!gravadaAntes.ok) throw new Error();
      expect(await operarDiarioNativo(pedidoLegado, revisaoLegada, portas)).toMatchObject({
        ok: true,
        dados: gravadaAntes.dados,
      });
      expect(
        await operarDiarioNativo(pedidoLegado, { ...revisaoLegada, atencao: true }, portas),
      ).toMatchObject({ ok: false, erro: { codigo: 'conflito_idempotencia' } });

      await pool.query(
        `update identidade.sessao
         set revogada_em = clock_timestamp(), revogada_por_usuario_id = $2,
             motivo_revogacao_cifrado = public.envelope_diario_fixture('a')
         where session_id = $1`,
        [session_id, '10000000-0000-4000-8000-000000000001'],
      );
      expect(await operarDiarioNativo(request, evolucao, portas)).toMatchObject({
        ok: false,
        erro: { codigo: 'sem_permissao' },
      });
    } finally {
      await pool.end();
    }
  },
);
