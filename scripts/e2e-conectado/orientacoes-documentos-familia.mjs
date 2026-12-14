// Fatia seguinte ao #359 · Orientações e Documentos/anexos lidos pela família com sessão
// DEDICADA. Rodar por diario-familia.sh com FFCM_PROVA_FAMILIA=orientacoes-documentos-familia.
// Dados fictícios ([TESTE]); a saída tem só status, booleanos e contagens.
//
// preparar: famílias A (P1) e B (P2); o profissional vinculado a P1 ("CM") grava orientações
//           pública, interna e uma pública que vira interna na versão 2; documentos em P1
//           semeados no banco (cifra da pilha): compartilhado, interno e um compartilhado que
//           vira interno na versão 2 (risco de versão anterior visível, achado 2 do #359).
// antes:    a base recusa a família A nas duas rotas (401) na consulta de sessão, antes da RPC.
// depois:   leitura só do público/compartilhado na versão vigente; arquivo interno recusado;
//           arquivo compartilhado autorizado e auditado por documento; escrita da família 401;
//           outro caso, sessão revogada, conta desativada e vínculo revogado recusados.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { pessoa } from '../paridade-edge/tipos.ts';
import {
  ambiente,
  chamar,
  contar,
  criarFamilias,
  ENVELOPE_FICTICIO,
  entrarEquipe,
  entrarFamilia,
  familiaA,
  familiaB,
  gravar,
  ler,
  ok,
  P1,
  P2,
  sql,
} from './familia-dedicada-apoio.mjs';

const fase = process.argv[2];
assert.ok(['preparar', 'antes', 'depois'].includes(fase ?? ''), 'fase: preparar|antes|depois');
const estado = join(ambiente.temporario, 'orientacoes-documentos-familia.json');
const orientacoes = (p = P1, extra = '') => `/api/pacientes/${p}/orientacoes${extra}`;
const documentos = (p = P1) => `/api/pacientes/${p}/documentos`;
const arquivo = (doc, p = P1) => `/api/pacientes/${p}/documentos/${doc}/arquivo`;

const orientacao = (visibilidade, revisao) => ({
  ...(revisao ? { orientacao_id: revisao, versao_esperada: 1 } : { versao_esperada: 0 }),
  situacao: 'vigente',
  visibilidade,
  texto: `Orientação ${visibilidade} [TESTE]`,
  autor: 'Equipe [TESTE]',
  data: '2026-12-01',
  destinatarios: 'Família [TESTE]',
  validade: null,
});

