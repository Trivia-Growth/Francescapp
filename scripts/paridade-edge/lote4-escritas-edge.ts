/** Lote 4 — escritas com a Edge PRIMEIRO e chaves distintas das da paridade (6.2).
 *
 * A paridade (`lote4-*.ts`) manda cada comando à Netlify e repete na Edge. Aqui é o contrário:
 * cada escrita nasce na Edge Function (reserva própria, chave própria), é repetida na própria
 * Edge (resposta perdida na plataforma nova) e depois na Netlify (volta por reversão de linha),
 * e o banco confere que existe exatamente um efeito. Inclui a criação positiva de concessão de
 * equipe. Imprime uma linha `ok`/`FALHA` por verificação; sai com 1 se alguma falhar.
 *
 * Uso: node --experimental-strip-types scripts/paridade-edge/lote4-escritas-edge.ts
 * (ambiente da pilha + interruptores; a Edge da vez é escolhida por LOTE4_FUNCAO_SERVIDA, que o
 * roteiro `lote4.sh` sobe antes de cada etapa). */

import {
  chamarEdge,
  chamarNetlify,
  chave,
  comando,
  id,
  type Resposta,
  reservarNaBarreira,
  valor,
} from './lote4-comum.ts';
import { pessoa, sessao } from './tipos.ts';

const etapa = process.argv[2] ?? '';
let falhas = 0;
const conferir = (nome: string, esperado: unknown, obtido: unknown) => {
  const ok = JSON.stringify(esperado) === JSON.stringify(obtido);
  if (!ok) falhas++;
  console.log(
    `${ok ? 'ok   ' : 'FALHA'} edge-primeiro/${etapa}/${nome}${ok ? '' : `: esperado ${JSON.stringify(esperado)}, obtido ${JSON.stringify(obtido)}`}`,
  );
};
const dados = (r: Resposta) => (r.corpo as { dados?: unknown }).dados ?? r.corpo;

/** Edge primeiro, repetição na Edge e na Netlify com a mesma chave: mesmo resultado, 200. */
async function tresVezes(funcao: string, caminho: string, corpo: unknown, nomeChave: string) {
  const pedido = { caminho, pessoa: 1, corpo, cabecalhos: comando(1, nomeChave) };
  const primeira = await chamarEdge(funcao, pedido);
  conferir('Edge primeiro: 200', 200, primeira.status);
  const repetidaEdge = await chamarEdge(funcao, pedido);
  conferir('repetida na Edge: mesmo resultado', dados(primeira), dados(repetidaEdge));
  const repetidaNetlify = await chamarNetlify(funcao, pedido);
  conferir('repetida na Netlify: mesmo resultado', dados(primeira), dados(repetidaNetlify));
  return primeira;
}

const motivo = 'Motivo fictício da prova Edge primeiro';
const pacienteEdge = () =>
  valor('select paciente_id from operacao.reserva_cadastro where id = $1', [id(11)]);

if (etapa === 'cadastro') {
  const geracao = await reservarNaBarreira(
    'cadastro',
    1,
    { reserva_id: id(11) },
    (caminho, corpo) => chamarEdge('pacientes', { caminho, pessoa: 1, corpo }),
  );
  await tresVezes(
    'pacientes',
    '/api/pacientes',
    {
      entrada: {
        nome: 'Paciente fictício Edge primeiro',
        nome_preferencia: 'Edge',
        data_nascimento: '2001-02-03',
        contatos: [{ tipo: 'email', valor: 'paciente.edge@example.test' }],
        situacao: 'entrada',
        responsavel_id: pessoa(1),
      },
      reserva_id: id(11),
      geracao_reserva: geracao,
    },
    'edge_cadastro',
  );
  const paciente = await pacienteEdge();
  conferir(
    'banco: um paciente',
    '1',
    await valor('select count(*) from cadastro.paciente where id = $1', [paciente]),
  );
}

if (etapa === 'contato') {
  const paciente = (await pacienteEdge()) ?? id(99);
  const geracao = await reservarNaBarreira('contato', 1, {
    reserva_id: id(15),
    paciente_id: paciente,
  });
  await tresVezes(
    'contato',
    `/api/pacientes/${paciente}/contatos`,
    {
      entrada: { tipo: 'email', valor: 'contato.edge@example.test' },
      reserva_id: id(15),
      geracao_reserva: geracao,
    },
    'edge_contato',
  );
  conferir(
    'banco: dois contatos (cadastro + 1)',
    '2',
    await valor('select count(*) from cadastro.contato_paciente where paciente_id = $1', [
      paciente,
    ]),
  );
}

if (etapa === 'conceder') {
  const paciente = (await pacienteEdge()) ?? id(99);
  const geracao = await reservarNaBarreira('acesso', 1, {
    acao: 'conceder',
    reserva_id: id(12),
    paciente_id: paciente,
  });
  await tresVezes(
    'acesso-paciente',
    `/api/pacientes/${paciente}/acessos`,
    {
      entrada: { acesso_id: id(13), usuario_id: pessoa(9), motivo },
      reserva_id: id(12),
      geracao_reserva: geracao,
    },
    'edge_concessao',
  );
  conferir(
    'banco: um acesso vigente',
    '1',
    await valor(
      'select count(*) from cadastro.acesso_paciente where id = $1 and revogada_em is null',
      [id(13)],
    ),
  );
}

if (etapa === 'revogar') {
  const paciente = (await pacienteEdge()) ?? id(99);
  const geracao = await reservarNaBarreira('acesso', 1, {
    acao: 'revogar',
    reserva_id: id(14),
    paciente_id: paciente,
    acesso_id: id(13),
    versao_esperada: 1,
  });
  await tresVezes(
    'acesso-paciente',
    `/api/pacientes/${paciente}/acessos/${id(13)}/revogar`,
    { entrada: { versao_esperada: 1, motivo }, reserva_id: id(14), geracao_reserva: geracao },
    'edge_revogacao',
  );
  conferir(
    'banco: acesso revogado',
    '1',
    await valor(
      'select count(*) from cadastro.acesso_paciente where id = $1 and revogada_em is not null',
      [id(13)],
    ),
  );
}

if (etapa === 'equipe') {
  const geracao = await reservarNaBarreira('equipe', 1, { reserva_id: id(16) });
  const criada = await tresVezes(
    'concessoes-equipe',
    '/api/admin/concessoes-equipe',
    {
      entrada: {
        email: `equipe.edge.${chave('x').slice(6, 14)}@example.test`,
        perfil: 'profissional',
        metodo: 'google_workspace',
        motivo,
      },
      reserva_id: id(16),
      geracao_reserva: geracao,
    },
    'edge_equipe',
  );
  const concessao = (dados(criada) as { id?: string }).id ?? '';
  conferir(
    'banco: uma concessão pendente',
    '1',
    await valor(
      "select count(*) from identidade.concessao_equipe where id = $1 and estado = 'pendente'",
      [concessao],
    ),
  );
  // Outro perfil não cria, nem na Edge.
  const negada = await chamarEdge('concessoes-equipe', {
    caminho: '/api/admin/concessoes-equipe',
    pessoa: 2,
    corpo: {
      entrada: {
        email: 'equipe.negada@example.test',
        perfil: 'profissional',
        metodo: 'google_workspace',
        motivo,
      },
      reserva_id: id(17),
      geracao_reserva: 1,
    },
    cabecalhos: { ...comando(2, 'edge_equipe_profissional'), 'x-sessao': sessao(2) },
  });
  conferir('profissional não cria na Edge', 403, negada.status);
}

process.exit(falhas === 0 ? 0 : 1);
