/** Jornadas, fatia 1: cada item da lateral (1440 px) e da gaveta Mais (390 px), por perfil, na
 * pilha LOCAL com dados fictícios. Registra efeito, tela e captura; aponta itens que levam à
 * mesma tela de outro item e cliques sem efeito fora do item atual. Semente e contas iguais às
 * da auditoria de jornadas de 04/12/2026. Uso: só por jornadas-lateral-conectada.sh. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { type BrowserContext, type Page, chromium } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

// O slot da pilha descartável define portas e contêiner (jornadas-lateral-conectada.sh).
const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const origem = process.env.FFCM_JORNADAS_ORIGEM;
const banco = process.env.FFCM_JORNADAS_BANCO;
assert.ok(supabaseUrl?.startsWith('http://127.0.0.1:') && origem && banco);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
assert.ok(anon && segredoJwt);
const saida = process.env.AUDITORIA_SAIDA;
assert.ok(saida);
const capturas = `${saida}/capturas`;
mkdirSync(capturas, { recursive: true });
const credenciais = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';
const outro = '40000000-0000-4000-8000-000000000032';
const somente = process.env.AUDITORIA_PERFIS?.split(',');

const sql = (entrada: string) =>
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      banco,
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
const literal = (valor: string) => `'${valor.replaceAll("'", "''")}'`;

if (process.env.AUDITORIA_SEMEAR !== '0') {
  const chave = (referencia: string) =>
    new Uint8Array(
      Buffer.from(
        sql(
          `select decrypted_secret from vault.decrypted_secrets where name = ${literal(referencia)}`,
        ),
        'base64',
      ),
    );
  const cifra = criarCifraAutenticada({
    keyIdAtiva: 'fixture-v1',
    chavesDeCifra: { 'fixture-v1': chave('ffcmapp.cifra.fixture-v1') },
    chaveHmac: chave('ffcmapp.cifra.fixture-hmac'),
  });
  const campo = (registro_id: string, nome: string, valor: string) =>
    cifra.cifrar(valor, { tabela: 'cadastro.paciente', registro_id, campo: nome, formato: 1 });
  const [nomeA, nomeB, nascA] = await Promise.all([
    campo(caso, 'nome', 'Gabriel fictício'),
    campo(outro, 'nome', 'Marina fictícia'),
    campo(caso, 'data_nascimento', '2018-10-18'),
  ]);
  const evento = crypto.randomUUID();
  sql(`
begin;
set local session_replication_role = replica;
delete from identidade.acesso_gerenciado where usuario_id = '${pessoa(7)}';
update auth.users set raw_app_meta_data = raw_app_meta_data - 'ffcm_provisionamento_id' where id = '${pessoa(7)}';
update identidade.sessao set metodo = 'familia' where session_id = '${sessao(7)}';
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeA))},
  data_nascimento_cifrada=${literal(JSON.stringify(nascA))} where id='${caso}';
update cadastro.paciente set nome_cifrado=${literal(JSON.stringify(nomeB))} where id='${outro}';
set local session_replication_role = origin;
-- Case Manager: U4 com vínculo a P31 e responsável pelo acompanhamento.
update identidade.sessao set encerrada_em=null where session_id in ('${sessao(4)}','${sessao(5)}');
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),paciente_id,'${pessoa(4)}','${pessoa(1)}',motivo_concessao_cifrado
  from cadastro.acesso_paciente where paciente_id='${caso}' and usuario_id='${pessoa(2)}';
insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
  values('${evento}','${pessoa(1)}','api.editar_paciente','paciente','${caso}','permitido',gen_random_uuid());
insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
  values(gen_random_uuid(),'${caso}',1,'ativo','${pessoa(4)}','${evento}','${pessoa(1)}');
-- Todas as funções ligadas, para ver a superfície máxima da main.
update identidade.configuracao_sistema set valor='true'
  where tipo='booleano' and chave like 'ffcm.%' and valor <> 'true';
commit;
`);
  // "Financeiro": U5 vira profissional ativo, com habilitação financeira e vínculo a P31.
  try {
    sql(`
begin;
update public.usuario set ativo=true, perfil='profissional' where id='${pessoa(5)}';
update identidade.concessao_equipe set habilitado_financeiro=true, habilitacao_financeira_versao=1,
  habilitacao_financeira_por_usuario_id='${pessoa(1)}', habilitacao_financeira_em=now()
  where usuario_id='${pessoa(5)}';
insert into cadastro.acesso_paciente(id,paciente_id,usuario_id,concedido_por_usuario_id,motivo_concessao_cifrado)
  select gen_random_uuid(),paciente_id,'${pessoa(5)}','${pessoa(1)}',motivo_concessao_cifrado
  from cadastro.acesso_paciente where paciente_id='${caso}' and usuario_id='${pessoa(2)}';
commit;`);
  } catch (erro) {
    console.log('semente financeiro falhou:', String(erro).slice(0, 400));
  }
  console.log(
    'flags desligadas restantes:',
    sql(
      `select string_agg(chave||'='||valor, ', ') from identidade.configuracao_sistema where tipo='booleano'`,
    ),
  );
}

type Persona = {
  id: string;
  rotulo: string;
  n: number;
  modo: 'google' | 'interno';
  metodo?: string;
};
const personas: Persona[] = [
  { id: 'administradora', rotulo: 'Administradora', n: 1, modo: 'google' },
  { id: 'case-manager', rotulo: 'Case Manager', n: 4, modo: 'google' },
  { id: 'financeiro', rotulo: 'Financeiro', n: 5, modo: 'google' },
  { id: 'profissional', rotulo: 'Profissional', n: 2, modo: 'google' },
  { id: 'familia', rotulo: 'Família', n: 6, modo: 'interno', metodo: 'password' },
].filter((p) => !somente || somente.includes(p.id));

type Registro = {
  perfil: string;
  largura: number;
  origem: string;
  item: string;
  hashAntes: string;
  hashDepois: string;
  tela: string;
  efeito: string;
  atual: boolean;
  captura?: string;
  aviso?: string;
};
const registros: Registro[] = [];
/** Respostas de API com erro, por perfil e caminho sem identificadores (limitação de bancada). */
const falhasApi = new Set<string>();
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function abrir(pagina: Page, url: string) {
  await pagina.goto('about:blank');
  await pagina.goto(url);
}
async function assentar(pagina: Page) {
  await pagina.waitForLoadState('domcontentloaded').catch(() => {});
  await espera(1200);
  await pagina
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 4000 })
    .catch(() => {});
}
const conteudo = (pagina: Page) =>
  pagina.evaluate(() => {
    const lateral = document.getElementById('patients-sidebar');
    const corpo = document.body.innerText;
    // Pelo nome: na gaveta Mais, ela fecha quando o diálogo do item abre.
    const dialogos = [
      ...document.querySelectorAll<HTMLElement>('[role="dialog"]:not([hidden]), dialog[open]'),
    ]
      .filter((d) => d.id !== 'patients-sidebar')
      .map((d) => d.getAttribute('aria-label') || d.id || d.innerText.slice(0, 40));
    return { texto: corpo.replace(lateral?.innerText ?? '', ''), dialogos, hash: location.hash };
  });
