import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

// Item 34, problema 5. Prova em Auth, Edge e PostgreSQL descartáveis.
const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
const projeto = process.env.FFCM_PILHA_PROJETO;
assert.ok(supabaseUrl && porta && projeto);
assert.match(supabaseUrl, /^http:\/\/127\.0\.0\.1:554\d\d$/);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
assert.equal(process.env.FFCM_PILHA_DIR, join(process.env.TMPDIR ?? '', 'pilha'));
const origem = `http://localhost:${porta}`;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_MENSAGEM_CAPTURAS;
assert.ok(anon && segredoJwt && saida);
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const p31 = '40000000-0000-4000-8000-000000000031';
const p32 = '40000000-0000-4000-8000-000000000032';
const sql = (entrada: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      `supabase_db_${projeto}`,
      'psql',
      '-XAtq',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: entrada, encoding: 'utf8' },
  ).trim();
async function prepararAcompanhamentoFicticio() {
  const chave = (sufixo: 'fixture-v1' | 'fixture-hmac') =>
    new Uint8Array(
      Buffer.from(
        sql(
          `select decrypted_secret from vault.decrypted_secrets where name='ffcmapp.cifra.${sufixo}'`,
        ),
        'base64',
      ),
    );
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'fixture-v1',
    chavesDeCifra: { 'fixture-v1': chave('fixture-v1') },
    chaveHmac: chave('fixture-hmac'),
  });
  const cifrar = async (registro_id: string, campo: string, valor: string) =>
    JSON.stringify(
      await cifra.cifrar(valor, { tabela: 'cadastro.paciente', registro_id, campo, formato: 1 }),
    ).replaceAll("'", "''");
  const [nomeA, nomeB, nascimento] = await Promise.all([
    cifrar(p31, 'nome', 'Gabriel Fictício'),
    cifrar(p32, 'nome', 'Marina Fictícia'),
    cifrar(p31, 'data_nascimento', '1948-03-12'),
  ]);
  sql(`
    begin;
    set local session_replication_role = replica;
    update cadastro.paciente set nome_cifrado='${nomeA}', data_nascimento_cifrada='${nascimento}' where id='${p31}';
    update cadastro.paciente set nome_cifrado='${nomeB}' where id='${p32}';
    set local session_replication_role = origin;
    insert into identidade.configuracao_sistema (id, chave, valor, tipo, rotulo, exposicao)
      select gen_random_uuid(), chave, 'true', 'booleano', 'Fixture mensagem familiar', 'servidor'
      from unnest(array['ffcm.portal_familia.ativo', 'ffcm.diario.ativo', 'ffcm.documentos.ativo',
        'ffcm.agenda_caso.ativo', 'ffcm.plano.ativo', 'ffcm.financeiro.ativo']) chave
      on conflict (chave) do update set valor=excluded.valor;
    commit;
  `);
}

const navegador = await chromium.launch();
type Modo = 'google' | 'interno';

