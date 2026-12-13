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
 * foi gravado e lista cada propriedade que mudou, por tela e elemento. Para mudanças visuais
 * deliberadas, ESTILO_PERMITIR_DIFERENCAS=1 mantém o relatório sem exigir igualdade. */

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
  'letter-spacing',
  'outline-style',
  'outline-width',
];

let servidor: ViteDevServer | undefined;
let origem: string;

test.use({
  actionTimeout: 10_000,
  serviceWorkers: 'block',
  reducedMotion: 'reduce',
  timezoneId: 'America/Sao_Paulo',
});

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

async function preparar(pagina: Page, semDuble: Set<string>) {
  /* O modo vem da URL (`?modo=interno`) para a cena que precisa da conta da equipe: só nela
     o Diário oferece a entrada por áudio. Sem parâmetro, entrada técnica. */
  await pagina.addInitScript((sessao) => {
    const modo = new URLSearchParams(location.search).get('modo') ?? 'tecnica';
    // `?modo=nenhum`: sem sessão guardada, a página abre na tela de acesso.
    if (modo === 'nenhum') {
      sessionStorage.clear();
      return;
    }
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
    // Recusas fixas: a entrada interna recusada e a saída que o serviço não confirmou.
    if (pathname === '/api/auth/interno')
      return rota.fulfill({ status: 401, json: { codigo: 'nao_autenticado' } });
    if (pathname === '/api/sessao/sair')
      return rota.fulfill({ status: 503, json: { codigo: 'indisponivel' } });
    if (pathname === `/api/pacientes/${caso}`) return rota.fulfill({ json: envelope(paciente) });
    if (pathname === `/api/pacientes/${caso}/diario`) return rota.fulfill({ json: envelope([]) });
    if (pathname === '/api/tour')
      return rota.fulfill({
        json: envelope({ ativo: false, tour: 'administrador', estado: null }),
      });
    if (pathname === '/api/diario/disponibilidade')
      return rota.fulfill({ json: envelope({ disponivel: true, areas: [] }) });
    if (pathname === '/api/pacientes/edicao/reserva/encerrar')
      return rota.fulfill({ json: envelope({ estado: 'vazia' }) });
    const json = responder(rota.request().url());
    if (json) return rota.fulfill({ json });
    semDuble.add(pathname);
    return rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
}

/** `inicial`: tira o foco e volta ao topo. Depois de uma ação da cena, o foco e a rolagem
 *  que ela deixou fazem parte do que se mede (o skip-link em foco, por exemplo). */
async function estabilizar(pagina: Page, semDuble: Set<string>, inicial = true) {
  await pagina.waitForLoadState('networkidle');
  await pagina.evaluate(() => document.fonts.ready);
  const regioes = pagina.locator('[aria-busy="true"]:visible');
  try {
    await expect(regioes).toHaveCount(0, { timeout: 10_000 });
  } catch (erro) {
    // A bancada não monta a fonte agregada dos blocos da Visão do caso. Só
    // toleramos carga dentro dessa seção, quando a rota dela respondeu sem dublê.
    const blocosDaVisao = regioes.and(pagina.locator('[data-secao="visao"] [aria-busy="true"]'));
    if (
      !semDuble.has(`/api/telas/ficha/${caso}`) ||
      (await regioes.count()) !== (await blocosDaVisao.count())
    )
      throw erro;
  }
  /* Captura só vale com a folha aplicada: um elemento de teste com a utilitária de pílula
     precisa medir 999 px. Funciona também na tela de acesso, que não tem pílula visível. */
  expect(
    await pagina.evaluate(() => {
      const sonda = document.createElement('div');
      sonda.className = 'rounded-pilula';
      document.body.append(sonda);
      const raio = getComputedStyle(sonda).borderTopLeftRadius;
      sonda.remove();
      return raio;
    }),
    'folha do Sistema aplicada',
  ).toBe('999px');
  if (!inicial) return;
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

async function telas(pagina: Page, semDuble: Set<string>): Promise<string[]> {
  semDuble.clear();
  await pagina.goto(`${origem}/#paciente/${caso}/visao`);
  await estabilizar(pagina, semDuble);
  const abas = await pagina
    .locator('[id^="ficha-aba-"]')
    .evaluateAll((nos) => nos.map((no) => no.id.replace('ficha-aba-', '')));
  await pagina.goto('about:blank');
  semDuble.clear();
  await pagina.goto(`${origem}/#administracao/configuracao`);
  await estabilizar(pagina, semDuble);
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
    hash: `#paciente/${caso}/execucao-cuidado`,
    nome: 'confirmacao-saida',
    agir: async (pagina) => {
      // A seção abre com rascunho pendente; sair dela pede confirmação no diálogo do Sistema.
      await pagina.evaluate(() => {
        location.hash = '#carteira';
      });
      await expect(pagina.getByRole('dialog')).toBeVisible();
    },
  },
  { hash: '', busca: '?modo=nenhum', nome: 'acesso' },
  {
    hash: '',
    busca: '?modo=nenhum',
    nome: 'acesso-skip-link',
    agir: async (pagina) => {
      // A tela põe o foco no título; o skip-link recebe o foco com teclado ativo, como no Tab
      // a partir do topo da página.
      const atalho = pagina.getByRole('link', { name: 'Ir para o conteúdo' });
      await pagina.keyboard.press('Shift');
      await atalho.focus();
      await expect(atalho).toBeFocused();
      expect(await atalho.evaluate((no) => no.matches(':focus-visible'))).toBe(true);
    },
  },
  {
    hash: '',
    busca: '?modo=nenhum',
    nome: 'acesso-interno-recusa',
    agir: async (pagina) => {
      const interno = pagina.locator('#acesso-interno');
      await interno.locator('summary').first().click();
      await interno.getByLabel('E-mail', { exact: true }).fill('equipe@example.test');
      await interno.getByLabel('Senha', { exact: true }).fill('senha-ficticia');
      await interno.getByRole('button', { name: 'Entrar com e-mail e senha' }).click();
      await expect(interno.locator('#interno-feedback')).not.toBeEmpty();
      await expect(interno.getByLabel('Senha', { exact: true })).toHaveValue('');
      await pagina.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    },
  },
  {
    hash: '',
    busca: '?modo=nenhum',
    nome: 'acesso-tecnico',
    agir: async (pagina) => {
      await pagina.locator('#acesso-tecnico summary').click();
      await expect(pagina.locator('#login-form')).toBeVisible();
    },
  },
  {
    hash: '#carteira',
    nome: 'sem-rede',
    agir: async (pagina) => {
      await pagina.context().setOffline(true);
      await pagina.evaluate(() => window.dispatchEvent(new Event('offline')));
      await expect(pagina.locator('#estado-rede')).toBeVisible();
    },
  },
  {
    hash: '#carteira',
    nome: 'saida-falhou',
    agir: async (pagina) => {
      const sair = pagina.locator('#logout');
      const menu = pagina.getByRole('button', { name: 'Abrir menu', exact: true });
      if (await menu.isVisible()) await menu.click();
      else await pagina.locator('summary[aria-label="Conta"]').click();
      await sair.click();
      await expect(pagina.locator('#retry-logout')).toBeVisible();
      await pagina.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    },
  },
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

test('estilo computado das telas, antes e depois', async ({ page }) => {
  test.skip(
    !PASTA || (FASE !== 'antes' && FASE !== 'depois'),
    'Só com ESTILO_COMPUTADO e ESTILO_FASE.',
  );
  test.setTimeout(600_000);
  const pasta = PASTA as string;
  const semDuble = new Set<string>();
  await preparar(page, semDuble);
  const diferencas: string[] = [];
  const limites: string[] = [];
  for (const largura of [390, 1440]) {
    await page.setViewportSize({ width: largura, height: largura === 390 ? 844 : 900 });
    const cenas: Cena[] = [...(await telas(page, semDuble)).map((hash) => ({ hash })), ...CENAS];
    for (const { hash, busca, nome: rotulo, agir } of cenas) {
      /* Carga nova a cada tela: trocar só o hash deixaria a pergunta "Sair e descartar…" de
         uma seção com rascunho na frente, e a medida seria da tela anterior. */
      await page.context().setOffline(false);
      await page.goto('about:blank');
      semDuble.clear();
      await page.goto(`${origem}/${busca ?? ''}${hash}`);
      await estabilizar(page, semDuble);
      if (agir) {
        await agir(page);
        await estabilizar(page, semDuble, false);
      }
      const nome = `${rotulo ?? hash.replace(/[#/]+/g, '_').replace(caso, 'caso')}-${largura}`;
      const regioesEmCarga = await page.locator('[aria-busy="true"]:visible').count();
      if (semDuble.size > 0)
        limites.push(
          `${nome}: ${regioesEmCarga} região(ões) em carga; sem dublê: ${[...semDuble].sort().join(', ')}`,
        );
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
  await writeFile(join(pasta, `limites-${FASE}.txt`), limites.join('\n'));
  if (FASE === 'depois') {
    await writeFile(join(pasta, 'diferencas.txt'), diferencas.join('\n'));
    if (process.env.ESTILO_PERMITIR_DIFERENCAS !== '1') {
      expect(diferencas, `diferenças em ${join(pasta, 'diferencas.txt')}`).toEqual([]);
    }
  }
});
