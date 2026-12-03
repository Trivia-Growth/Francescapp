import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { de, negativosDeIdentidade, outroPaciente, paciente } from './plano-comum.ts';
import { criarSessaoFicticia } from './sessao-ficticia.ts';
import { type ChamarCaso, type Lote, type Plataforma, sessao } from './tipos.ts';

const origem = process.env.FFCM_APP_ORIGIN ?? '';
const stub = new URL(process.env.FFCM_INTEGRACOES_STUB_URL ?? '');
assert.equal(stub.origin, 'http://127.0.0.1:55428');
const api = '/api/agenda/google';
const calendario = '/google-apis/calendar/v3/calendars/primary/events';
const periodo = { inicio: '2026-12-02T15:00:00Z', fim: '2026-12-02T16:00:00Z' };
const compromissos = `${api}/compromissos?${new URLSearchParams(periodo)}`;
const post = { origin: origem, 'content-type': 'application/json' };
const cabecalhos = ['cache-control', 'content-type', 'referrer-policy', 'x-content-type-options'];
const fluxo = 'ProvaEdgeAgendaGoogle1';

function revogarVinculo(revogado: boolean) {
  assert.equal(process.env.FFCM_TRAVA_DETIDA_PILHA, '1');
  const valores = revogado
    ? 'clock_timestamp(), concedido_por_usuario_id, motivo_concessao_cifrado'
    : 'null, null, null';
  const alterados = execFileSync(
    'docker',
    [
      'exec',
      'supabase_db_ffcmapp',
      'psql',
      '-X',
      '-qAt',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `update cadastro.acesso_paciente set
        (revogada_em, revogado_por_usuario_id, motivo_revogacao_cifrado) = (${valores})
        where id = '50000000-0000-4000-8000-000000000032'
        returning 1`,
    ],
    { encoding: 'utf8' },
  );
  assert.equal(alterados.trim(), '1');
}