async function abrir(n: number, modo: Modo, largura: number) {
  const conta = await criarSessaoFicticia(
    { supabaseUrl, anon: anon ?? '', segredoJwt: segredoJwt ?? '' },
    n,
    {
      fluxo,
      ...(modo === 'interno' ? { metodoAuth: 'password' } : {}),
    },
  );
  const contexto = await navegador.newContext({
    serviceWorkers: 'block',
    viewport: { width: largura, height: largura === 390 ? 844 : 900 },
    reducedMotion: largura === 390 ? 'reduce' : 'no-preference',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  await contexto.route('**/*', (rota) =>
    new URL(rota.request().url()).origin === origem ? rota.continue() : rota.abort(),
  );
  await contexto.addCookies(
    [...conta.cookies].map(([name, value]) => ({ name, value, url: origem })),
  );
  await contexto.addInitScript(
    ({ modo, sid, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${modo}`, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sid);
    },
    { modo, sid: sessao(n), fluxo },
  );
  const pagina = await contexto.newPage();
  const falhas: string[] = [];
  pagina.on('pageerror', (erro) => falhas.push(erro.message));
  const direto = (url: string, init: { method?: string; data?: unknown; chave?: string } = {}) =>
    contexto.request.fetch(`${origem}${url}`, {
      method: init.method ?? 'GET',
      headers: {
        'x-sessao': sessao(n),
        'x-fluxo': fluxo,
        origin: origem,
        ...(init.chave ? { 'x-chave-idempotencia': init.chave } : {}),
        ...(init.data ? { 'content-type': 'application/json' } : {}),
      },
      ...(init.data ? { data: JSON.stringify(init.data) } : {}),
    });
  return { contexto, pagina, falhas, direto };
}

async function semRolagemLateral(pagina: Page) {
  assert.equal(
    await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
  );
}

try {
  await prepararAcompanhamentoFicticio();
  const caminho = `/api/pacientes/${p31}/diario`;
  const esperado = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo',
  }).format(new Date());
  let ultimaEntrada: unknown;
  for (const largura of [390, 1440]) {
    const { contexto, pagina, direto, falhas } = await abrir(6, 'interno', largura);
    try {
      await pagina.goto(origem);
      await pagina.getByRole('link', { name: 'Pedir retorno' }).click();
      const mensagem = pagina.getByRole('textbox', { name: 'Sua mensagem' });
      await expect(mensagem).toBeVisible();
      await semRolagemLateral(pagina);
      await mensagem.evaluate((no) => no.closest('form')?.scrollIntoView({ block: 'center' }));
      await pagina.screenshot({ path: join(saida, `mensagem-${largura}.png`), fullPage: true });
      const descricao = `Mensagem fictícia da bancada ${largura}.`;
      await mensagem.fill(descricao);
      const enviado = pagina.waitForResponse(
        (r) => new URL(r.url()).pathname === caminho && r.request().method() === 'POST',
      );
      await pagina.getByRole('button', { name: 'Enviar mensagem' }).click();
      const resposta = await enviado;
      assert.equal(resposta.status(), 200, await resposta.text());
      const entrada = resposta.request().postDataJSON();
      ultimaEntrada = entrada;
      assert.equal(entrada.conteudo.dataAcontecimento, esperado);
      assert.equal(entrada.retorno_solicitado, true);
      const confirmacao = pagina.getByText(
        'Mensagem enviada. Você pode acompanhar o pedido no Diário.',
      );
      await expect(confirmacao).toBeFocused();
      await expect(confirmacao).toBeInViewport();
      await pagina.screenshot({ path: join(saida, `confirmacao-${largura}.png`) });
      const negada = await direto(`/api/pacientes/${p32}/diario`, {
        method: 'POST',
        data: entrada,
        chave: crypto.randomUUID(),
      });
      assert.equal(negada.status(), 403, await negada.text());
      assert.deepEqual(falhas, []);
    } finally {
      await contexto.close();
    }
  }
  const profissional = await abrir(2, 'google', 1440);
  try {
    const leitura = await profissional.direto(caminho);
    assert.equal(leitura.status(), 200, await leitura.text());
    const { dados } = await leitura.json();
    for (const largura of [390, 1440]) {
      assert.ok(
        dados.some(
          (item: { tipo: string; audiencia: string; conteudo: { descricao?: string } }) =>
            item.tipo === 'relato_familiar' &&
            item.audiencia === 'equipe' &&
            item.conteudo.descricao === `Mensagem fictícia da bancada ${largura}.`,
        ),
      );
    }
  } finally {
    await profissional.contexto.close();
  }
  const revogado = await abrir(6, 'interno', 390);
  try {
    const alterados = sql(`update cadastro.acesso_paciente
      set revogada_em=clock_timestamp(), revogado_por_usuario_id='${pessoa(1)}',
        motivo_revogacao_cifrado=motivo_concessao_cifrado, versao=versao+1
      where paciente_id='${p31}' and usuario_id='${pessoa(6)}' and revogada_em is null returning 1;`);
    assert.equal(alterados, '1');
    const resposta = await revogado.direto(caminho, {
      method: 'POST',
      data: ultimaEntrada,
      chave: crypto.randomUUID(),
    });
    assert.ok([401, 403].includes(resposta.status()), await resposta.text());
    assert.equal((await resposta.json()).dados, undefined);
    console.log(`Família revogada: publicação recusada (${resposta.status()}).`);
  } finally {
    await revogado.contexto.close();
  }
  console.log(
    'Família: POST 200 sem data digitada em 390/1440, outro caso 403 e leitura profissional 200.',
  );
} finally {
  await navegador.close();
}
