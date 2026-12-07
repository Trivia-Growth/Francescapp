import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { criarCifraAutenticada } from '../../supabase/functions/_shared/cifra-autenticada.ts';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { pessoa, sessao } from '../paridade-edge/tipos.ts';

// J13 (FR-111): tour de primeiro acesso na pilha local real, por perfil, com o servidor
// escolhendo o tour, a marca valendo por pessoa (outro aparelho não vê de novo) e as negativas.
const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const porta = process.env.FFCM_SERVIDOR_LOCAL_PORTA;
const projeto = process.env.FFCM_PILHA_PROJETO;
assert.ok(supabaseUrl && porta && projeto);
assert.match(supabaseUrl, /^http:\/\/127\.0\.0\.1:554\d\d$/);
assert.match(projeto, /^ffcmapp(?:-[a-z0-9-]+)?$/);
const origem = `http://localhost:${porta}`;
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
const saida = process.env.FFCM_TOUR_CAPTURAS;
assert.ok(anon && segredoJwt && saida);
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const p31 = '40000000-0000-4000-8000-000000000031';
const p32 = '40000000-0000-4000-8000-000000000032';
const admin = pessoa(1);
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
const marca = (n: number) =>
  sql(
    `select chave || ':' || valor from identidade.preferencia_usuario where usuario_id='${pessoa(n)}' order by chave`,
  );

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
      select gen_random_uuid(), chave, 'true', 'booleano', 'Fixture J13', 'servidor'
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
  const direto = (url: string, init: { method?: string; data?: unknown; sid?: string } = {}) =>
    contexto.request.fetch(`${origem}${url}`, {
      method: init.method ?? 'GET',
      headers: {
        'x-sessao': init.sid ?? sessao(n),
        'x-fluxo': fluxo,
        origin: origem,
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

const rotulos = {
  administrador: { id: 'administradora', titulo: 'Primeiros passos na coordenação' },
  case_manager: { id: 'case-manager', titulo: 'Primeiros passos como Case Manager' },
  profissional: { id: 'profissional', titulo: 'Primeiros passos no plantão' },
  financeiro: { id: 'financeiro', titulo: 'Primeiros passos no financeiro' },
  familia: { id: 'familia', titulo: 'Boas-vindas ao acompanhamento' },
} as const;

/** Passa pelo tour inteiro pelo teclado, captura o primeiro e o último passo e encerra. */
async function percorrer(
  pagina: Page,
  tour: keyof typeof rotulos,
  largura: number,
  como: 'concluir' | 'pular',
  capturar: boolean,
) {
  const { id, titulo } = rotulos[tour];
  const dialogo = pagina.getByRole('dialog', { name: titulo });
  await expect(dialogo).toBeVisible();
  // O Radix esconde o resto da página aos leitores de tela enquanto o diálogo está aberto.
  assert.ok(
    await pagina.evaluate(() =>
      [...document.body.children].some((no) => no.getAttribute('aria-hidden') === 'true'),
    ),
  );
  const contagem = dialogo.locator('.tour-contagem');
  await expect(
    contagem,
    `${tour} ${largura}px deve ter pelo menos cinco alvos na fixture`,
  ).toHaveText(/de [5-8]$/);
  async function conferirDestaque() {
    await expect
      .poll(() =>
        pagina.evaluate(() => {
          const recorte = document.querySelector<HTMLElement>('.tour-recorte');
          const balao = document.querySelector<HTMLElement>('.tour-balao');
          const seletor = recorte?.dataset.alvo;
          if (!seletor || !recorte || !balao) return false;
          const alvo = [...document.querySelectorAll<HTMLElement>(seletor)].find((elemento) =>
            elemento.checkVisibility({ visibilityProperty: true }),
          );
          if (!alvo) return false;
          const a = alvo.getBoundingClientRect();
          const b = balao.getBoundingClientRect();
          const r = recorte.getBoundingClientRect();
          const seta = document.querySelector<HTMLElement>('.tour-seta');
          const cobre =
            r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
          const alvoInferior = Boolean(alvo.closest('.casca-barra-movel'));
          const topoFixo =
            innerWidth <= 760
              ? (document.querySelector('.casca-topbar')?.getBoundingClientRect().bottom ?? 0)
              : 0;
          const cabeAcima = a.height + 32 <= b.top - topoFixo;
          const cobreAlvo =
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const faixa =
            innerWidth <= 760
              ? document.querySelector('.casca-barra-movel')?.getBoundingClientRect().top ||
                innerHeight
              : innerHeight;
          const valido =
            !cobre &&
            r.width >= Math.min(a.width, innerWidth) - 1 &&
            r.height > 0 &&
            r.top < innerHeight &&
            (!alvo.matches('section[aria-labelledby="central-atencao"]') ||
              r.height >= a.height - 1) &&
            b.top >= 0 &&
            b.bottom <= innerHeight &&
            (!cobreAlvo || (!alvoInferior && !cabeAcima)) &&
            Boolean(seta?.dataset.lado) &&
            getComputedStyle(recorte).boxShadow !== 'none' &&
            (innerWidth > 760 || Math.abs(faixa - b.bottom - 12) < 2);
          return valido
            ? 'ok'
            : JSON.stringify({
                seletor,
                a: a.toJSON(),
                b: b.toJSON(),
                r: r.toJSON(),
                cabeAcima,
                faixa,
                lado: seta?.dataset.lado,
              });
        }),
      )
      .toBe('ok');
  }
  await conferirDestaque();
  // Foco inicial no "Próximo", dentro do diálogo; o fundo fica inerte.
  await expect(pagina.getByRole('button', { name: 'Próximo' })).toBeFocused();
  assert.ok(
    await pagina.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))),
  );
  assert.ok(
    await pagina.evaluate(async () => {
      await document.fonts.ready;
      return (
        document.fonts.check('600 24px "Cormorant Garamond"') &&
        document.fonts.check('400 16px "DM Sans"')
      );
    }),
  );
  await semRolagemLateral(pagina);
  if (capturar)
    await pagina.screenshot({
      path: join(saida ?? '', `tour-${id}-passo1-${largura}.png`),
      animations: 'disabled',
    });
  const tituloPasso = dialogo.locator('.tour-titulo');
  for (let i = 1; (await dialogo.locator('[data-acao="tour-proximo"]').count()) > 0; i++) {
    assert.ok(i < 8, `Roteiro de ${tour} não chegou ao botão de conclusão`);
    const anterior = await tituloPasso.innerText();
    await pagina.keyboard.press('ArrowRight');
    await expect(tituloPasso).not.toHaveText(anterior);
    if (i === 1 && tour === 'administrador') {
      const salvo = await tituloPasso.innerText();
      await pagina.reload();
      await expect(tituloPasso).toHaveText(salvo);
    }
    await conferirDestaque();
  }
  if (capturar)
    await pagina.screenshot({
      path: join(saida ?? '', `tour-${id}-ultimo-${largura}.png`),
      animations: 'disabled',
    });
  if (como === 'pular') await pagina.keyboard.press('Escape');
  else await dialogo.locator('[data-acao="tour-concluir"]').click();
  await expect(dialogo).toHaveCount(0);
}