/** A tela, não o endereço: `#carteira/<atalho>` e `#carteira/pendencias` são a mesma lista. */
const telaDe = (hash: string, dialogo: boolean) =>
  dialogo
    ? `diálogo@${hash || '#home'}`
    : hash.startsWith('#carteira')
      ? '#carteira'
      : hash || '#home';

async function novoContexto(
  navegador: Awaited<ReturnType<typeof chromium.launch>>,
  p: Persona,
  largura: number,
) {
  const conta = await criarSessaoFicticia(credenciais, p.n, {
    fluxo,
    ...(p.metodo ? { metodoAuth: p.metodo } : {}),
  });
  const contexto = await navegador.newContext({
    serviceWorkers: 'block',
    viewport: largura === 1440 ? { width: 1440, height: 900 } : { width: 390, height: 844 },
    deviceScaleFactor: 1,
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
    ({ modo, fluxo, sid }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(`fluxo-${modo}`, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sid);
    },
    { modo: p.modo, fluxo, sid: sessao(p.n) },
  );
  return contexto;
}

async function capturar(pagina: Page, p: Persona, largura: number, nome: string, inteira = false) {
  const arquivo = `${p.id}-${largura}-${nome
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .toLowerCase()
    .slice(0, 50)}.png`;
  await pagina.screenshot({ path: `${capturas}/${arquivo}`, fullPage: inteira }).catch(() => {});
  return arquivo;
}

/** Itens visíveis da lateral (1440) ou da gaveta Mais e da barra inferior (390). */
async function itens(pagina: Page) {
  return pagina.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '#patients-sidebar .casca-destino, .casca-barra-movel .casca-destino',
      ),
    ]
      .filter((e) => e.offsetParent !== null && e.getAttribute('aria-haspopup') !== 'dialog')
      .map((e) => ({
        id: e.id,
        rotulo: e.getAttribute('aria-label') ?? e.innerText.trim(),
        atual: e.hasAttribute('aria-current'),
        naGaveta: Boolean(e.closest('#patients-sidebar.casca-gaveta')),
      })),
  );
}

