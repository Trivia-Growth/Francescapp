/** Item 34, problema 8: navegação única da ficha, antes × depois, por perfil, a 390 e 1440 px,
 * na pilha LOCAL com dados fictícios. Usa a bancada e a semente da auditoria de jornadas:
 *   FFCM_JORNADAS_ROTEIRO=scripts/prova-celular/ficha-navegacao-conectada.ts \
 *     scripts/prova-celular/jornadas-lateral-conectada.sh SAIDA DIST_ANTES DIST_DEPOIS
 * Na fase "depois" confere o contrato; na "antes" só captura e registra. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { type Page, chromium } from '@playwright/test';
import { criarSessaoFicticia } from '../paridade-edge/sessao-ficticia.ts';
import { sessao } from '../paridade-edge/tipos.ts';

const supabaseUrl = process.env.FFCM_SUPABASE_URL;
const origem = process.env.FFCM_JORNADAS_ORIGEM;
assert.ok(supabaseUrl?.startsWith('http://127.0.0.1:') && origem);
const anon = process.env.FFCM_SUPABASE_ANON_KEY;
const segredoJwt = process.env.FFCM_PROVA_JWT_SECRET;
assert.ok(anon && segredoJwt);
const saida = process.env.AUDITORIA_SAIDA;
assert.ok(saida);
const depois = basename(saida) === 'depois';
const capturas = `${saida}/capturas`;
mkdirSync(capturas, { recursive: true });
const credenciais = { supabaseUrl, anon, segredoJwt };
const fluxo = 'AAAAAAAAAAAAAAAAAAAAAA';
const caso = '40000000-0000-4000-8000-000000000031';

type Persona = { id: string; n: number; modo: 'google' | 'interno'; metodo?: string };
// Semente de jornadas: U1 administradora; U4 case manager (gere P31); U2 profissional que só
// atua em P31; U6 família (sem mudança nesta fatia).
const personas: Persona[] = [
  { id: 'administradora', n: 1, modo: 'google' },
  { id: 'case-manager', n: 4, modo: 'google' },
  { id: 'profissional', n: 2, modo: 'google' },
  { id: 'familia', n: 6, modo: 'interno', metodo: 'password' },
];

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function abrir(pagina: Page, hash: string) {
  await pagina.goto('about:blank');
  await pagina.goto(`${origem}/${hash}`);
  await pagina.waitForLoadState('domcontentloaded').catch(() => {});
  await espera(1500);
  await pagina
    .waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 5000 })
    .catch(() => {});
  // O tour de primeiro acesso (flag ligada na semente) cobre a tela: pular uma vez por conta.
  const pular = pagina.getByRole('button', { name: 'Pular o tour' });
  if (await pular.isVisible().catch(() => false)) {
    await pular.click();
    await espera(600);
  }
}

type Leitura = {
  abas: string[];
  mais: string;
  noMais: string[];
  lateralDoCaso: string[];
  seletorSecoes: boolean;
  larguraPagina: number;
  hash: string;
  aviso: string;
};
const ler = (pagina: Page): Promise<Leitura> =>
  pagina.evaluate(() => {
    const texto = (e: Element | null | undefined) => e?.textContent?.trim() ?? '';
    const ficha = document.getElementById('ficha-view');
    const mais = ficha?.querySelector('#ficha-mais-secoes');
    return {
      abas: [...(ficha?.querySelectorAll('[role="tablist"] [role="tab"]') ?? [])].map(texto),
      mais: texto(mais?.querySelector('summary')),
      noMais: [...(mais?.querySelectorAll('button[id^="ficha-aba-"]') ?? [])].map(texto),
      // Seções do caso na lateral/gaveta do app: links para `#paciente/<id>/<seção>`.
      lateralDoCaso: [
        ...document.querySelectorAll<HTMLAnchorElement>(
          '#patients-sidebar a[href^="#paciente/"], .casca-barra-movel a[href^="#paciente/"]',
        ),
      ].map((a) => a.getAttribute('aria-label') ?? texto(a)),
      seletorSecoes: /^Seções\b/.test(texto(mais?.querySelector('summary'))),
      larguraPagina: document.documentElement.scrollWidth,
      hash: location.hash,
      aviso: texto(document.getElementById('workspace-feedback')),
    };
  });

const registros: Record<string, unknown>[] = [];
const falhas: string[] = [];
function conferir(condicao: boolean, mensagem: string) {
  if (depois && !condicao) falhas.push(mensagem);
}

const navegador = await chromium.launch();
try {
  for (const p of personas)
    for (const largura of [1440, 390]) {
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
      const pagina = await contexto.newPage();
      const nome = (sufixo: string) => `${capturas}/${p.id}-${largura}-${sufixo}.png`;
      const rotulo = `${p.id} ${largura}`;

      const inicial = p.id === 'familia' ? `#paciente/${caso}/dados` : `#paciente/${caso}/visao`;
      await abrir(pagina, inicial);
      // Dá tempo à confirmação de gestão do caso (Cadastro, Equipe…), que chega depois.
      await espera(1500);
      await pagina.screenshot({ path: nome('ficha') });
      const aberta = await ler(pagina);
      // No celular, a gaveta "Mais" do app.
      const gaveta = pagina.locator('.casca-barra-movel button[aria-haspopup="dialog"]');
      if (largura === 390 && (await gaveta.isVisible().catch(() => false))) {
        await gaveta.click();
        await espera(500);
        await pagina.screenshot({ path: nome('gaveta-app') });
        await pagina.keyboard.press('Escape');
        await espera(300);
      }
      const registro: Record<string, unknown> = { perfil: p.id, largura, aberta };

      if (p.id === 'familia') {
        conferir(aberta.abas.length > 0, `${rotulo}: família sem faixa de abas`);
        registros.push(registro);
        await contexto.close();
        continue;
      }

      conferir(
        aberta.lateralDoCaso.length === 0,
        `${rotulo}: lateral repete ${aberta.lateralDoCaso}`,
      );
      conferir(!aberta.seletorSecoes, `${rotulo}: seletor "Seções" ainda presente`);
      conferir(
        aberta.noMais.every((s) => !aberta.abas.includes(s)),
        `${rotulo}: seção repetida entre abas e Mais`,
      );
      conferir(aberta.larguraPagina <= largura, `${rotulo}: rolagem horizontal da página`);
      conferir(
        // Com a atribuição por conta (#300), Tarefas é aba fixa também para a Administradora.
        aberta.abas.slice(0, 6).join('|') ===
          'Visão do caso|Anamnese|Diário|Plano de cuidado|Pendências|Tarefas',
        `${rotulo}: abas fixas ${aberta.abas}`,
      );
      const gere = p.id !== 'profissional';
      conferir(
        aberta.noMais.includes('Equipe com acesso') === gere,
        `${rotulo}: Equipe com acesso ${gere ? 'ausente' : 'exposta a quem não gere'}`,
      );
      conferir(
        aberta.noMais.includes('Cadastro') === (p.id === 'administradora'),
        `${rotulo}: Cadastro fora do perfil`,
      );

      // "Mais" aberto, e uma seção escolhida por ele.
      const resumo = pagina.locator('#ficha-mais-secoes > summary');
      if (await resumo.isVisible().catch(() => false)) {
        await resumo.click();
        await espera(400);
        await pagina.screenshot({ path: nome('mais-aberto') });
        const rede = pagina.locator('#ficha-mais-secoes button', { hasText: 'Rede de cuidado' });
        if (await rede.isVisible().catch(() => false)) {
          await rede.click();
          await espera(1200);
          await pagina.screenshot({ path: nome('rede') });
          const naRede = await ler(pagina);
          registro.rede = naRede;
          conferir(naRede.hash.endsWith('/rede'), `${rotulo}: Rede não abriu (${naRede.hash})`);
          conferir(naRede.mais === 'Mais · Rede de cuidado', `${rotulo}: Mais = "${naRede.mais}"`);
        } else conferir(false, `${rotulo}: Rede de cuidado fora de Mais`);
      } else conferir(false, `${rotulo}: sem "Mais"`);

      // Link profundo da Anamnese (aba fixa desde 14/12/2026: "Mais" não leva o nome dela) e recusa por endereço.
      await abrir(pagina, `#paciente/${caso}/anamnese`);
      const anamnese = await ler(pagina);
      registro.anamnese = anamnese;
      conferir(
        anamnese.hash.endsWith('/anamnese'),
        `${rotulo}: link de Anamnese caiu em ${anamnese.hash}`,
      );
      conferir(anamnese.mais === 'Mais', `${rotulo}: Mais = "${anamnese.mais}"`);
      if (p.id === 'profissional') {
        await abrir(pagina, `#paciente/${caso}/cadastro`);
        await espera(800);
        const negada = await ler(pagina);
        registro.cadastroNegado = negada;
        conferir(
          negada.hash.endsWith('/visao'),
          `${rotulo}: Cadastro por endereço abriu ${negada.hash}`,
        );
        conferir(negada.aviso.length > 0, `${rotulo}: recusa de Cadastro sem aviso`);
        await pagina.screenshot({ path: nome('cadastro-negado') });
      }
      registros.push(registro);
      await contexto.close();
    }
} finally {
  await navegador.close();
  writeFileSync(`${saida}/ficha.json`, JSON.stringify({ registros, falhas }, null, 2));
}
console.log(
  falhas.length ? `FALHAS:\n${falhas.join('\n')}` : `ficha ${depois ? 'depois' : 'antes'}: ok`,
);
if (falhas.length) process.exit(1);
