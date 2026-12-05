import { expect, type Page, test } from '@playwright/test';
import { envelope, id } from '../../web/fixtures/comum.js';
import { responder } from '../../web/fixtures/despachante.js';
import { pacientes, sessaoAdministrador } from '../../web/fixtures/sessao.js';

/* Volta ao app (item 8 do plano de otimização de 03/12/2026, aprovado pelo dono em 03/12). Ao
 * esconder, a tela some; na volta em menos de 60 s, a sessão é confirmada de novo e só então a
 * carteira reaparece com o que já tinha sido lido, enquanto relê. O que se prova, no Chromium
 * com a API dublê (a troca de aba é simulada pelo evento `visibilitychange`, como na prova
 * integrada da fatia 1):
 * - volta em menos de 60 s: nada antes da sessão confirmada; depois, o guardado aparece antes
 *   de a releitura responder;
 * - volta depois de 60 s: o guardado foi descartado e a tela espera a releitura;
 * - sessão expirada ao voltar: acesso, nada pintado;
 * - troca de conta ao voltar: acesso; a conta que entra em seguida nunca vê o guardado da outra;
 * - Família: reaproveita só a lista, após confirmar a sessão, sem rota da equipe. */

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

const NOME_A = pacientes.itens[0].nome;
const NOME_B = 'Outra Pessoa Ficcional';
const SID = sessaoAdministrador.session_id;

type Resposta = { status?: number; json: unknown };

/** API dublê com portões: um caminho segurado só responde quando `liberar` é chamado. */
async function montarApi(page: Page, respostas: Record<string, () => Resposta>) {
  const pedidos: string[] = [];
  const portoes = new Map<string, { aberto: Promise<void>; abrir: () => void }>();
  await page.route('**/api/**', async (rota) => {
    const url = new URL(rota.request().url());
    pedidos.push(url.pathname);
    await portoes.get(url.pathname)?.aberto;
    const propria = respostas[url.pathname]?.();
    if (propria) return rota.fulfill(propria);
    const corpo = responder(url.href);
    return corpo
      ? rota.fulfill({ json: corpo })
      : rota.fulfill({ status: 404, json: { codigo: 'nao_encontrado' } });
  });
  return {
    pedidos,
    segurar(caminho: string) {
      let abrir = () => {};
      const aberto = new Promise<void>((resolver) => {
        abrir = resolver;
      });
      portoes.set(caminho, { aberto, abrir });
    },
    liberar(caminho: string) {
      portoes.get(caminho)?.abrir();
      portoes.delete(caminho);
    },
  };
}

async function visibilidade(page: Page, oculta: boolean) {
  await page.evaluate((oculta) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => oculta });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (oculta ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, oculta);
}

async function entrarComoTecnica(page: Page) {
  await page.addInitScript((sid) => {
    if (sessionStorage.getItem('modo-acesso')) return;
    sessionStorage.setItem('modo-acesso', 'tecnica');
    sessionStorage.setItem('fluxo-tecnico', 'A'.repeat(22));
    sessionStorage.setItem('sessao-tecnica', sid);
  }, SID);
}

const nomeNaTela = (page: Page, nome: string) =>
  page.locator('#patients-view').getByText(nome).first();

test('volta em menos de 60 s: reexibe o guardado só depois da sessão confirmada', async ({
  page,
}) => {
  await entrarComoTecnica(page);
  const api = await montarApi(page, {});
  await page.goto('/web/index.html#carteira');
  // Primeira carga: a VM compartilhada pode estar carregada.
  await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
  await visibilidade(page, true);
  await expect(page.locator('#patients-view')).toBeHidden();

  api.segurar('/api/sessao');
  api.segurar('/api/pacientes');
  const antes = api.pedidos.length;
  await visibilidade(page, false);
  await expect.poll(() => api.pedidos.slice(antes)).toContain('/api/sessao');
  await page.waitForTimeout(300);
  await expect(page.locator('#patients-view')).toBeHidden();
  await expect(page.getByText(NOME_A)).toHaveCount(0);

  api.liberar('/api/sessao');
  // O guardado aparece com a releitura ainda segurada.
  await expect(nomeNaTela(page, NOME_A)).toBeVisible();
  expect(api.pedidos.slice(antes)).toContain('/api/pacientes');
  api.liberar('/api/pacientes');
});

/** Resumo de "Seu dia" da semana corrente (segunda a segunda, em São Paulo). O resumo não tem
 *  limite de idade na exibição: só o descarte da volta o impede de reaparecer depois de 60 s. */