if (fase === 'preparar') {
  criarFamilias();
  sql(`insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
values (gen_random_uuid(), 'ffcm.documentos.ativo', 'true'::jsonb, 'booleano', 'Documentos (fixture local)', 'servidor')
on conflict (chave) do update set valor = excluded.valor;`);
  const cm = await entrarEquipe(2);
  const criados = { orientacoes: {}, documentos: {} };
  for (const [nome, vis] of [
    ['publica', 'publica'],
    ['interna', 'interna'],
    ['restringida', 'publica'],
  ]) {
    const r = await gravar(cm, orientacoes(), orientacao(vis));
    assert.equal(r.status, 200, `CM grava orientação ${nome}: ${r.status}`);
    criados.orientacoes[nome] = r.json.dados.orientacao_id;
  }
  const r2 = await gravar(
    cm,
    orientacoes(),
    orientacao('interna', criados.orientacoes.restringida),
  );
  assert.equal(r2.status, 200, `CM restringe orientação: ${r2.status}`);
  ok('CM grava orientações pública, interna e pública→interna (v2) em P1: 200');

  // Documentos semeados no banco, com o conteúdo cifrado pela chave fictícia da pilha: o envio
  // pela API exige o Drive, que a pilha local não simula por inteiro.
  const chave = Buffer.from(
    sql(
      "select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.cifra.fixture-v1';",
    ),
    'base64',
  );
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'fixture-v1',
    chavesDeCifra: { 'fixture-v1': chave },
    chaveHmac: new Uint8Array(32),
  });
  const literal = (valor) => `'${valor.replaceAll("'", "''")}'`;
  const versao = async (doc, n, audiencia) => {
    const registro = randomUUID();
    const conteudo = await cifra.cifrar(
      JSON.stringify({
        nome_visivel: `Anexo ${audiencia} [TESTE].pdf`,
        drive_file_id: `arquivo-${n}`,
      }),
      {
        tabela: 'cadastro.documento_caso_versao',
        paciente_id: P1,
        registro_id: registro,
        versao: n,
        campo: 'conteudo',
        formato: 1,
      },
    );
    return `insert into cadastro.documento_caso_versao (id, documento_id, paciente_id, versao, versao_esperada,
  categoria, audiencia, estado, conteudo_cifrado, criado_por_usuario_id)
values ('${registro}', '${doc}', '${P1}', ${n}, ${n === 1 ? 'null' : n - 1}, 'Exame [TESTE]',
  '${audiencia}', 'disponivel', ${literal(JSON.stringify(conteudo))}::jsonb, '${pessoa(2)}');`;
  };
  const docs = {
    compartilhado: randomUUID(),
    interno: randomUUID(),
    restringido: randomUUID(),
  };
  const comandos = [
    ...Object.values(docs).map(
      (id) =>
        `insert into cadastro.documento_caso (id, paciente_id, criado_por_usuario_id) values ('${id}', '${P1}', '${pessoa(2)}');`,
    ),
    await versao(docs.compartilhado, 1, 'equipe_e_familia'),
    await versao(docs.interno, 1, 'equipe'),
    await versao(docs.restringido, 1, 'equipe_e_familia'),
    await versao(docs.restringido, 2, 'equipe'),
  ];
  sql(`begin;\n${comandos.join('\n')}\ncommit;`);
  criados.documentos = docs;
  const doCm = await ler(cm, documentos());
  assert.equal(doCm.status, 200, `CM lê documentos: ${doCm.status}`);
  assert.equal(doCm.json.dados.documentos.length, 3);
  ok(
    'documentos semeados em P1 (compartilhado, interno, compartilhado→interno v2); CM lê os 3: 200',
  );
  writeFileSync(estado, JSON.stringify(criados), { mode: 0o600 });
  console.log('ORIENTACOES_DOCUMENTOS_PREPARAR_OK');
  process.exit(0);
}

const criados = JSON.parse(readFileSync(estado, 'utf8'));
const cm = await entrarEquipe(2);
const a = await entrarFamilia(familiaA);
const negadas = (rota) =>
  contar(`auditoria.evento where acao='consultar_sessao_pedido' and rota='${rota}'
    and resultado='negado' and ator_usuario_id='${familiaA}'`);
const rpc = (acao, extra = '') =>
  contar(`auditoria.evento where acao='${acao}' and ator_usuario_id='${familiaA}' ${extra}`);

// Controles: a credencial dedicada vale e a equipe lê as duas rotas.
assert.equal((await chamar('auth', '/api/familiar/sessao', { headers: a })).status, 200);
ok('controle: sessão familiar dedicada de A vale na Edge auth: 200');
{
  const o = await ler(cm, orientacoes());
  const d = await ler(cm, documentos());
  assert.equal(o.status, 200);
  assert.equal(d.status, 200);
  assert.equal(o.json.dados.length, 3);
  assert.equal(d.json.dados.documentos.length, 3);
  assert.ok(d.json.dados.documentos.every((doc) => typeof doc.drive_file_id === 'string'));
  ok('controle: CM lê 3 orientações e 3 documentos em P1 (com o identificador do Drive): 200');
}

if (fase === 'antes') {
  for (const [nome, caminho, rota, acao] of [
    ['orientações', orientacoes(), 'GET /api/pacientes/~/orientacoes', 'api.ler_orientacoes'],
    ['documentos', documentos(), 'GET /api/pacientes/~/documentos', 'api.ler_documentos'],
  ]) {
    const [n0, r0] = [negadas(rota), rpc(acao)];
    const r = await ler(a, caminho);
    const [dn, dr] = [negadas(rota) - n0, rpc(acao) - r0];
    console.log(
      `obs família A lê ${nome} de P1: status=${r.status} delta_sessao_negada=${dn} delta_rpc=${dr}`,
    );
    assert.equal(r.status, 401);
    assert.ok(dn >= 1);
    assert.equal(dr, 0);
  }
  ok('antes: recusa na consulta de sessão, antes das RPCs, nas duas rotas');
  console.log('ORIENTACOES_DOCUMENTOS_ANTES_OK');
  process.exit(0);
}

