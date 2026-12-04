/** Prova 7.2 do lote 5: a cifra de campo e o AAD continuam funcionando no isolate.
 *
 * Conteúdo gravado pela rota ANTIGA (módulo Netlify, Node) é lido pela Edge Function (Deno) e
 * decifra igual; o gravado pela Edge é lido pela antiga. Negativo: o envelope de um paciente
 * copiado (por SQL direto) para a versão de outro não decifra na Edge — o AAD prende o texto
 * ao paciente, à tabela e à versão. Conferido também que o banco guarda só o envelope.
 *
 * Uso (pilha local, fixture clinico, Edge da função servida em FFCM_PROVA_EDGE_BASE):
 *   node --experimental-transform-types scripts/paridade-edge/clinico-cifra.ts <saude|contexto-cuidado>
 * Com `<função> medir`, compara a primeira leitura e cinco leituras seguintes no processo de
 * cada runtime e verifica a recusa do mesmo pedido autenticado sem assinatura do proxy.
 * Ambiente: o de `pilha-edge-local.sh ambiente`, mais o interruptor da função nos dois lados. */

import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createServerClient } from '@supabase/ssr';
import { assinarCaminhoLocal, funcaoPublicada } from './assinatura-local.ts';
import { paciente } from './clinico-casos.ts';
import { pessoa, sessao } from './tipos.ts';

type Dominio = Readonly<{
  tabela: string;
  campo: string;
  campoResposta: string;
  conteudo: (marca: string) => unknown;
}>;
const dominios: Record<string, Dominio> = {
  saude: {
    tabela: 'cadastro.saude_versao',
    campo: 'registros',
    campoResposta: 'registros',
    conteudo: (marca) => [
      {
        id: 'r1',
        tipo: 'historico',
        descricao: `Registro fictício ${marca}`,
        origem: 'Equipe fictícia',
        natureza: 'profissional',
        data: '2026-11-30',
        situacao: 'confirmado',
      },
    ],
  },
  'contexto-cuidado': {
    tabela: 'cadastro.contexto_cuidado_versao',
    campo: 'elementos',
    campoResposta: 'conteudo',
    conteudo: (marca) => [
      { id: 'e1', categoria: 'rotina', descricao: `Rotina fictícia ${marca}`, objetivos: [] },
    ],
  },
};

type Resposta = {
  dados?: ({ versao?: number } & Record<string, unknown>) | null;
  erro?: { codigo?: string };
};

const funcao = process.argv[2] ?? '';
const dominio = dominios[funcao];
const modo = process.argv[3];
const env = (nome: string) => {
  const valor = process.env[nome];
  if (!valor) throw new Error(`${nome} é obrigatória.`);
  return valor;
};
if (!/^[a-z]+(?:-[a-z]+)*$/.test(funcao) || (!dominio && !modo)) {
  console.error(
    `Uso: clinico-cifra.ts <${Object.keys(dominios).join('|')}> ou <função> medir|audiencia`,
  );
  process.exit(2);
}
const supabaseUrl = env('FFCM_SUPABASE_URL');
const anon = env('FFCM_SUPABASE_ANON_KEY');
const edgeBase = env('FFCM_PROVA_EDGE_BASE');
const origem = env('FFCM_APP_ORIGIN');
for (const local of [supabaseUrl, edgeBase])
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(local)) {
    console.error('A prova só roda contra a pilha local.');
    process.exit(2);
  }

const b64 = (valor: Buffer | string) => Buffer.from(valor).toString('base64url');
const jws = (carga: Record<string, unknown>, segredo: string) => {
  const corpo = `${b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${b64(JSON.stringify(carga))}`;
  return `${corpo}.${b64(createHmac('sha256', segredo).update(corpo).digest())}`;
};
async function cookieDaPessoa(n: number): Promise<string> {
  const agora = Math.floor(Date.now() / 1000);
  const token = jws(
    {
      aud: 'authenticated',
      role: 'authenticated',
      iss: `${supabaseUrl}/auth/v1`,
      sub: pessoa(n),
      session_id: sessao(n),
      email: `pessoa-ficticia-${n}@example.test`,
      aal: 'aal1',
      amr: [{ method: 'oauth', timestamp: agora - 60 }],
      iat: agora - 60,
      exp: agora + 600,
    },
    env('FFCM_PROVA_JWT_SECRET'),
  );
  const gravados = new Map<string, string>();
  const cliente = createServerClient(supabaseUrl, anon, {
    cookies: {
      getAll: () => [],
      setAll: (cookies) => {
        for (const { name, value } of cookies) gravados.set(name, value);
      },
    },
  });
  const { error } = await cliente.auth.setSession({ access_token: token, refresh_token: 'x' });
  if (error) throw new Error('Sessão fictícia recusada pelo Auth local.');
  return [...gravados].map(([nome, valor]) => `${nome}=${valor}`).join('; ');
}

