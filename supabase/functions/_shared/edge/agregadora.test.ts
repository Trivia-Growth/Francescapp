import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  dominiosExclusivosDaApi,
  tabelaEncaminhamentoApi,
} from '../../../../netlify/functions/_shared/encaminhamento-api.ts';
import {
  caminhoRegistroTurno,
  caminhoUltimoTurnoCompartilhado,
} from '../../../../packages/contracts/src/registro-turno.ts';
import { dominiosDaApi } from '../../api/dominios.ts';
import { type AtenderDominio, criarAgregadora } from './agregadora.ts';
import { cabecalhoAssinaturaProxy } from './assinatura-proxy.ts';
import {
  fonteComSegredoProxy,
  origemFicticia,
  pedidoAssinado,
} from './assinatura-proxy.teste-apoio.ts';
import { casarCaminho } from './caminho-edge.ts';
import { type ContextoDeAtendimentoEdge, criarFuncaoEdge } from './funcao-edge.ts';
import { CABECALHO_VERSAO_MINIMA_FRONT, VERSAO_MINIMA_FRONT } from './versao-minima-front.ts';

/** A agregadora `api` (design E11) só pode mudar o destino do pedido: a borda, a assinatura por
 * regra e a composição de cada domínio continuam as mesmas. Aqui se prova o que é dela: que o
 * domínio só é importado depois da assinatura válida, uma vez por isolate, e que cada padrão
 * chega ao mesmo domínio que a função de domínio atenderia. */

const tabela = [
  { padrao: '/api/pacientes/resumo', funcao: 'pacientes' },
  { padrao: '/api/pacientes/:paciente_id/plano', funcao: 'plano' },
  { padrao: '/api/sessao', funcao: 'auth' },
  { padrao: '/api/fora', funcao: 'fora-da-agregadora' },
];
const base = 'https://projeto-ficticio.supabase.co/functions/v1/api';

function montar(atrasoMs = 0) {
  const cargas: string[] = [];
  const vistos: Array<{ url: string; assinatura: string | null; contexto: unknown }> = [];
  const dominio = (nome: string) => async (): Promise<AtenderDominio> => {
    cargas.push(nome);
    await new Promise((resolver) => setTimeout(resolver, atrasoMs));
    return async (request: Request, contexto: ContextoDeAtendimentoEdge) => {
      vistos.push({
        url: request.url,
        assinatura: request.headers.get(cabecalhoAssinaturaProxy),
        contexto: { padrao: contexto.padrao, parametros: { ...contexto.parametros } },
      });
      return Response.json({ dominio: nome });
    };
  };
  const agregadora = criarAgregadora({
    nome: 'api',
    tabela,
    dominios: { pacientes: dominio('pacientes'), plano: dominio('plano'), auth: dominio('auth') },
    fonte: fonteComSegredoProxy,
  });
  return { ...agregadora, cargas, vistos };
}

it('só serve os padrões da tabela cujo domínio está na agregadora, na ordem da tabela', () => {
  expect(montar().caminhos).toEqual([
    '/api/pacientes/resumo',
    '/api/pacientes/:paciente_id/plano',
    '/api/sessao',
  ]);
});

it('recusa sem importar nada: sem assinatura, com a chave da função de domínio e fora da agregadora', async () => {
  const { atender, cargas } = montar();
  const semAssinatura = await atender(new Request(`${base}/api/sessao`));
  // A chave da regra é derivada de função + padrão: a assinatura da função `auth` não vale na `api`.
  const chaveDoDominio = await atender(
    await pedidoAssinado(`${base}/api/sessao`, 'auth', '/api/sessao'),
  );
  const fora = await atender(await pedidoAssinado(`${base}/api/fora`, 'api', '/api/fora'));
  const outroPadrao = await atender(
    await pedidoAssinado(`${base}/api/sessao`, 'api', '/api/pacientes/resumo'),
  );
  for (const resposta of [semAssinatura, chaveDoDominio, fora, outroPadrao]) {
    expect(resposta.status).toBe(404);
    expect(resposta.headers.get(CABECALHO_VERSAO_MINIMA_FRONT)).toBe(String(VERSAO_MINIMA_FRONT));
    expect((await resposta.json()).erro.codigo).toBe('nao_encontrado');
  }
  expect(cargas).toEqual([]);
});