async function provarFluxos(chamar: ChamarCaso) {
  const { cabecalhoCookie } = await criarSessaoFicticia(
    {
      supabaseUrl: process.env.FFCM_SUPABASE_URL ?? '',
      anon: process.env.FFCM_SUPABASE_ANON_KEY ?? '',
      segredoJwt: process.env.FFCM_PROVA_JWT_SECRET ?? '',
    },
    2,
    { fluxo },
  );
  const respostas: Record<string, unknown>[] = [];
  let pedidos = 0;

  for (const plataforma of ['edge', 'node'] as const satisfies readonly Plataforma[]) {
    const respostasDaPlataforma: Record<string, unknown> = {};
    respostas.push(respostasDaPlataforma);

    async function pedir(
      nome: string,
      caminho: string,
      esperado: number,
      corpo?: object,
      cookie = cabecalhoCookie,
    ) {
      const r = await chamar(
        {
          nome,
          caminho,
          esperado,
          metodo: corpo === undefined ? 'GET' : 'POST',
          corpo: corpo === undefined ? undefined : JSON.stringify(corpo),
          cabecalhos: { ...post, cookie, 'x-fluxo': fluxo, 'x-sessao': sessao(2) },
        },
        plataforma,
      );
      assert.equal(r.status, esperado, `${plataforma}/${nome}`);
      respostasDaPlataforma[nome] = cabecalhos.map((c) => r.headers.get(c));
      pedidos++;
      return r;
    }

    async function conectar() {
      const inicio = await pedir('conectar', `${api}/conectar`, 200, {});
      const cookie = inicio.headers.get('set-cookie') ?? '';
      assert.match(cookie, /;\s*Secure\b/i);
      assert.match(cookie, /;\s*HttpOnly\b/i);
      assert.match(cookie, /;\s*SameSite=Lax\b/i);
      const url = new URL((await inicio.json()).url);
      assert.equal(url.origin, stub.origin);
      assert.equal(url.pathname, '/google-contas/o/oauth2/v2/auth');
      const consentimento = await fetch(url, { redirect: 'manual' });
      assert.equal(consentimento.status, 302);
      const destino = new URL(consentimento.headers.get('location') ?? '');
      await consentimento.body?.cancel();
      assert.equal(`${destino.origin}${destino.pathname}`, `${origem}${api}/callback`);
      const caminho = destino.pathname + destino.search;
      const cookies = `${cabecalhoCookie}; ${cookie.split(';')[0]}`;
      const callback = await pedir('callback', caminho, 303, undefined, cookies);
      assert.equal(callback.headers.get('location'), `${origem}/?agenda=conectada`);
      assert.match(callback.headers.get('set-cookie') ?? '', /Max-Age=0/i);
      await pedir('replay callback', caminho, 503, undefined, cookies);
    }

    await fetch(new URL('/__chamadas', stub), { method: 'DELETE' });
    await conectar();
    const leitura = await pedir('renovar e ler', compromissos, 200);
    assert.deepEqual(await leitura.json(), { dados: [] });
    const operacao = { acao: 'criar', operacao_id: randomUUID(), ...periodo };
    const eventoId = operacao.operacao_id.replaceAll('-', '');
    const envio = await pedir('timeout após evento gravado', `${api}/operacoes`, 200, operacao);
    assert.deepEqual(await envio.json(), { estado: 'incerto' });
    const repeticao = await pedir('operação repetida', `${api}/operacoes`, 200, operacao);
    assert.deepEqual(await repeticao.json(), { estado: 'pendente' });
    const pendente = await pedir('pendência', `${api}/pendencia`, 200);
    assert.equal((await pendente.json()).operacao_id, operacao.operacao_id);
    const reconciliado = await pedir(
      'reconciliar por GET no provedor',
      `${api}/reconciliar`,
      200,
      {},
    );
    assert.deepEqual(await reconciliado.json(), { estado: 'confirmado' });
    const semPendencia = await pedir('pendência resolvida', `${api}/pendencia`, 200);
    assert.deepEqual(await semPendencia.json(), { estado: 'nenhuma' });

    const outro = await pedir('vínculo em outro caso', `${api}/vinculos`, 503, {
      evento_id: eventoId,
      paciente_id: outroPaciente,
    });
    assert.deepEqual(await outro.json(), { erro: 'servico_indisponivel' });
    const vinculado = await pedir('vínculo em caso autorizado', `${api}/vinculos`, 200, {
      evento_id: eventoId,
      paciente_id: paciente,
    });
    assert.deepEqual(await vinculado.json(), { estado: 'vinculado' });

    revogarVinculo(true);
    try {
      const revogado = await pedir('vínculo revogado', `${api}/vinculos`, 503, {
        evento_id: eventoId,
        paciente_id: paciente,
      });
      assert.deepEqual(await revogado.json(), { erro: 'servico_indisponivel' });
    } finally {
      revogarVinculo(false);
    }

    const chamadas: { metodo: string; caminho: string }[] = await (
      await fetch(new URL('/__chamadas', stub))
    ).json();
    assert.equal(chamadas.filter((c) => c.metodo === 'POST' && c.caminho === calendario).length, 1);
    assert.equal(
      chamadas.filter((c) => c.metodo === 'GET' && c.caminho === `${calendario}/${eventoId}`)
        .length,
      // O fluxo atual lê o evento antes de a RPC verificar o vínculo. Depois da
      // revogação há uma leitura, e a única escrita continua sendo o POST inicial.
      4,
    );
    // Troca sem replay e renovação efetiva com a credencial que o stub emitiu.
    assert.equal(chamadas.filter((c) => c.caminho === '/google-oauth/token').length, 7);

    await conectar();
    const conexao = await (await pedir('conexão', `${api}/conexao`, 200)).json();
    assert.equal(conexao.estado, 'conectado');
    const comando = { operacao_id: conexao.operacao_id, versao: conexao.versao };
    const desconectar = await pedir('desconectar', `${api}/desconectar`, 200, {
      ...comando,
      autorizacao: conexao.autorizacao,
    });
    assert.equal((await desconectar.json()).estado, 'desconectado');
    const recibo = await pedir(
      'recibo',
      `${api}/desconexao/recibo?operacao_id=${comando.operacao_id}`,
      200,
    );
    assert.equal((await recibo.json()).estado, 'desconectado');
    await pedir('cancelar desconexão', `${api}/desconexao/cancelar`, 200, comando);
  }

  assert.deepEqual(respostas[0], respostas[1]);
  return pedidos / 2;
}

export const lote: Lote = {
  funcao: 'agenda-google',
  modulo: 'netlify/functions/agenda-google.ts',
  casos: {
    vigente: [
      ...negativosDeIdentidade(`${api}/conexao`),
      de(6, 'perfil família sem identidade Google', `${api}/conexao`, 401),
      { nome: 'callback sem state', caminho: `${api}/callback`, esperado: 503 },
      { nome: 'leitura anônima', caminho: compromissos, esperado: 401 },
      {
        nome: 'consulta de vínculos sem corpo',
        caminho: `${api}/vinculos/consulta`,
        esperado: 422,
      },
      { nome: 'retirada de vínculo sem corpo', caminho: `${api}/vinculos/retirar`, esperado: 422 },
    ],
    revogada: [de(2, 'sessão revogada', `${api}/conexao`, 401)],
  },
  provas: { vigente: provarFluxos },
};