const { default: antiga } = (await import(`../../netlify/functions/${funcao}.ts`)) as {
  default: (request: Request) => Promise<Response>;
};
const assinaturaMestra = env('FFCM_PROXY_ASSINATURA_MESTRA');
// Por padrão o administrador U1: ele alcança P2 sem vínculo individual (regra do dono); o
// profissional U2 só tem vínculo em P1 e seria recusado em P2.
const cookies = new Map([[1, await cookieDaPessoa(1)]]);

async function chamar(
  lado: 'antiga' | 'edge',
  p: string,
  metodo: string,
  corpo?: unknown,
  opcoes: { assinar?: boolean; pessoa?: number } = {},
) {
  const caminho = `/api/pacientes/${p}/${funcao}`;
  const n = opcoes.pessoa ?? 1;
  const cookie = cookies.get(n) ?? (await cookieDaPessoa(n));
  cookies.set(n, cookie);
  const cabecalhos: Record<string, string> = { cookie, 'x-sessao': sessao(n) };
  if (corpo !== undefined)
    Object.assign(cabecalhos, {
      'content-type': 'application/json',
      origin: origem,
      'x-chave-idempotencia': randomUUID(),
    });
  const init = { method: metodo, headers: cabecalhos, body: corpo && JSON.stringify(corpo) };
  const assinatura =
    opcoes.assinar === false
      ? null
      : await assinarCaminhoLocal(funcao, new URL(`${origem}${caminho}`), assinaturaMestra);
  const resposta =
    lado === 'antiga'
      ? await antiga(new Request(`${origem}${caminho}`, init))
      : await fetch(`${edgeBase}/${funcaoPublicada(funcao)}${caminho}`, {
          ...init,
          headers: assinatura ? { ...cabecalhos, 'x-nf-sign': assinatura } : cabecalhos,
        });
  return { status: resposta.status, json: (await resposta.json()) as Resposta };
}

if (modo === 'medir') {
  const caminho = paciente(1);
  const medida = async (lado: 'antiga' | 'edge') => {
    const inicio = performance.now();
    const { status } = await chamar(lado, caminho, 'GET');
    return { status, ms: Math.round(performance.now() - inicio) };
  };
  const medidasAntiga = [];
  const medidasEdge = [];
  for (let n = 0; n < 6; n++) {
    medidasAntiga.push(await medida('antiga'));
    medidasEdge.push(await medida('edge'));
  }
  const direta = await chamar('edge', caminho, 'GET', undefined, { assinar: false });
  const recusou = direta.status === 404 && direta.json.erro?.codigo === 'nao_encontrado';
  console.log(
    JSON.stringify({
      funcao,
      primeira_e_quentas: { antiga: medidasAntiga, edge: medidasEdge },
      direta: direta.status,
    }),
  );
  process.exit(
    recusou && [...medidasAntiga, ...medidasEdge].every(({ status }) => status === 200) ? 0 : 1,
  );
}

if (modo === 'audiencia') {
  const p = paciente(1);
  const marcadores = ['Evolução fictícia privada', 'Evolução fictícia compartilhada'] as const;
  if (funcao === 'diario') {
    for (const [i, marcador] of marcadores.entries()) {
      const gravacao = await chamar('antiga', p, 'POST', {
        versao_esperada: 0,
        tipo: 'evolucao_profissional',
        estado: 'publicado',
        audiencia: i === 0 ? 'equipe' : 'equipe_e_familia',
        atencao: false,
        retorno_solicitado: false,
        origem_conteudo: 'texto',
        conteudo: {
          data: '2026-11-30',
          area: marcador,
          atividade: marcador,
          observacoesCompartilhaveis: marcador,
        },
      });
      assert.equal(gravacao.status, 200, 'A rota antiga deve publicar cada evolução fictícia.');
    }
  }
  for (const lado of ['antiga', 'edge'] as const) {
    for (const n of [2, 6, 7, 8]) {
      const resposta = await chamar(lado, p, 'GET', undefined, { pessoa: n });
      assert.equal(resposta.status, n <= 6 ? 200 : 403, `${lado} papel ${n}: status`);
      const dados = JSON.stringify(resposta.json.dados ?? null);
      assert.equal(dados.includes(marcadores[0]), n === 2, `${lado} papel ${n}: privada`);
      assert.equal(dados.includes(marcadores[1]), n <= 6, `${lado} papel ${n}: compartilhada`);
    }
  }
  console.log(JSON.stringify({ prova: `audiencia-${funcao}`, casos: 8, falhas: [] }));
  process.exit(0);
}

if (!dominio) throw new Error('Domínio sem prova de cifra.');

const sql = (consulta: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_ffcmapp',
      'psql',
      '-X',
      '-q',
      '-At',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: consulta, encoding: 'utf8' },
  ).trim();