function resumoDaSemana(total: number) {
  const hoje = new Date(Date.now() - 3 * 3_600_000);
  const inicio = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate()));
  inicio.setUTCDate(inicio.getUTCDate() - ((inicio.getUTCDay() + 6) % 7));
  const fim = new Date(inicio);
  fim.setUTCDate(fim.getUTCDate() + 7);
  return {
    escopo: 'carteira_autorizada',
    total_casos: total,
    casos_com_pendencia_aberta: 0,
    cadastros_na_semana: 0,
    semana: {
      inicio: inicio.toISOString().slice(0, 10),
      fim_exclusivo: fim.toISOString().slice(0, 10),
      fuso: 'America/Sao_Paulo',
    },
    casos_aguardando_retorno: 0,
    casos_ativos: total,
    distribuicao_por_situacao: [],
  };
}

test('volta depois de 60 s: o guardado foi descartado e a tela espera a releitura', async ({
  page,
}) => {
  await page.clock.install();
  await entrarComoTecnica(page);
  const api = await montarApi(page, {
    // Recorte do Profissional: sem casos ativos nem distribuição, que são da Administradora.
    '/api/pacientes/resumo': () => ({
      json: envelope({
        ...resumoDaSemana(739),
        casos_ativos: null,
        distribuicao_por_situacao: null,
      }),
    }),
    // A Home da Administradora é a Central (J3), sem o resumo; o do Profissional o mostra.
    '/api/sessao': () => ({
      json: envelope({
        ...sessaoAdministrador,
        capacidades: [],
        usuario: { ...sessaoAdministrador.usuario, perfil: 'profissional' },
      }),
    }),
  });
  await page.goto('/web/index.html#home');
  const total = page.locator('#home-view').getByText('739').first();
  await expect(total).toBeVisible({ timeout: 15_000 });
  await visibilidade(page, true);
  // O relógio salta sem disparar timers, como num celular que congelou a aba: o descarte não
  // pode depender do coletor do cache, que roda num timer.
  await page.clock.setSystemTime(Date.now() + 61_000);

  api.segurar('/api/pacientes/resumo');
  const antes = api.pedidos.length;
  await visibilidade(page, false);
  await expect.poll(() => api.pedidos.slice(antes)).toContain('/api/pacientes/resumo');
  await expect(page.locator('#home-view')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator('#home-view').getByText('739')).toHaveCount(0);
  api.liberar('/api/pacientes/resumo');
  await expect(total).toBeVisible();
});

test('sessão expirada ao voltar: acesso, nada pintado', async ({ page }) => {
  await entrarComoTecnica(page);
  let expirada = false;
  await montarApi(page, {
    '/api/sessao': () =>
      expirada
        ? { status: 401, json: { codigo: 'nao_autenticado', request_id: id(99, 1) } }
        : { json: envelope(sessaoAdministrador) },
  });
  await page.goto('/web/index.html#carteira');
  // Primeira carga: a VM compartilhada pode estar carregada.
  await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
  await visibilidade(page, true);
  expirada = true;
  await visibilidade(page, false);
  await expect(page.locator('#login-view')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByText(NOME_A)).toHaveCount(0);
  await expect(page.locator('#patients-view')).toBeHidden();
});

test('troca de conta ao voltar: a conta seguinte nunca vê o guardado da anterior', async ({
  page,
}) => {
  await entrarComoTecnica(page);
  const contaB = {
    ...sessaoAdministrador,
    session_id: id(98, 1),
    usuario: { ...sessaoAdministrador.usuario, id: id(98, 2) },
  };
  let sessaoAtual: unknown = sessaoAdministrador;
  const listaB = {
    itens: [{ ...pacientes.itens[1], id: id(97, 1), nome: NOME_B }],
    proximo_cursor: null,
  };
  const api = await montarApi(page, {
    '/api/sessao': () => ({ json: envelope(sessaoAtual) }),
    '/api/auth/tecnica': () => ({ json: envelope(contaB) }),
    '/api/pacientes': () =>
      sessaoAtual === contaB ? { json: envelope(listaB) } : { json: envelope(pacientes) },
  });
  await page.goto('/web/index.html#carteira');
  // Primeira carga: a VM compartilhada pode estar carregada.
  await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });
  await visibilidade(page, true);
  // Noutra aba, a pessoa saiu e entrou com outra conta: o cookie agora é da conta B.
  sessaoAtual = contaB;
  await visibilidade(page, false);
  await expect(page.locator('#login-view')).toBeVisible();
  await expect(page.getByText(NOME_A)).toHaveCount(0);

  // A conta B entra nesta aba; a lista dela fica segurada: nada da conta A pode aparecer.
  api.segurar('/api/pacientes');
  await page.locator('#acesso-tecnico > summary').click();
  await page.locator('#email').fill('tecnica@example.test');
  await page.locator('#password').fill('senha-ficticia');
  await page.locator('#login-form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
  await expect(page.locator('#patients-view')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByText(NOME_A)).toHaveCount(0);
  api.liberar('/api/pacientes');
  await expect(nomeNaTela(page, NOME_B)).toBeVisible();
  await expect(page.getByText(NOME_A)).toHaveCount(0);
});

