import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { type Page, expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { PACIENTE_IDS, sessaoAdministrador } from '../../web/fixtures/sessao.js';

/* Prova de "nada mudou" da limpeza final do CSS legado (fatia 10). Não roda na suíte comum:
 * só com `ESTILO_COMPUTADO=<pasta>` e `ESTILO_FASE=antes|depois`. Em `antes`, grava o estilo
 * computado de cada elemento visível das telas e uma captura. Em `depois`, compara com o que
 * foi gravado e lista cada propriedade que mudou, por tela e elemento. A diferença esperada
 * de uma retirada de regra tem de aparecer aqui e ser explicada no PR; o resto é regressão. */

const PASTA = process.env.ESTILO_COMPUTADO;
const FASE = process.env.ESTILO_FASE;
const caso = PACIENTE_IDS[0];
/** Cadastro completo, com acompanhamento vigente: a edição do cadastro só abre com ele. */
const paciente = {
  id: caso,
  nome: 'Ângela Souza Ficcional',
  nome_preferencia: 'Gela',
  versao: 3,
  data_nascimento: '1958-03-14',
  contatos: [],
  acompanhamento: [
    {
      versao: 1,
      situacao: 'ativo',
      responsavel_id: id(12, 1),
      responsavel_ativo: true,
      ator_id: id(12, 1),
      criado_em: '2026-10-02T13:00:00.000Z',
      motivo: null,
    },
  ],
};

/* Só o que se vê: caixa (posição e tamanho), cor, tipografia, borda com largura, raio,
   sombra, sublinhado e opacidade. Propriedade sem efeito visível (cor de borda de largura 0,
   `gap` de bloco, `justify-self` que não move a caixa) não conta como diferença. */
const PROPRIEDADES = [
  'x',
  'y',
  'width',
  'height',
  'background-color',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'font-style',
  'text-decoration-line',
  'text-transform',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-top-left-radius',
  'box-shadow',
  'opacity',
  'visibility',
  'resize',
  'animation-name',
];

let servidor: ViteDevServer | undefined;
let origem: string;

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce', timezoneId: 'America/Sao_Paulo' });

test.beforeAll(async () => {
  servidor = await createServer({
    root: resolve('web'),
    configFile: resolve('web/vite.config.ts'),
    server: { host: '127.0.0.1', port: 0 },
  });
  await servidor.listen();
  const endereco = servidor.httpServer?.address();
  if (!endereco || typeof endereco === 'string') throw new Error('Vite sem porta local.');
  origem = `http://127.0.0.1:${endereco.port}`;
  if (PASTA) await mkdir(PASTA, { recursive: true });
});

test.afterAll(async () => {
  await servidor?.close();
});

async function preparar(pagina: Page) {
  /* O modo vem da URL (`?modo=interno`) para a cena que precisa da conta da equipe: só nela
     o Diário oferece a entrada por áudio. Sem parâmetro, entrada técnica. */
  await pagina.addInitScript((sessao) => {
    const modo = new URLSearchParams(location.search).get('modo') ?? 'tecnica';
    sessionStorage.setItem('modo-acesso', modo);
    sessionStorage.setItem(
      modo === 'tecnica' ? 'fluxo-tecnico' : `fluxo-${modo}`,
      'AAAAAAAAAAAAAAAAAAAAAA',
    );
    sessionStorage.setItem(`sessao-${modo}`, sessao);
  }, sessaoAdministrador.session_id);
  await pagina.route('**/*', (rota) => {
    const { origin, pathname } = new URL(rota.request().url());
    if (origin !== origem) return rota.abort();
    if (!pathname.startsWith('/api/')) return rota.continue();
    if (pathname === `/api/pacientes/${caso}`) return rota.fulfill({ json: envelope(paciente) });
    if (pathname === `/api/pacientes/${caso}/diario`) return rota.fulfill({ json: envelope([]) });
    if (pathname === '/api/diario/disponibilidade')
      return rota.fulfill({ json: envelope({ disponivel: true, areas: [] }) });
    if (pathname === '/api/pacientes/edicao/reserva/encerrar')
      return rota.fulfill({ json: envelope({ estado: 'vazia' }) });
    const json = responder(rota.request().url());
    return json
      ? rota.fulfill({ json })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
}

async function estabilizar(pagina: Page) {
  await pagina.waitForLoadState('networkidle');
  await expect
    .poll(
      () =>
        pagina
          .locator('[aria-busy="true"]:visible')
          .evaluateAll((nos) =>
            nos.map((no) => `${no.tagName}#${no.id}.${no.className}`.slice(0, 80)),
          ),
      { timeout: 10_000, message: 'região ainda em carga' },
    )
    .toEqual([]);
  // Captura só vale com a folha aplicada: botão, campo e marca do Sistema são pílula com ela.
  await expect(pagina.locator('[class*="rounded-pilula"]:visible').first()).toHaveCSS(
    'border-top-left-radius',
    '999px',
  );
  await pagina.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
}

type Retrato = Record<string, Record<string, string>>;

async function retratar(pagina: Page, propriedades: string[]): Promise<Retrato> {
  return pagina.evaluate((props) => {
    const retrato: Record<string, Record<string, string>> = {};
    const caminho = (no: Element): string => {
      const partes: string[] = [];
      for (let atual: Element | null = no; atual && atual !== document.body; ) {
        const pai: Element | null = atual.parentElement;
        const irmaos = pai ? [...pai.children].filter((f) => f.tagName === atual?.tagName) : [];
        const indice = irmaos.indexOf(atual) + 1;
        partes.unshift(
          atual.id
            ? `${atual.tagName.toLowerCase()}#${atual.id}`
            : `${atual.tagName.toLowerCase()}:${indice}`,
        );
        if (atual.id) break;
        atual = pai;
      }
      return partes.join('>');
    };
    for (const no of document.body.querySelectorAll('*')) {
      const caixa = no.getBoundingClientRect();
      if (caixa.width === 0 && caixa.height === 0) continue;
      const estilo = getComputedStyle(no);
      if (estilo.display === 'none' || estilo.visibility === 'hidden') continue;
      const valores: Record<string, string> = {};
      for (const p of props) valores[p] = estilo.getPropertyValue(p);
      valores.x = `${Math.round(caixa.left + window.scrollX)}`;
      valores.y = `${Math.round(caixa.top + window.scrollY)}`;
      valores.width = `${Math.round(caixa.width)}`;
      valores.height = `${Math.round(caixa.height)}`;
      for (const lado of ['top', 'right', 'bottom', 'left'])
        if (estilo.getPropertyValue(`border-${lado}-width`) === '0px')
          valores[`border-${lado}`] = 'nenhuma';
      retrato[caminho(no)] = valores;
    }
    return retrato;
  }, propriedades);
}

async function telas(pagina: Page): Promise<string[]> {
  await pagina.goto(`${origem}/#paciente/${caso}/visao`);
  await estabilizar(pagina);
  const abas = await pagina
    .locator('[id^="ficha-aba-"]')
    .evaluateAll((nos) => nos.map((no) => no.id.replace('ficha-aba-', '')));
  await pagina.goto('about:blank');
  await pagina.goto(`${origem}/#administracao/configuracao`);
  await estabilizar(pagina);
  const areas = await pagina
    .locator('#administracao-abas a')
    .evaluateAll((nos) => nos.map((no) => (no as HTMLAnchorElement).hash));
  return [
    '#home',
    '#carteira',
    '#regras',
    ...abas.map((aba) => `#paciente/${caso}/${aba}`),
    ...areas,
  ];
}

type Cena = {
  hash: string;
  busca?: string;
  nome?: string;
  agir?: (pagina: Page) => Promise<void>;
};

/** Estados que só aparecem com interação: o painel de avisos (na barra a 1440 px e na gaveta
 *  a 390 px) e a seção de substituição, que vem com o cadastro conferido. */
const CENAS: Cena[] = [
  {
    hash: `#paciente/${caso}/diario`,
    busca: '?modo=interno',
    nome: 'diario-audio',
    agir: async (pagina) => {
      await expect(pagina.getByRole('heading', { name: 'Relato por áudio' })).toBeVisible();
    },
  },
  {
    hash: '#carteira',
    nome: 'avisos-aberto',
    agir: async (pagina) => {
      const sino = pagina.locator('#avisos-sino');
      if (!(await sino.isVisible())) await pagina.getByRole('button', { name: 'Menu' }).click();
      await sino.click();
      await expect(pagina.locator('#avisos-painel')).toBeVisible();
    },
  },
  {
    hash: `#paciente/${caso}/cadastro`,
    nome: 'cadastro-conferido',
    agir: async (pagina) => {
      await pagina.getByRole('button', { name: 'Conferir o que foi salvo' }).click();
      await expect(pagina.getByRole('textbox', { name: 'Nome', exact: true })).toBeVisible();
    },
  },
];

test('estilo computado das telas, antes e depois da limpeza', async ({ page }) => {
  test.skip(
    !PASTA || (FASE !== 'antes' && FASE !== 'depois'),
    'Só com ESTILO_COMPUTADO e ESTILO_FASE.',
  );
  test.setTimeout(600_000);
  const pasta = PASTA as string;
  await preparar(page);
  const diferencas: string[] = [];
  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    const cenas: Cena[] = [...(await telas(page)).map((hash) => ({ hash })), ...CENAS];
    for (const { hash, busca, nome: rotulo, agir } of cenas) {
      /* Carga nova a cada tela: trocar só o hash deixaria a pergunta "Sair e descartar…" de
         uma seção com rascunho na frente, e a medida seria da tela anterior. */
      await page.goto('about:blank');
      await page.goto(`${origem}/${busca ?? ''}${hash}`);
      await estabilizar(page);
      if (agir) {
        await agir(page);
        await estabilizar(page);
      }
      const nome = `${rotulo ?? hash.replace(/[#/]+/g, '_').replace(caso, 'caso')}-${largura}`;
      const retrato = await retratar(page, PROPRIEDADES);
      const arquivo = join(pasta, `${nome}.json`);
      if (FASE === 'antes') {
        await writeFile(arquivo, JSON.stringify(retrato));
        await page.screenshot({ path: join(pasta, `${nome}.png`), fullPage: true });
        continue;
      }
      await page.screenshot({ path: join(pasta, `${nome}-depois.png`), fullPage: true });
      const antes = JSON.parse(await readFile(arquivo, 'utf8')) as Retrato;
      for (const chave of new Set([...Object.keys(antes), ...Object.keys(retrato)])) {
        const a = antes[chave];
        const d = retrato[chave];
        if (!a || !d) {
          diferencas.push(`${nome} ${chave}: ${a ? 'sumiu' : 'apareceu'}`);
          continue;
        }
        for (const p of PROPRIEDADES)
          if (a[p] !== d[p]) diferencas.push(`${nome} ${chave} ${p}: ${a[p]} → ${d[p]}`);
      }
    }
  }
  if (FASE === 'depois') {
    await writeFile(join(pasta, 'diferencas.txt'), diferencas.join('\n'));
    expect(diferencas, `diferenças em ${join(pasta, 'diferencas.txt')}`).toEqual([]);
  }
});
