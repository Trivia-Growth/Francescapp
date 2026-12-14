import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { it } from 'vitest';
import {
  armarSondaDiario,
  inspecionarDiario,
  lerDiario,
} from './cadastro-relato-portal-diario.mjs';

const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const origem = 'http://localhost:55466';
const caso = id(1);
const credencial = { sid: id(2), fluxo: 'A'.repeat(22) };
const atividade = '[TESTE] Compartilhada';
const atividadeInterna = '[TESTE] Interna';
const entrada = {
  versao_esperada: 0,
  tipo: 'evolucao_profissional',
  estado: 'publicado',
  audiencia: 'equipe_e_familia',
  origem_conteudo: 'texto',
  atencao: false,
  retorno_solicitado: false,
  conteudo: { data: '2026-11-05', area: '[TESTE] Área', atividade },
};
const { versao_esperada: _versao, ...dadosDaEntrada } = entrada;
const registro = {
  ...dadosDaEntrada,
  autor_usuario_id: id(3),
  versao: 1,
  registro_id: id(4),
  diario_registro_id: id(5),
  criado_em: '2026-11-05T12:00:00Z',
  consultas: 0,
  responde_registro_id: null,
  tarefa_id: null,
};
const privado = {
  ...registro,
  audiencia: 'equipe',
  registro_id: id(6),
  diario_registro_id: id(7),
  conteudo: { ...entrada.conteudo, atividade: atividadeInterna },
};
const pagina = new EventEmitter();
function observar(metodo, dados, { status = 200, corpo = entrada, enviarPedido = true } = {}) {
  const encerrar = armarSondaDiario(pagina, metodo, origem, caso);
  const request = {
    url: () => `${origem}/api/pacientes/${caso}/diario`,
    method: () => metodo,
    headers: () => ({ origin: origem, 'x-sessao': credencial.sid, 'x-fluxo': credencial.fluxo }),
    postDataJSON: () => corpo,
  };
  if (enviarPedido) pagina.emit('request', request);
  pagina.emit('response', {
    request: () => request,
    status: () => status,
    headers: () => ({ 'cache-control': 'private, no-store' }),
    json: async () => ({ dados, request_id: id(8) }),
  });
  return encerrar();
}

it('distingue publicação, leitura, recusa e ambiguidade sem emitir conteúdo', async () => {
  const { referencia: permitido, observacao: post } = await lerDiario(
    observar('POST', registro),
    credencial,
    { audiencia: 'equipe_e_familia', atividade },
  );
  assert.ok(post.pedido_publicacao_nova && post.publicado_confere && post.origem_confere);
  const { referencia: interno, observacao: postInterno } = await lerDiario(
    observar('POST', privado, {
      corpo: { ...entrada, audiencia: 'equipe', conteudo: privado.conteudo },
    }),
    credencial,
    { audiencia: 'equipe', atividade: atividadeInterna },
  );
  assert.ok(postInterno.pedido_publicacao_nova && postInterno.publicado_confere);
  assert.notEqual(permitido.diario, interno.diario);
  const esperado = { permitido, interno, atividade, atividadeInterna };
  const { observacao: get } = await lerDiario(observar('GET', [registro]), credencial, esperado);
  assert.ok(get.sessao_confere && get.fluxo_confere && get.no_store && get.permitido_no_retorno);
  assert.ok(get.interno_ausente_no_retorno);
  const { observacao: vazou } = await lerDiario(observar('GET', [privado]), credencial, esperado);
  assert.equal(vazou.permitido_no_retorno, false);
  assert.equal(vazou.interno_ausente_no_retorno, false);
  const { observacao: semPedido } = await lerDiario(
    observar('GET', [registro], { enviarPedido: false }),
    credencial,
    esperado,
  );
  assert.deepEqual(semPedido, { pedido: false, tentativa_anterior_recusada: false });
  const { observacao: negada } = await lerDiario(
    observar('GET', [], { status: 403 }),
    credencial,
    esperado,
  );
  assert.equal(negada.status, 403);
  assert.equal(negada.permitido_no_retorno, undefined);
  assert.equal(pagina.listenerCount('request') + pagina.listenerCount('response'), 0);

  const dom = await inspecionarDiario(
    {
      evaluate: async () => true,
      getByRole: () => ({ isVisible: async () => true }),
      getByText: (texto) => ({ count: async () => (texto === atividade ? 2 : 0) }),
      locator: (seletor) =>
        seletor.includes(permitido.diario)
          ? {
              getByRole: () => ({ and: () => ({ isVisible: async () => true }) }),
              getByText: () => ({}),
            }
          : { count: async () => 0 },
    },
    esperado,
  );
  assert.ok(dom.diario_montado && dom.permitido_no_artigo && dom.interno_ausente_no_dom);
  assert.ok(dom.seletor_ambiguo);
  const testeSeguro = JSON.stringify({ post, postInterno, get, vazou, semPedido, negada, dom });
  for (const segredo of [
    id(2),
    id(4),
    id(5),
    id(6),
    id(7),
    credencial.fluxo,
    atividade,
    atividadeInterna,
  ]) {
    assert.ok(!testeSeguro.includes(segredo));
  }
});
