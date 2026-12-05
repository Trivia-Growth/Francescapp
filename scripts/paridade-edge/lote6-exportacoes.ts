import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { de, inexistente, negativosDeIdentidade, outroPaciente, paciente } from './plano-comum.ts';
import type { ChamarCaso, Lote } from './tipos.ts';

const caminho = `/api/pacientes/${paciente}/exportacoes`;
const escrita = (corpo: object) => ({
  metodo: 'POST',
  cabecalhos: {
    origin: process.env.FFCM_APP_ORIGIN ?? '',
    'content-type': 'application/json',
    'x-chave-idempotencia': randomUUID(),
  },
  corpo: JSON.stringify(corpo),
});

async function provarRepeticao(chamar: ChamarCaso) {
  const registro = de(
    2,
    'registrar exportação',
    caminho,
    200,
    escrita({
      finalidade: 'encerramento_uso',
      destinatario: 'Pessoa fictícia',
      proposito: 'Prova local',
    }),
  );
  // A primeira resposta é descartada. A repetição na outra plataforma usa a mesma chave.
  const original = await chamar(registro, 'edge');
  assert.equal(original.status, 200, registro.nome);
  await original.body?.cancel();
  const repetido = await chamar(registro, 'node');
  assert.equal(repetido.status, 200);
  const { dados } = await repetido.json();
  assert.equal(dados.exportacoes.length, 1);

  const entrega = de(
    2,
    'confirmar entrega',
    `${caminho}/entrega`,
    200,
    escrita({
      exportacao_id: dados.exportacoes[0].id,
      ato: 'entregue',
      observacao: 'Prova fictícia',
    }),
  );
  const primeira = await chamar(entrega, 'edge');
  assert.equal(primeira.status, 200);
  await primeira.body?.cancel();
  const replay = await chamar(entrega, 'node');
  assert.equal(replay.status, 200);
  const resultado = await replay.json();
  assert.deepEqual(
    resultado.dados.exportacoes.map((e: { entregas: { ato: string }[] }) =>
      e.entregas.map((r) => r.ato),
    ),
    [['entregue']],
  );
  return 2;
}

export const lote: Lote = {
  funcao: 'exportacoes',
  modulo: 'netlify/functions/exportacoes.ts',
  casos: {
    vigente: [
      ...negativosDeIdentidade(caminho),
      de(2, 'profissional com vínculo', caminho, 200),
      de(1, 'administrador', caminho, 200),
      de(6, 'perfil família com vínculo', caminho, 403),
      de(2, 'outro caso', `/api/pacientes/${outroPaciente}/exportacoes`, 403),
      de(2, 'caso inexistente', `/api/pacientes/${inexistente}/exportacoes`, 403),
    ],
    revogada: [de(2, 'vínculo revogado', caminho, 403)],
  },
  provas: { vigente: provarRepeticao },
};