try {
  // Interruptor desligado (padrão): nada abre e a leitura diz que está inativo.
  {
    const { contexto, pagina, direto, falhas } = await abrir(1, 'google', 1440);
    const lido = await (await direto('/api/tour')).json();
    assert.deepEqual(lido.dados, { ativo: false, tour: 'administrador', estado: null });
    const recusado = await direto('/api/tour', { method: 'POST', data: { acao: 'concluir' } });
    assert.equal(recusado.status(), 404);
    await pagina.goto(`${origem}/#home`);
    await expect(pagina.getByRole('heading', { name: /Pedem atenção/ })).toBeVisible();
    await expect(pagina.getByRole('dialog')).toHaveCount(0);
    assert.equal(marca(1), '');
    assert.deepEqual(falhas, []);
    await contexto.close();
  }
  sql(`update identidade.configuracao_sistema set valor='true' where chave='ffcm.tour.ativo'`);

  // Negativas na borda: sem sessão, sessão de outra pessoa, ação inventada, tour imposto.
  {
    const { contexto, direto } = await abrir(2, 'google', 1440);
    const semSessao = await contexto.request.get(`${origem}/api/tour`, {
      headers: { 'x-fluxo': fluxo },
    });
    assert.equal(semSessao.status(), 401);
    assert.equal((await direto('/api/tour', { sid: sessao(1) })).status(), 401);
    assert.equal(
      (await direto('/api/tour', { method: 'POST', data: { acao: 'apagar' } })).status(),
      422,
    );
    assert.equal(
      (
        await direto('/api/tour', {
          method: 'POST',
          data: { acao: 'pular', tour: 'administrador' },
        })
      ).status(),
      422,
    );
    assert.equal((await direto('/api/tour')).status(), 200);
    assert.equal(marca(2), '');
    await contexto.close();
  }

  // Administradora: primeiro acesso nos dois tamanhos; concluir leva à Central; não reaparece
  // nem em outro aparelho; "Rever o tour" abre sem gravar.
  for (const largura of [390, 1440]) {
    if (largura === 1440)
      sql(`delete from identidade.preferencia_usuario where usuario_id='${admin}'`);
    const { contexto, pagina, falhas, direto } = await abrir(1, 'google', largura);
    assert.deepEqual((await (await direto('/api/tour')).json()).dados, {
      ativo: true,
      tour: 'administrador',
      estado: null,
    });
    await pagina.goto(`${origem}/#home`);
    await percorrer(pagina, 'administrador', largura, 'concluir', true);
    await expect(pagina).toHaveURL(/#home$/);
    await expect.poll(() => marca(1)).toBe('tour.administrador:concluido');
    await pagina.reload();
    await expect(pagina.getByRole('heading', { name: /Pedem atenção/ })).toBeVisible();
    await expect(pagina.getByRole('dialog')).toHaveCount(0);
    // Outro aparelho: contexto novo, mesma pessoa.
    const outro = await abrir(1, 'google', largura);
    await outro.pagina.goto(`${origem}/#home`);
    await expect(outro.pagina.getByRole('heading', { name: /Pedem atenção/ })).toBeVisible();
    await expect(outro.pagina.getByRole('dialog')).toHaveCount(0);
    await outro.contexto.close();
    // Rever em "Como funciona": o botão aparece, o diálogo abre e fechar não grava nada.
    await pagina.goto(`${origem}/#regras`);
    await pagina.getByRole('button', { name: 'Rever o tour' }).click();
    await expect(pagina.getByRole('dialog', { name: rotulos.administrador.titulo })).toBeVisible();
    await expect(pagina.locator('html')).not.toHaveAttribute('data-transicao', '');
    await expect(pagina.locator('#central-atencao .central-contagem')).toBeVisible();
    if (largura === 1440)
      await pagina.screenshot({
        path: join(saida, 'tour-administradora-revisao-1440.png'),
        animations: 'disabled',
      });
    await pagina.getByRole('button', { name: 'Fechar' }).click();
    await expect(pagina.getByRole('dialog')).toHaveCount(0);
    await expect(pagina).toHaveURL(/#regras$/);
    assert.equal(marca(1), 'tour.administrador:concluido');
    assert.deepEqual(falhas, []);
    await contexto.close();
  }

  // Profissional sem caso sob responsabilidade: Esc pula e a marca é "pulado".
  for (const largura of [390, 1440]) {
    sql(`delete from identidade.preferencia_usuario where usuario_id='${pessoa(2)}'`);
    const { contexto, pagina, falhas, direto } = await abrir(2, 'google', largura);
    assert.equal((await (await direto('/api/tour')).json()).dados.tour, 'profissional');
    await pagina.goto(`${origem}/#home`);
    await percorrer(pagina, 'profissional', largura, 'pular', true);
    await expect.poll(() => marca(2)).toBe('tour.profissional:pulado');
    await pagina.reload();
    await expect(pagina.locator('#home-saudacao')).toBeVisible();
    await expect(pagina.getByRole('dialog')).toHaveCount(0);
    assert.deepEqual(falhas, []);
    await contexto.close();
  }

  // Case Manager: a mesma conta vira responsável vigente de um caso ativo e recebe o tour dele,
  // sem herdar a marca do Profissional.
  sql(`
    insert into auditoria.evento(id,ator_usuario_id,acao,tipo_objeto,objeto_id,resultado,request_id)
      values ('90000000-0000-4000-8000-000000000013','${admin}','fixture.tour','paciente','${p31}','permitido',gen_random_uuid());
    insert into cadastro.acompanhamento_caso(id,paciente_id,versao,situacao,responsavel_usuario_id,auditoria_id,ator_usuario_id)
      select gen_random_uuid(),'${p31}',coalesce((select max(versao) from cadastro.acompanhamento_caso where paciente_id='${p31}'),0)+1,
        'ativo','${pessoa(2)}','90000000-0000-4000-8000-000000000013','${admin}';
  `);
  for (const largura of [390, 1440]) {
    sql(
      `delete from identidade.preferencia_usuario where usuario_id='${pessoa(2)}' and chave='tour.case_manager'`,
    );
    const { contexto, pagina, falhas, direto } = await abrir(2, 'google', largura);
    assert.deepEqual((await (await direto('/api/tour')).json()).dados, {
      ativo: true,
      tour: 'case_manager',
      estado: null,
    });
    await pagina.goto(`${origem}/#home`);
    await percorrer(pagina, 'case_manager', largura, 'concluir', true);
    await expect(pagina).toHaveURL(/#carteira$/);
    await expect.poll(() => marca(2)).toBe('tour.case_manager:concluido\ntour.profissional:pulado');
    assert.deepEqual(falhas, []);
    await contexto.close();
  }

  // Família: tom acolhedor, conclui sem navegar.
  await prepararAcompanhamentoFicticio();
  for (const largura of [390, 1440]) {
    sql(`delete from identidade.preferencia_usuario where usuario_id='${pessoa(6)}'`);
    const { contexto, pagina, falhas, direto } = await abrir(6, 'interno', largura);
    assert.equal((await (await direto('/api/tour')).json()).dados.tour, 'familia');
    assert.equal((await direto('/api/familiar/pacientes')).status(), 200);
    await pagina.goto(`${origem}/`);
    await percorrer(pagina, 'familia', largura, 'concluir', true);
    await expect.poll(() => marca(6)).toBe('tour.familia:concluido');
    assert.deepEqual(falhas, []);
    await contexto.close();
  }

  // Financeiro: a conta troca de perfil (J7) e recebe o tour próprio, sem herdar nenhuma marca.
  sql(`
    update identidade.concessao_equipe set perfil='financeiro' where usuario_id='${pessoa(2)}';
    update public.usuario set perfil='financeiro' where id='${pessoa(2)}';
  `);
  for (const largura of [390, 1440]) {
    sql(
      `delete from identidade.preferencia_usuario where usuario_id='${pessoa(2)}' and chave='tour.financeiro'`,
    );
    const { contexto, pagina, falhas, direto } = await abrir(2, 'google', largura);
    assert.equal((await (await direto('/api/tour')).json()).dados.tour, 'financeiro');
    await pagina.goto(`${origem}/#administracao/financeiro/valores`);
    await percorrer(pagina, 'financeiro', largura, 'concluir', true);
    await expect(pagina).toHaveURL(/#administracao\/financeiro\/mensal$/);
    assert.match(marca(2), /tour\.financeiro:concluido/);
    assert.deepEqual(falhas, []);
    await contexto.close();
  }
  console.log('TOUR_CONECTADO_OK');
} finally {
  await navegador.close();
}