const sessaoFamilia = {
  ...sessaoAdministrador,
  usuario: { ...sessaoAdministrador.usuario, perfil: 'familia' },
  capacidades: [],
};

for (const [cenario, modo] of [
  ['recente', 'familiar'],
  ['recente', 'interno'],
  ['antiga', 'familiar'],
  ['expirada', 'familiar'],
  ['outra conta', 'familiar'],
  ['escopo alterado', 'interno'],
] as const) {
  test(`Família (${modo}) na volta: ${cenario}`, async ({ page }) => {
    if (cenario === 'antiga') await page.clock.install();
    const rotaSessao = modo === 'interno' ? '/api/sessao' : '/api/familiar/sessao';
    await page.addInitScript(
      ({ sid, modo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(`fluxo-${modo}`, 'A'.repeat(22));
        sessionStorage.setItem(`sessao-${modo}`, sid);
      },
      { sid: SID, modo },
    );
    let sessao: Resposta = { json: envelope(sessaoFamilia) };
    const api = await montarApi(page, {
      [rotaSessao]: () => sessao,
      '/api/familiar/pacientes': () => ({ json: envelope(pacientes) }),
    });
    await page.goto('/web/index.html#carteira');
    await expect(nomeNaTela(page, NOME_A)).toBeVisible({ timeout: 15_000 });

    if (cenario === 'antiga') {
      // A página envelhece antes da ocultação. Voltar logo depois não renova a
      // idade da leitura, mesmo com os timers congelados.
      await page.clock.setSystemTime(Date.now() + 61_000);
    }
    await visibilidade(page, true);
    await expect(page.locator('#patients-view')).toBeHidden();
    await expect(page.getByText(NOME_A)).toHaveCount(0);
    if (cenario === 'expirada')
      sessao = { status: 401, json: { codigo: 'nao_autenticado', request_id: id(99, 2) } };
    if (cenario === 'outra conta')
      sessao = {
        json: envelope({
          ...sessaoFamilia,
          session_id: id(98, 3),
          usuario: { ...sessaoFamilia.usuario, id: id(98, 4) },
        }),
      };
    if (cenario === 'escopo alterado')
      sessao = {
        json: envelope({ ...sessaoFamilia, capacidades: ['consultar_carteira_integral'] }),
      };
    api.segurar(rotaSessao);
    api.segurar('/api/familiar/pacientes');
    const antes = api.pedidos.length;
    const pedidosNaVolta = () => api.pedidos.slice(antes);
    await visibilidade(page, false);
    await expect.poll(pedidosNaVolta).toContain(rotaSessao);
    await expect(page.locator('#patients-view')).toBeHidden();
    await expect(page.getByText(NOME_A)).toHaveCount(0);
    expect(pedidosNaVolta()).not.toContain('/api/familiar/pacientes');

    api.liberar(rotaSessao);
    if (cenario === 'expirada' || cenario === 'outra conta') {
      await expect(page.locator('#login-view')).toBeVisible();
      await expect(page.getByText(NOME_A)).toHaveCount(0);
      expect(pedidosNaVolta()).not.toContain('/api/familiar/pacientes');
    } else {
      await expect.poll(pedidosNaVolta).toContain('/api/familiar/pacientes');
      await expect(page.locator('#patients-view')).toBeVisible();
      if (cenario === 'recente') await expect(nomeNaTela(page, NOME_A)).toBeVisible();
      else await expect(page.getByText(NOME_A)).toHaveCount(0);
      api.liberar('/api/familiar/pacientes');
      await expect(nomeNaTela(page, NOME_A)).toBeVisible();
    }
    expect(
      pedidosNaVolta().filter(
        (caminho) => caminho !== rotaSessao && !caminho.startsWith('/api/familiar/'),
      ),
    ).toEqual([]);
  });
}
