import assert from 'node:assert/strict';
import { sucessoRespostaSchema } from '../../packages/contracts/src/comum.ts';
import { feedPortalFamiliaSchema } from '../../packages/contracts/src/portal-familia.ts';
import { paciente } from './clinico-casos.ts';
import { type Caso, type Lote, sessao } from './tipos.ts';

const caminho = (n: number) => `/api/familiar/pacientes/${paciente(n)}/portal`;
const leitura = (nome: string, n: number, esperado: number, caso = 1): Caso => ({
  nome,
  caminho: caminho(caso),
  pessoa: n,
  cabecalhos: { 'x-sessao': sessao(n) },
  esperado,
});
const corte = new Date(Date.now() - 1_000).toISOString();
const lerFeed = sucessoRespostaSchema(feedPortalFamiliaSchema);

// Usa a mesma fixture da matriz clínica: familiar com vínculo, revogado e sem concessão.
export const lote: Lote = {
  funcao: 'pacientes',
  modulo: 'netlify/functions/pacientes.ts',
  casos: {
    desligada: [leitura('portal desligado com vínculo', 6, 404)],
    vigente: [
      leitura('portal de outro paciente', 6, 403, 2),
      leitura('portal com vínculo revogado', 7, 403),
      leitura('portal sem concessão', 8, 403),
      leitura('portal com perfil da equipe', 1, 403),
      {
        ...leitura('marca de leitura da família', 6, 200),
        caminho: `${caminho(1)}?corte=${encodeURIComponent(corte)}`,
        metodo: 'POST',
        cabecalhos: { 'x-sessao': sessao(6), origin: process.env.FFCM_APP_ORIGIN ?? '' },
      },
    ],
  },
  provas: {
    async vigente(chamar) {
      const caso = leitura('portal da família com vínculo', 6, 200);
      const [node, edge] = await Promise.all([chamar(caso, 'node'), chamar(caso, 'edge')]);
      assert.equal(node.status, 200);
      assert.equal(edge.status, 200);
      const { corte: corteNode, ...dadosNode } = lerFeed.parse(await node.json()).dados;
      const { corte: corteEdge, ...dadosEdge } = lerFeed.parse(await edge.json()).dados;
      // Cada GET tira seu próprio corte no relógio do banco.
      assert.ok(Math.abs(Date.parse(corteNode) - Date.parse(corteEdge)) < 15_000);
      assert.equal(dadosNode.paciente_id, paciente(1));
      assert.deepEqual(dadosNode, dadosEdge);
      for (const header of [
        'cache-control',
        'content-type',
        'referrer-policy',
        'x-content-type-options',
      ])
        assert.equal(node.headers.get(header), edge.headers.get(header));
      assert.equal(node.headers.has('set-cookie'), false);
      assert.equal(edge.headers.has('set-cookie'), false);
      return 1;
    },
  },
};