// depois
{
  const r = await ler(a, orientacoes());
  assert.equal(r.status, 200, `família A lê orientações: ${r.status}`);
  assert.match(r.resposta.headers.get('cache-control') ?? '', /no-store/);
  const ids = new Set(r.json.dados.map((i) => i.orientacao_id));
  assert.ok(ids.has(criados.orientacoes.publica));
  assert.ok(!ids.has(criados.orientacoes.interna));
  assert.ok(!ids.has(criados.orientacoes.restringida), 'versão anterior pública não aparece');
  assert.ok(r.json.dados.every((i) => i.visibilidade === 'publica'));
  const vigentes = await ler(a, orientacoes(P1, '?apenas_vigentes=true'));
  assert.equal(vigentes.status, 200);
  ok(
    `família A lê orientações de P1: 200, itens=${r.json.dados.length}, publica=true, interna=false, restringida_v2=false; apenas_vigentes 200`,
  );
}
{
  const r = await ler(a, documentos());
  assert.equal(r.status, 200, `família A lê documentos: ${r.status}`);
  const docs = r.json.dados.documentos;
  const ids = new Set(docs.map((d) => d.documento_id));
  assert.ok(ids.has(criados.documentos.compartilhado));
  assert.ok(!ids.has(criados.documentos.interno));
  assert.ok(!ids.has(criados.documentos.restringido), 'versão anterior compartilhada não aparece');
  assert.ok(docs.every((d) => d.audiencia === 'equipe_e_familia'));
  // Projeção da família: sem a capacidade do Drive, sem autor interno, sem compartilhamento.
  const camposDaEquipe = ['drive_file_id', 'criado_por_usuario_id', 'compartilhamento'];
  assert.ok(docs.every((d) => camposDaEquipe.every((c) => !(c in d))));
  ok(
    `família A lê documentos de P1: 200, itens=${docs.length}, compartilhado=true, interno=false, restringido_v2=false, sem drive_file_id/autor/compartilhamento=true`,
  );
}
{
  const negadoDoc = (doc) =>
    rpc(
      'api.ler_documentos',
      `and tipo_objeto='documento' and objeto_id='${doc}' and resultado='negado'`,
    );
  const permitidoDoc = (doc) =>
    rpc(
      'api.ler_documentos',
      `and tipo_objeto='documento' and objeto_id='${doc}' and resultado='permitido'`,
    );
  for (const nome of ['interno', 'restringido']) {
    const doc = criados.documentos[nome];
    const n0 = negadoDoc(doc);
    const r = await ler(a, arquivo(doc));
    assert.equal(r.status, 403, `arquivo ${nome}: ${r.status}`);
    assert.equal(r.resposta.headers.get('content-disposition'), null);
    assert.equal(negadoDoc(doc) - n0, 1);
    ok(`família A pede o arquivo ${nome}: 403, sem bytes, negado auditado por documento`);
  }
  const doc = criados.documentos.compartilhado;
  const p0 = permitidoDoc(doc);
  const r = await ler(a, arquivo(doc));
  // A pilha não simula o download do Drive: a autorização passa (leitura por documento
  // permitida e auditada) e a entrega para em 503 sem bytes. Limite registrado no PR.
  assert.equal(r.status, 503, `arquivo compartilhado: ${r.status}`);
  assert.equal(r.resposta.headers.get('content-disposition'), null);
  assert.equal(permitidoDoc(doc) - p0, 1);
  ok(
    'família A pede o arquivo compartilhado: autorizado e auditado por documento; Drive ausente na pilha → 503, sem bytes',
  );
}
{
  const [o0, d0] = [
    contar(`cadastro.orientacao_versao where criado_por_usuario_id='${familiaA}'`),
    contar(`cadastro.documento_caso_versao where criado_por_usuario_id='${familiaA}'`),
  ];
  const o = await gravar(a, orientacoes(), orientacao('publica'));
  assert.equal(o.status, 401, `orientação pela família: ${o.status}`);
  const d = await gravar(a, documentos(), {
    documento_id: randomUUID(),
    versao_esperada: 0,
    metadado: { categoria: 'Exame [TESTE]', audiencia: 'equipe_e_familia', estado: 'disponivel' },
    conteudo: { nome_visivel: 'Anexo [TESTE].pdf', drive_file_id: 'arquivo-familia' },
  });
  assert.equal(d.status, 401, `documento pela família: ${d.status}`);
  assert.equal(contar(`cadastro.orientacao_versao where criado_por_usuario_id='${familiaA}'`), o0);
  assert.equal(
    contar(`cadastro.documento_caso_versao where criado_por_usuario_id='${familiaA}'`),
    d0,
  );
  ok('família A tenta gravar orientação e documento: 401 nas duas, nada gravado');
}
for (const [nome, caminho] of [
  ['orientações', orientacoes(P2)],
  ['documentos', documentos(P2)],
  ['arquivo', arquivo(criados.documentos.compartilhado, P2)],
]) {
  const r = await ler(a, caminho);
  assert.equal(r.status, 403, `A em P2 ${nome}: ${r.status}`);
  assert.equal(r.json?.dados, undefined);
}
ok('família A em P2 (outro caso): orientações, documentos e arquivo 403, sem dados');
const b = await entrarFamilia(familiaB);
assert.equal((await ler(b, orientacoes())).status, 403);
assert.equal((await ler(b, documentos())).status, 403);
assert.equal((await ler(b, arquivo(criados.documentos.compartilhado))).status, 403);
assert.equal((await ler(b, orientacoes(P2))).status, 200);
assert.equal((await ler(b, documentos(P2))).status, 200);
ok('família B (vínculo só com P2) em P1: 403 nas três; no próprio caso: 200');
{
  const o = await gravar(cm, orientacoes(), orientacao('publica'));
  assert.equal(o.status, 200);
  assert.equal((await ler(cm, arquivo(criados.documentos.interno))).status, 503);
  assert.equal((await ler(cm, orientacoes(P2))).status, 403);
  assert.equal((await ler(cm, documentos(P2))).status, 403);
  ok(
    'CM grava orientação (200); arquivo interno autorizado para a equipe (503 só pelo Drive); profissional sem vínculo com P2: 403 nas duas',
  );
}
{
  sql(`update identidade.sessao set revogada_em = clock_timestamp(), revogada_por_usuario_id = '${pessoa(1)}',
    motivo_revogacao_cifrado = '${ENVELOPE_FICTICIO}'
    where session_id = '${b['x-sessao']}' and revogada_em is null`);
  assert.equal((await ler(b, orientacoes(P2))).status, 401);
  assert.equal((await ler(b, documentos(P2))).status, 401);
  ok('sessão de B revogada pela administração: 401 nas duas');
  const b2 = await entrarFamilia(familiaB);
  assert.equal((await ler(b2, documentos(P2))).status, 200);
  sql(`update public.usuario set ativo = false where id = '${familiaB}'`);
  assert.equal((await ler(b2, orientacoes(P2))).status, 401);
  assert.equal((await ler(b2, documentos(P2))).status, 401);
  ok('conta de B desativada com sessão aberta: 401 nas duas');
}
sql(`update cadastro.acesso_paciente set revogada_em = clock_timestamp(),
  revogado_por_usuario_id = '${pessoa(1)}', motivo_revogacao_cifrado = '${ENVELOPE_FICTICIO}'
  where usuario_id = '${familiaA}' and paciente_id = '${P1}' and revogada_em is null`);
for (const caminho of [orientacoes(), documentos(), arquivo(criados.documentos.compartilhado)]) {
  const r = await ler(a, caminho);
  assert.equal(r.status, 401, `após revogação: ${r.status}`);
  assert.equal(r.json?.dados, undefined);
}
ok('vínculo de A revogado: orientações, documentos e arquivo 401, sem dados');
console.log('ORIENTACOES_DOCUMENTOS_DEPOIS_OK');
