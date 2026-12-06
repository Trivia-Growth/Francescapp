import { carregarCofreNativo } from '../../netlify/functions/_shared/cofre-nativo.ts';
import { configurarDependenciasNativas } from '../../netlify/functions/_shared/configurar-dependencias-nativas.ts';
import { paciente } from './clinico-casos.ts';
import { pessoa } from './tipos.ts';

// bff-ficha: carga cifrada fictícia do paciente P1 (nome, um documento e dois objetivos) pelo
// mesmo cofre e AAD que as rotas usam, para a prova local decifrar dado de verdade. Imprime SQL.
const { pool, referencias, keyIdAtestado } = configurarDependenciasNativas(process.env);
const sql = (envelope: unknown) => `'${JSON.stringify(envelope).replaceAll("'", "''")}'::jsonb`;
const p1 = paciente(1);
const documento = '62000000-0000-4000-8000-000000000001';
const registroDocumento = '62000000-0000-4000-8000-000000000002';
try {
  const { cifra } = await carregarCofreNativo(pool, referencias, keyIdAtestado);
  const comandos = ['begin;', 'set local session_replication_role = replica;'];
  // Recarregável: a fixture `clinico` não alcança netos do paciente (versões).
  for (const tabela of [
    'objetivo_cuidado_versao',
    'objetivo_cuidado',
    'documento_caso_versao',
    'documento_caso',
  ])
    comandos.push(`delete from cadastro.${tabela} where id::text like '62000000-%';`);
  for (const n of [1, 2]) {
    const nome = await cifra.cifrar(`Pessoa Fictícia ${n}`, {
      tabela: 'cadastro.paciente',
      registro_id: paciente(n),
      campo: 'nome',
      formato: 1,
    });
    comandos.push(
      `update cadastro.paciente set nome_cifrado=${sql(nome)} where id='${paciente(n)}';`,
    );
  }
  const conteudo = await cifra.cifrar(
    JSON.stringify({ nome_visivel: 'Laudo fictício', drive_file_id: 'arquivo-ficticio' }),
    {
      tabela: 'cadastro.documento_caso_versao',
      paciente_id: p1,
      registro_id: registroDocumento,
      versao: 1,
      campo: 'conteudo',
      formato: 1,
    },
  );
  comandos.push(
    `insert into cadastro.documento_caso(id,paciente_id,criado_por_usuario_id) values('${documento}','${p1}','${pessoa(1)}');`,
    `insert into cadastro.documento_caso_versao(id,documento_id,paciente_id,versao,categoria,audiencia,estado,conteudo_cifrado,criado_por_usuario_id)
      values('${registroDocumento}','${documento}','${p1}',1,'laudo','equipe','disponivel',${sql(conteudo)},'${pessoa(1)}');`,
  );
  for (const [n, estado] of [
    [1, 'atingido'],
    [2, 'proposto'],
  ] as const) {
    const objetivo = `62000000-0000-4000-8000-00000000001${n}`;
    const registro = `62000000-0000-4000-8000-00000000002${n}`;
    const envelope = await cifra.cifrar(
      JSON.stringify({
        objetivo: {
          descricao: `objetivo fictício ${n}`,
          area: 'saude',
          responsavel: 'equipe',
          situacaoInicial: 'inicial',
          observacaoProgresso: 'progresso',
          dataRevisao: '2026-12-01',
          estado,
        },
        ator_usuario_id: pessoa(2),
        data: '2026-11-01T10:00:00.000Z',
      }),
      {
        tabela: 'cadastro.objetivo_cuidado_versao',
        paciente_id: p1,
        objetivo_id: objetivo,
        registro_id: registro,
        versao: 1,
        campo: 'conteudo',
        formato: 1,
      },
    );
    comandos.push(
      `insert into cadastro.objetivo_cuidado(id,paciente_id) values('${objetivo}','${p1}');`,
      `insert into cadastro.objetivo_cuidado_versao(id,objetivo_id,versao,conteudo_cifrado,criado_por_usuario_id,visibilidade)
        values('${registro}','${objetivo}',1,${sql(envelope)},'${pessoa(2)}','interna');`,
    );
  }
  comandos.push('commit;');
  console.log(comandos.join('\n'));
} finally {
  await pool.end?.();
}