it('a chave da api não vale na função de domínio do mesmo padrão', async () => {
  let atendidos = 0;
  const auth = criarFuncaoEdge(
    {
      nome: 'auth',
      caminhos: ['/api/sessao'],
      atender: async () => {
        atendidos += 1;
        const cabecalhos = new Headers({
          Location: '/',
          'Cache-Control': 'no-store',
        });
        cabecalhos.append('Set-Cookie', 'teste=a; Path=/; HttpOnly');
        cabecalhos.append('Set-Cookie', 'outro=b; Path=/; HttpOnly');
        return new Response(null, { status: 303, headers: cabecalhos });
      },
    },
    fonteComSegredoProxy,
  );
  const url = 'https://projeto-ficticio.supabase.co/functions/v1/auth/api/sessao';
  const negada = await auth(await pedidoAssinado(url, 'api', '/api/sessao'));
  expect(negada.status).toBe(404);
  expect(atendidos).toBe(0);
  const permitida = await auth(await pedidoAssinado(url, 'auth', '/api/sessao'));
  expect(permitida.status).toBe(303);
  expect(permitida.headers.get('Location')).toBe('/');
  expect(permitida.headers.get('Cache-Control')).toBe('no-store');
  expect(permitida.headers.getSetCookie()).toEqual([
    'teste=a; Path=/; HttpOnly',
    'outro=b; Path=/; HttpOnly',
  ]);
  for (const resposta of [negada, permitida])
    expect(resposta.headers.get(CABECALHO_VERSAO_MINIMA_FRONT)).toBe(String(VERSAO_MINIMA_FRONT));
});

it('importa só o domínio do padrão, uma vez, mesmo com pedidos simultâneos', async () => {
  const { atender, cargas, vistos } = montar(20);
  const url = `${base}/api/pacientes/p-1/plano?versao=2`;
  const respostas = await Promise.all(
    Array.from({ length: 5 }, async () =>
      atender(await pedidoAssinado(url, 'api', '/api/pacientes/:paciente_id/plano')),
    ),
  );
  for (const resposta of respostas) {
    expect(resposta.headers.get(CABECALHO_VERSAO_MINIMA_FRONT)).toBe(String(VERSAO_MINIMA_FRONT));
    expect(await resposta.json()).toEqual({ dominio: 'plano' });
  }
  expect(cargas).toEqual(['plano']);
  // O domínio recebe o caminho `/api/*` na origem pública, sem a assinatura do rewrite.
  expect(vistos[0]).toEqual({
    url: `${origemFicticia}/api/pacientes/p-1/plano?versao=2`,
    assinatura: null,
    contexto: {
      padrao: '/api/pacientes/:paciente_id/plano',
      parametros: { paciente_id: 'p-1' },
    },
  });

  await atender(await pedidoAssinado(`${base}/api/sessao`, 'api', '/api/sessao'));
  expect(cargas).toEqual(['plano', 'auth']);
});

it('falha ao importar responde o erro público e o pedido seguinte tenta de novo', async () => {
  let tentativas = 0;
  const { atender } = criarAgregadora({
    nome: 'api',
    tabela,
    dominios: {
      auth: async () => {
        tentativas += 1;
        if (tentativas === 1) throw new Error('módulo indisponível');
        return async () => Response.json({ ok: true });
      },
    },
    fonte: fonteComSegredoProxy,
  });
  const pedido = () => pedidoAssinado(`${base}/api/sessao`, 'api', '/api/sessao');
  const primeira = await atender(await pedido());
  expect(primeira.status).toBe(503);
  expect(JSON.stringify(await primeira.json())).not.toContain('módulo indisponível');
  expect((await atender(await pedido())).status).toBe(200);
  expect(tentativas).toBe(2);
});

it('registro do turno e escala chegam cada um ao seu domínio, na precedência da Netlify', () => {
  const daApi = tabelaEncaminhamentoApi.filter((rota) => Object.hasOwn(dominiosDaApi, rota.funcao));
  const destino = (caminho: string) => {
    const padrao = casarCaminho(
      daApi.map((rota) => rota.padrao),
      caminho,
    )?.padrao;
    return [padrao, daApi.find((rota) => rota.padrao === padrao)?.funcao];
  };
  expect(destino('/api/pacientes/p-1/turnos/t-1/registro')).toEqual([
    '/api/pacientes/:paciente_id/turnos/:turno_id/registro',
    'pacientes',
  ]);
  expect(destino('/api/pacientes/p-1/turnos/escala/e-1')).toEqual([
    '/api/pacientes/:paciente_id/turnos/escala/:escala_id',
    'turnos',
  ]);
  // O único caminho que casa os dois segue a ordem da tabela, como a regra da Netlify.
  expect(destino('/api/pacientes/p-1/turnos/escala/registro')).toEqual([
    '/api/pacientes/:paciente_id/turnos/:turno_id/registro',
    'pacientes',
  ]);
});

