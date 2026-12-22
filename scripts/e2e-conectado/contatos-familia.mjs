// 2C-2 (jornada #59) · a família mantém os próprios contatos; a equipe vê e desfaz. Rodar por
// diario-familia.sh com FFCM_PROVA_FAMILIA=contatos-familia, contra a Edge `auth` e a agregadora
// `api` reais (Deno, cifra AES-GCM da pilha), o GoTrue e o PostgreSQL da pilha descartável.
// Dados fictícios ([TESTE]); a saída tem só status, booleanos e contagens.
//
// preparar: famílias A (P1) e B (P2); chaves do Portal e dos contatos ligadas.
// depois:   A inclui e corrige; replay e comando repetido com outro texto; B e o profissional sem
//           gestão recusados; a Administradora lê o histórico decifrado e desfaz a correção (o
//           contato volta ao envelope EXATO da inclusão) e depois a inclusão (achado 1 da revisão
//           do #371, agora com cifra real e nonce novo a cada cifragem); chave desligada fecha só
//           a família.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pessoa } from '../paridade-edge/tipos.ts';
import {
  criarFamilias,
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
assert.ok(['preparar', 'depois'].includes(fase ?? ''), 'fase: preparar|depois');
const contatos = (p = P1) => `/api/familiar/pacientes/${p}/contatos-familia`;
const alteracoes = (p = P1) => `/api/pacientes/${p}/contatos-familia/alteracoes`;
const chave = (valor) =>
  sql(`update identidade.configuracao_sistema set valor = '${valor}'::jsonb
where chave = 'ffcm.portal_familia.contatos_familia_ativa';`);
const envelope = (id) =>
  sql(`select valor_cifrado::text from cadastro.contato_paciente where id = '${id}';`);
const codigo = (r) => r.json?.erro?.codigo;

if (fase === 'preparar') {
  criarFamilias();
  sql(`insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
values (gen_random_uuid(), 'ffcm.portal_familia.ativo', 'true'::jsonb, 'booleano', 'Portal (fixture local)', 'servidor')
on conflict (chave) do update set valor = excluded.valor;`);
  chave('true');
  ok('famílias A e B; Portal e contatos da família ligados');
  process.exit(0);
}

const a = await entrarFamilia(familiaA);
const b = await entrarFamilia(familiaB);
const admin = await entrarEquipe(1);
const profissional = await entrarEquipe(2);

{
  const r = await ler(a, contatos());
  assert.equal(r.status, 200, `A consulta: ${r.status}`);
  assert.deepEqual(r.json.dados.contatos, [], 'A não vê contatos da equipe');
  ok('A consulta: 200, nenhum contato da equipe');
}

const primeiro = '(11) 91234-5678';
const segundo = '(11) 99876-5432';
const comando = randomUUID();
const incluir = {
  acao: 'incluir',
  contato: { tipo: 'telefone', valor: primeiro },
  comando_id: comando,
};
const incluido = await gravar(a, contatos(), incluir);
assert.equal(incluido.status, 200, `A inclui: ${incluido.status}`);
assert.equal(incluido.json.dados.contatos.length, 1);
const contato = incluido.json.dados.contatos[0];
assert.equal(contato.valor, primeiro);
assert.equal(contato.versao, 1);
const envelopeInclusao = envelope(contato.id);
assert.ok(envelopeInclusao.length > 0);
ok('A inclui o telefone: 200, versão 1, valor decifrado igual ao digitado');
{
  const r = await gravar(a, contatos(), incluir);
  assert.equal(r.status, 200, `replay: ${r.status}`);
  assert.equal(r.json.dados.contatos.length, 1, 'replay não duplica');
  const outroTexto = await gravar(a, contatos(), {
    ...incluir,
    contato: { tipo: 'telefone', valor: segundo },
  });
  assert.equal(outroTexto.status, 409);
  assert.equal(codigo(outroTexto), 'conflito_idempotencia');
  ok('replay do mesmo comando: 200 sem duplicar; mesmo comando com outro texto: 409');
}
const corrigido = await gravar(a, contatos(), {
  acao: 'corrigir',
  contato_id: contato.id,
  contato: { tipo: 'telefone', valor: segundo },
  versao_esperada: 1,
  comando_id: randomUUID(),
});
assert.equal(corrigido.status, 200, `A corrige: ${corrigido.status}`);
assert.equal(corrigido.json.dados.contatos[0].valor, segundo);
assert.equal(corrigido.json.dados.contatos[0].versao, 2);
assert.notEqual(envelope(contato.id), envelopeInclusao);
ok('A corrige: 200, versão 2');

{
  const proprio = await ler(b, contatos(P2));
  assert.equal(proprio.status, 200);
  assert.deepEqual(proprio.json.dados.contatos, [], 'B não vê o contato de A');
  const outroCaso = await ler(b, contatos(P1));
  assert.equal(outroCaso.status, 403, `B em P1: ${outroCaso.status}`);
  const corrigirAlheio = await gravar(b, contatos(P1), {
    acao: 'corrigir',
    contato_id: contato.id,
    contato: { tipo: 'telefone', valor: '(11) 90000-0000' },
    versao_esperada: 2,
    comando_id: randomUUID(),
  });
  assert.equal(corrigirAlheio.status, 403, `B corrige em P1: ${corrigirAlheio.status}`);
  const historicoFamilia = await ler(a, alteracoes());
  // A sessão dedicada da família não vale nas rotas da equipe: recusa antes da RPC.
  assert.ok(
    [401, 403].includes(historicoFamilia.status) && !historicoFamilia.json?.dados,
    `A no histórico da equipe: ${historicoFamilia.status}`,
  );
  const semGestao = await ler(profissional, alteracoes());
  assert.equal(semGestao.status, 403, `profissional sem gestão: ${semGestao.status}`);
  const naRotaDaFamilia = await ler(admin, contatos());
  assert.ok(
    [401, 403].includes(naRotaDaFamilia.status),
    `equipe na rota da família: ${naRotaDaFamilia.status}`,
  );
  ok(
    'B não vê nem corrige (P2 vazio, P1 403); família (401) e profissional sem gestão (403) fora do histórico',
  );
}

const historico = await ler(admin, alteracoes());
assert.equal(historico.status, 200, `Administradora lê o histórico: ${historico.status}`);
const [correcao, inclusao] = historico.json.dados.itens;
assert.equal(historico.json.dados.itens.length, 2);
assert.equal(correcao.tipo, 'correcao');
assert.equal(correcao.valor_anterior, primeiro);
assert.equal(correcao.valor_novo, segundo);
assert.equal(inclusao.tipo, 'inclusao');
assert.equal(inclusao.pode_desfazer, false, 'inclusão superada pela correção');
ok('Administradora lê o histórico decifrado: correção (antes e depois) e inclusão');

{
  const r = await gravar(admin, alteracoes(), {
    alteracao_id: correcao.id,
    comando_id: randomUUID(),
  });
  assert.equal(r.status, 200, `desfaz a correção: ${r.status}`);
  assert.equal(r.json.dados.itens[0].tipo, 'reversao');
  assert.equal(r.json.dados.itens[0].valor_novo, primeiro);
  assert.equal(
    envelope(contato.id),
    envelopeInclusao,
    'o contato volta ao envelope exato da inclusão',
  );
  const vigente = await ler(a, contatos());
  assert.equal(vigente.json.dados.contatos[0].valor, primeiro);
  assert.equal(vigente.json.dados.contatos[0].versao, 3);
  ok(
    'correção desfeita: 200; contato com o envelope exato da inclusão; A vê o valor anterior (versão 3)',
  );
}
{
  const depois = await ler(admin, alteracoes());
  const alvo = depois.json.dados.itens.find((item) => item.id === inclusao.id);
  assert.equal(alvo.pode_desfazer, true, 'a inclusão volta a poder ser desfeita');
  const r = await gravar(admin, alteracoes(), {
    alteracao_id: inclusao.id,
    comando_id: randomUUID(),
  });
  assert.equal(r.status, 200, `desfaz a inclusão: ${r.status}`);
  assert.equal(envelope(contato.id), '', 'contato retirado');
  const vigente = await ler(a, contatos());
  assert.deepEqual(vigente.json.dados.contatos, []);
  const deNovo = await gravar(admin, alteracoes(), {
    alteracao_id: inclusao.id,
    comando_id: randomUUID(),
  });
  assert.equal(deNovo.status, 409, `desfazer duas vezes: ${deNovo.status}`);
  ok('inclusão desfeita depois da correção desfeita: 200, contato retirado; repetir: 409');
}

chave('false');
try {
  const familia = await ler(a, contatos());
  assert.equal(familia.status, 404, `chave desligada, família: ${familia.status}`);
  const equipe = await ler(admin, alteracoes());
  assert.equal(equipe.status, 200, `chave desligada, equipe: ${equipe.status}`);
  assert.equal(equipe.json.dados.itens.length, 4);
  ok('chave do banco desligada: família 404; equipe continua com o histórico (4 itens)');
} finally {
  chave('true');
}
assert.equal(
  Number(
    sql(`select count(*) from auditoria.evento where acao like 'contato_familia.%'
and ator_usuario_id in ('${familiaA}', '${pessoa(1)}') and resultado = 'permitido';`),
  ) >= 4,
  true,
  'auditoria das gravações',
);
ok('auditoria das gravações registrada');