async function percorrer(
  navegador: Awaited<ReturnType<typeof chromium.launch>>,
  p: Persona,
  largura: number,
) {
  const contexto = await novoContexto(navegador, p, largura);
  const pagina = await contexto.newPage();
  pagina.on('response', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/') && r.status() >= 400)
      falhasApi.add(
        `${p.id} ${r.request().method()} ${u.pathname.replace(/[a-f\d]{8}-[a-f\d-]{27}/gi, ':id')} ${r.status()}`,
      );
  });
  await abrir(pagina, `${origem}/`);
  await assentar(pagina);
  await espera(1500);
  const entrada = await conteudo(pagina);
  await capturar(pagina, p, largura, 'entrada');
  await capturar(pagina, p, largura, 'entrada-inteira', true);
  const abrirGaveta = async () => {
    const mais = pagina.locator('.casca-barra-movel button[aria-haspopup="dialog"]');
    if (largura === 390 && (await mais.isVisible().catch(() => false))) {
      await mais.click();
      await espera(500);
    }
  };
  await abrirGaveta();
  if (largura === 390) await capturar(pagina, p, largura, 'gaveta-mais');
  const lista = await itens(pagina);
  console.log(`[${p.id} ${largura}] ${lista.map((i) => i.rotulo).join(' | ')}`);
  for (const item of lista) {
    await abrir(pagina, `${origem}/${entrada.hash}`);
    await assentar(pagina);
    if (item.naGaveta) await abrirGaveta();
    const antes = await conteudo(pagina);
    try {
      await pagina.locator(`#${item.id}`).first().click({ timeout: 4000 });
    } catch (erro) {
      console.log(`clique falhou: ${String(erro).split('\n')[0]}`);
    }
    await assentar(pagina);
    const depois = await conteudo(pagina);
    const novoDialogo = depois.dialogos.some((d) => !antes.dialogos.includes(d));
    const efeito =
      depois.hash === antes.hash && depois.texto === antes.texto && !novoDialogo
        ? 'NADA MUDA'
        : novoDialogo
          ? 'abre diálogo'
          : depois.hash !== antes.hash
            ? 'navega'
            : 'muda conteúdo';
    registros.push({
      perfil: p.rotulo,
      largura,
      origem: item.naGaveta ? 'gaveta Mais' : 'lateral',
      item: item.rotulo,
      hashAntes: antes.hash,
      hashDepois: depois.hash,
      tela: telaDe(depois.hash, novoDialogo),
      efeito,
      atual: item.atual,
      captura: await capturar(pagina, p, largura, `item-${item.rotulo}`),
    });
  }

  // Ficha de P31: lateral do caso (e grupo Gestão do caso, quando houver).
  await abrir(pagina, `${origem}/#paciente/${caso}/visao`);
  await assentar(pagina);
  await espera(800);
  await abrirGaveta();
  await capturar(pagina, p, largura, 'ficha-lateral');

  // Seção fora do acesso, por endereço.
  const negada =
    p.id === 'administradora' ? 'meu-turno' : p.id === 'familia' ? 'visao' : 'cadastro';
  await abrir(pagina, `${origem}/#paciente/${caso}/${negada}`);
  await assentar(pagina);
  await espera(800);
  const aviso = await pagina
    .locator('#workspace-feedback')
    .innerText()
    .catch(() => '');
  registros.push({
    perfil: p.rotulo,
    largura,
    origem: 'seção por endereço',
    item: negada,
    hashAntes: `#paciente/${caso}/${negada}`,
    hashDepois: (await conteudo(pagina)).hash,
    tela: '',
    efeito: aviso ? 'anuncia' : 'silêncio',
    atual: false,
    aviso,
    captura: await capturar(pagina, p, largura, `secao-negada-${negada}`),
  });

  if (p.id !== 'familia') {
    // Busca do topo com parte de um nome.
    await abrir(pagina, `${origem}/`);
    await assentar(pagina);
    const botao = pagina.locator('.casca-busca-abrir');
    if (await botao.isVisible().catch(() => false)) await botao.click();
    const campo = pagina.locator('.casca-busca input[type="search"]');
    if (await campo.isVisible().catch(() => false)) {
      await campo.fill('Gab');
      await espera(1500);
      await capturar(pagina, p, largura, 'busca-gab');
    }
    // Financeiro, onde a conta tem a área.
    await abrir(pagina, `${origem}/#administracao/financeiro`);
    await assentar(pagina);
    await espera(1500);
    if ((await conteudo(pagina)).hash === '#administracao/financeiro')
      await capturar(pagina, p, largura, 'financeiro', true);
  }
  await contexto.close();
}

const navegador = await chromium.launch();
try {
  for (const p of personas)
    for (const largura of [1440, 390]) await percorrer(navegador, p, largura);
} finally {
  await navegador.close();
  // Mesma tela por itens diferentes, e clique sem efeito fora do item atual.
  const achados: string[] = [];
  for (const p of personas)
    for (const largura of [1440, 390]) {
      const deles = registros.filter(
        (r) =>
          r.perfil === p.rotulo &&
          r.largura === largura &&
          (r.origem === 'lateral' || r.origem === 'gaveta Mais'),
      );
      const porTela = new Map<string, string[]>();
      for (const r of deles) {
        if (r.efeito === 'NADA MUDA') {
          if (!r.atual) achados.push(`${p.rotulo} ${largura}: NADA MUDA em ${r.item}`);
          continue;
        }
        porTela.set(r.tela, [...(porTela.get(r.tela) ?? []), r.item]);
      }
      for (const [tela, nomes] of porTela)
        if (new Set(nomes).size > 1)
          achados.push(`${p.rotulo} ${largura}: mesma tela ${tela} em ${nomes.join(', ')}`);
    }
  writeFileSync(
    `${saida}/lateral.json`,
    JSON.stringify({ registros, achados, falhasApi: [...falhasApi].sort() }, null, 2),
  );
  console.log(`registros: ${registros.length}`);
  console.log(achados.length ? achados.join('\n') : 'sem itens repetidos nem cliques sem efeito');
}