it.each([caminhoRegistroTurno, caminhoUltimoTurnoCompartilhado])(
  'a agregadora entrega %s ao handler de registro do turno',
  async (padrao) => {
    const { atender } = criarAgregadora({
      nome: 'api',
      tabela: tabelaEncaminhamentoApi,
      dominios: dominiosDaApi,
      fonte: fonteComSegredoProxy,
    });
    const caminho = padrao.replace(/:[a-z_]+/g, 'id-invalido');
    const resposta = await atender(await pedidoAssinado(`${base}${caminho}`, 'api', padrao));
    // A rota de registro rejeita os parâmetros antes da autenticação e de qualquer consulta.
    expect(resposta.status).toBe(422);
    expect((await resposta.json()).erro.codigo).toBe('entrada_invalida');
  },
  // O primeiro pedido também carrega e transforma o grafo real do domínio de pacientes.
  20_000,
);

it('cobre toda função de domínio publicada, e cada padrão chega ao domínio que o atende hoje', () => {
  const publicadas = readdirSync(new URL('../../', import.meta.url), { withFileTypes: true })
    // `avisos-aparelho-envio` não atende caminho de `/api`: é chamada pelo pg_net (item 36).
    .filter(
      (entrada) =>
        entrada.isDirectory() &&
        !['_shared', 'api', 'avisos-aparelho-envio'].includes(entrada.name),
    )
    .map((entrada) => entrada.name)
    .sort();
  // Função de domínio nova entra na agregadora, ou a falta dela é decisão explícita aqui.
  expect(Object.keys(dominiosDaApi).sort()).toEqual(
    [...publicadas, ...dominiosExclusivosDaApi].sort(),
  );

  const daApi = tabelaEncaminhamentoApi.filter((rota) => Object.hasOwn(dominiosDaApi, rota.funcao));
  const padroesDaApi = daApi.map((rota) => rota.padrao);
  for (const funcao of Object.keys(dominiosDaApi))
    expect(
      daApi.some((rota) => rota.funcao === funcao),
      `${funcao} sem caminho na tabela`,
    ).toBe(true);
  for (const rota of daApi) {
    // Um caminho concreto do padrão: na agregadora, todos os padrões competem; na função de
    // domínio, só os dela. O padrão vencedor precisa ser o mesmo (e a chave assinada, também).
    const caminho = rota.padrao.replace(/:[a-z_]+/g, 'valor-ficticio');
    const doDominio = tabelaEncaminhamentoApi
      .filter((outra) => outra.funcao === rota.funcao)
      .map((outra) => outra.padrao);
    const naApi = casarCaminho(padroesDaApi, caminho)?.padrao;
    expect(naApi, caminho).toBe(casarCaminho(doDominio, caminho)?.padrao);
    expect(daApi.find((outra) => outra.padrao === naApi)?.funcao, caminho).toBe(rota.funcao);
  }
  // Padrões de domínios diferentes que podem casar o mesmo caminho (ex.: `escala` como
  // `:turno_id`): o que vem antes na tabela precisa ser o mais específico em cada segmento.
  const segmentos = (padrao: string) => padrao.split('/');
  // A escala vence o `:turno_id` (turno-execucao-encaminhamento.test.ts, lote 8).
  const cruzadasDecididas = [
    [
      '/api/pacientes/:paciente_id/turnos/escala/:escala_id',
      '/api/pacientes/:paciente_id/turnos/:turno_id/ficha-plantao',
    ],
    // #183: o registro do turno (pacientes) vem antes da escala na tabela, que é a ordem das
    // regras da Netlify em produção. Só `turnos/escala/registro` casa os dois, e nenhum dos
    // dois aceita esse caminho (turno e escala são UUID): a precedência não muda resposta.
    [
      '/api/pacientes/:paciente_id/turnos/:turno_id/registro',
      '/api/pacientes/:paciente_id/turnos/escala/:escala_id',
    ],
  ];
  for (const [i, antes] of daApi.entries())
    for (const depois of daApi.slice(i + 1)) {
      if (antes.funcao === depois.funcao) continue;
      const [a, b] = [segmentos(antes.padrao), segmentos(depois.padrao)];
      if (a.length !== b.length) continue;
      const unificam = a.every((s, k) => s === b[k] || s.startsWith(':') || b[k]?.startsWith(':'));
      if (!unificam) continue;
      const maisGeral = a.some((s, k) => s.startsWith(':') && !b[k]?.startsWith(':'));
      const maisEspecifico = a.some((s, k) => !s.startsWith(':') && b[k]?.startsWith(':'));
      expect(maisGeral && !maisEspecifico, `${antes.padrao} sombreia ${depois.padrao}`).toBe(false);
      // Sobreposição cruzada é decisão de precedência registrada, não acaso de ordem.
      if (maisGeral)
        expect(cruzadasDecididas, `${antes.padrao} × ${depois.padrao}`).toContainEqual([
          antes.padrao,
          depois.padrao,
        ]);
    }
});
