import assert from 'node:assert/strict';
import { carregarCofreNativo } from '../../netlify/functions/_shared/cofre-nativo.ts';
import { configurarDependenciasNativas } from '../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { pessoa } from './tipos.ts';
import { outroPaciente, paciente } from './plano-comum.ts';

// Gera somente a carga cifrada da fixture pelo mesmo cofre e AAD que as rotas usam.
assert.equal(process.env.FFCM_VAULT_DB_HOST, 'db.localhost');
assert.equal(process.env.FFCM_SUPABASE_URL, 'http://127.0.0.1:55421');
const { pool, referencias, keyIdAtestado } = configurarDependenciasNativas(process.env);
const soEquipe = process.argv.includes('--so-equipe');
const comandos = ['begin;'];
const envelopeSql = (envelope: unknown) =>
  `'${JSON.stringify(envelope).replaceAll("'", "''")}'::jsonb`;
try {
  const { cifra } = await carregarCofreNativo(pool, referencias, keyIdAtestado);
  for (const n of [1, 2, 4, 5]) {
    const concessao = pessoa(n).replace('10000000-', '30000000-');
    const email = await cifra.cifrar(`pessoa-ficticia-${n}@example.test`, {
      tabela: 'identidade.concessao_equipe',
      registro_id: concessao,
      campo: 'email',
      formato: 1,
    });
    comandos.push(
      `update identidade.concessao_equipe set email_cifrado=${envelopeSql(email)} where id='${concessao}';`,
    );
  }

  const objetivos = [
    [31, paciente, 'publica', 1],
    [32, paciente, 'publica', 1],
    [32, paciente, 'interna', 2],
    [33, outroPaciente, 'publica', 1],
  ] as const;
  for (const [n, paciente_id, visibilidade, versao] of soEquipe ? [] : objetivos) {
    const objetivo_id = `60000000-0000-4000-8000-0000000000${n}`;
    const registro_id = `61000000-0000-4000-8000-0000000000${versao === 1 ? n : 34}`;
    const objetivo = {
      descricao: `objetivo fictício ${n}`,
      area: 'saude',
      responsavel: 'equipe',
      situacaoInicial: 'inicial',
      observacaoProgresso: 'progresso',
      dataRevisao: '2026-12-01',
      estado: 'proposto',
    };
    const envelope = await cifra.cifrar(
      JSON.stringify({
        objetivo,
        ator_usuario_id: pessoa(1),
        data: '2026-12-01T12:00:00.000Z',
        ...(versao === 2 ? { motivo: 'Publicação retirada' } : {}),
      }),
      {
        tabela: 'cadastro.objetivo_cuidado_versao',
        paciente_id,
        objetivo_id,
        registro_id,
        versao,
        campo: 'conteudo',
        formato: 1,
      },
    );
    if (versao === 1)
      comandos.push(
        `insert into cadastro.objetivo_cuidado(id,paciente_id) values ('${objetivo_id}','${paciente_id}');`,
      );
    comandos.push(`insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,versao_esperada,conteudo_cifrado,criado_por_usuario_id,visibilidade)
      values ('${registro_id}','${objetivo_id}',${versao},${versao === 1 ? 'null' : 1},${envelopeSql(envelope)},'${pessoa(1)}','${visibilidade}');`);
  }

  const orientacoes = [
    [31, 'publica'],
    [32, 'interna'],
  ] as const;
  for (const [n, visibilidade] of soEquipe ? [] : orientacoes) {
    const orientacao_id = `62000000-0000-4000-8000-0000000000${n}`;
    const registro_id = `63000000-0000-4000-8000-0000000000${n}`;
    const conteudo = {
      texto: `orientação fictícia ${n}`,
      autor: 'Equipe fictícia',
      data: '2026-12-01',
      destinatarios: 'Equipe',
      validade: null,
    };
    const envelope = await cifra.cifrar(JSON.stringify(conteudo), {
      tabela: 'cadastro.orientacao_versao',
      paciente_id: paciente,
      orientacao_id,
      registro_id,
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    });
    comandos.push(
      `insert into cadastro.orientacao(id,paciente_id) values ('${orientacao_id}','${paciente}');`,
    );
    comandos.push(`insert into cadastro.orientacao_versao(id,orientacao_id,versao,situacao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
      values ('${registro_id}','${orientacao_id}',1,'vigente',${envelopeSql(envelope)},'${pessoa(1)}','${visibilidade}');`);
  }
  comandos.push('commit;');
  console.log(comandos.join('\n'));
} finally {
  await pool.end();
}
