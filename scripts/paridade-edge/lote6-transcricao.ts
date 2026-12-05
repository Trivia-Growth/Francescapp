import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { de, inexistente, negativosDeIdentidade, outroPaciente, paciente } from './plano-comum.ts';
import type { ChamarCaso, Lote } from './tipos.ts';

const caminho = `/api/pacientes/${paciente}/transcricoes`;
const registro = (chave = randomUUID()) => ({
  metodo: 'POST',
  cabecalhos: {
    origin: process.env.FFCM_APP_ORIGIN ?? '',
    'content-type': 'application/json',
    'x-chave-idempotencia': chave,
  },
  corpo: JSON.stringify({ audio_base64: 'ZmljdGljaW8=', mime: 'audio/webm', duracao_segundos: 1 }),
});

async function provarRegistro(chamar: ChamarCaso) {
  for (const plataforma of ['edge', 'node'] as const) {
    const r = await chamar(de(2, 'registro com vínculo', caminho, 200, registro()), plataforma);
    assert.equal(r.status, 200, `${plataforma}/registrar`);
    const { dados } = await r.json();
    assert.equal(dados.transcricao, 'transcrição fictícia');
    const ouvir = await chamar(
      de(2, 'ouvir no próprio caso', `${caminho}/${dados.audio_id}`, 200),
      plataforma,
    );
    assert.equal(ouvir.status, 200, `${plataforma}/ouvir`);
    assert.equal((await ouvir.json()).dados.audio_base64, 'ZmljdGljaW8=');
    for (const negado of [
      de(
        2,
        'ouvir em outro caso',
        `/api/pacientes/${outroPaciente}/transcricoes/${dados.audio_id}`,
        403,
      ),
      de(6, 'família não ouve', `${caminho}/${dados.audio_id}`, 403),
    ]) {
      const invalido = await chamar(negado, plataforma);
      assert.equal(invalido.status, negado.esperado, `${plataforma}/${negado.nome}`);
      await invalido.body?.cancel();
    }
  }
  return 4;
}

export const lote: Lote = {
  funcao: 'transcricao',
  modulo: 'netlify/functions/transcricao.ts',
  casos: {
    vigente: [
      { nome: 'disponibilidade', caminho: '/api/transcricao/disponibilidade', esperado: 200 },
      ...negativosDeIdentidade(caminho, registro()),
      de(6, 'família no próprio caso', caminho, 403, registro()),
      de(
        2,
        'profissional de outro caso',
        `/api/pacientes/${outroPaciente}/transcricoes`,
        403,
        registro(),
      ),
      de(2, 'caso inexistente', `/api/pacientes/${inexistente}/transcricoes`, 403, registro()),
    ],
    falha: [de(2, 'provedor perde a resposta', caminho, 503, registro())],
    revogada: [de(2, 'vínculo revogado', caminho, 403, registro())],
  },
  provas: { vigente: provarRegistro },
};