const P2 = paciente(2);
const P1 = paciente(1);
const falhas: string[] = [];
const registro: Record<string, unknown> = {};
const conferir = (nome: string, ok: boolean, visto: unknown) => {
  registro[nome] = visto;
  if (!ok) falhas.push(nome);
};
const versaoAtual = () =>
  Number(sql(`select coalesce(max(versao),0) from ${dominio.tabela} where paciente_id='${P2}'`));

// 1. Gravado pela rota antiga, lido pela Edge.
const marcaA = `A-${randomUUID().slice(0, 8)}`;
const v0 = versaoAtual();
const gravouAntiga = await chamar('antiga', P2, 'PATCH', {
  versao_esperada: v0,
  [dominio.campo]: dominio.conteudo(marcaA),
});
const lidoEdge = await chamar('edge', P2, 'GET');
conferir(
  'antiga_grava_edge_le_igual',
  gravouAntiga.status === 200 &&
    lidoEdge.status === 200 &&
    lidoEdge.json.dados?.versao === v0 + 1 &&
    JSON.stringify(lidoEdge.json.dados?.[dominio.campoResposta]) ===
      JSON.stringify(dominio.conteudo(marcaA)),
  { gravou: gravouAntiga.status, leu: lidoEdge.status, versao: lidoEdge.json.dados?.versao },
);

// 2. Gravado pela Edge, lido pela rota antiga.
const marcaB = `B-${randomUUID().slice(0, 8)}`;
const gravouEdge = await chamar('edge', P2, 'PATCH', {
  versao_esperada: v0 + 1,
  [dominio.campo]: dominio.conteudo(marcaB),
});
const lidoAntiga = await chamar('antiga', P2, 'GET');
conferir(
  'edge_grava_antiga_le_igual',
  gravouEdge.status === 200 &&
    lidoAntiga.status === 200 &&
    lidoAntiga.json.dados?.versao === v0 + 2 &&
    JSON.stringify(lidoAntiga.json.dados?.[dominio.campoResposta]) ===
      JSON.stringify(dominio.conteudo(marcaB)),
  { gravou: gravouEdge.status, leu: lidoAntiga.status, versao: lidoAntiga.json.dados?.versao },
);

// 3. O banco guarda envelope, nunca o texto.
const guardado = sql(
  `select conteudo_cifrado::text from ${dominio.tabela} where paciente_id='${P2}' order by versao desc limit 1`,
);
conferir(
  'banco_guarda_so_envelope',
  guardado.includes('"ciphertext"') && !guardado.includes(marcaB) && !guardado.includes(marcaA),
  { key_id: JSON.parse(guardado || '{}').key_id },
);

// 4. Negativo de AAD: o envelope de P2 copiado para a versão 1 de P1 não decifra na Edge.
// Controle: antes da troca, P1 lê 200 nos dois lados com o mesmo ator e a mesma conexão; o 503
// seguinte só pode vir do envelope trocado, não de sessão, permissão ou banco.
const controleEdge = await chamar('edge', P1, 'GET');
const controleAntiga = await chamar('antiga', P1, 'GET');
conferir(
  'aad_controle_p1_le_antes_da_troca',
  controleEdge.status === 200 && controleAntiga.status === 200,
  {
    edge: controleEdge.status,
    antiga: controleAntiga.status,
  },
);
sql(
  `set session_replication_role = replica;
   delete from ${dominio.tabela} where paciente_id='${P1}';
   insert into ${dominio.tabela} (id, paciente_id, versao, conteudo_cifrado, criado_por_usuario_id)
   select gen_random_uuid(), '${P1}', 1, conteudo_cifrado, criado_por_usuario_id from ${dominio.tabela}
    where paciente_id='${P2}' and versao=1;`,
);
const trocado = await chamar('edge', P1, 'GET');
const trocadoAntiga = await chamar('antiga', P1, 'GET');
conferir(
  'aad_de_outro_paciente_nao_decifra',
  trocado.status === 503 &&
    trocadoAntiga.status === 503 &&
    trocado.json.erro?.codigo === 'servico_indisponivel' &&
    trocadoAntiga.json.erro?.codigo === 'servico_indisponivel' &&
    !JSON.stringify(trocado.json).includes(marcaA) &&
    !JSON.stringify(trocado.json).includes(marcaB),
  {
    edge: [trocado.status, trocado.json.erro?.codigo],
    antiga: [trocadoAntiga.status, trocadoAntiga.json.erro?.codigo],
  },
);
sql(
  `set session_replication_role = replica; delete from ${dominio.tabela} where paciente_id='${P1}';`,
);

console.log(JSON.stringify({ prova: `cifra-${funcao}`, registro, falhas }, null, 1));
process.exit(falhas.length === 0 ? 0 : 1);
