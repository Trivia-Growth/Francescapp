import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { envelope, id, USUARIO_ID } from '../../web/fixtures/comum.ts';
import {
  acessoFixture,
  caminhoAgenda,
  caso,
  compromisso,
  cookieFixture,
  fluxoFixture,
} from './francescato-fixture.mjs';
import { obterRespostaConteudo } from './home-conteudo-fixture.mjs';

const [build, saida, recorte] = process.argv.slice(2);
if (!build || !saida || (recorte && recorte !== 'financeiro'))
  throw new Error('Uso: agenda-financeiro.mjs BUILD SAIDA [financeiro]');
await mkdir(saida, { recursive: true });

const conexao = '/api/agenda/google/conexao';
const audiencia = '/api/financeiro/audiencia';
const valores = '/api/financeiro/profissionais/:id/valores-acordados';
const editar = '/api/agenda/google/operacoes';
const negada = {
  status: 403,
  corpo: criarErroPublicoSemCampos('sem_permissao', id(99, 1)),
};
const indisponivel = {
  status: 503,
  corpo: criarErroPublicoSemCampos('servico_indisponivel', id(99, 2)),
};
const sucesso = (dados) => ({ status: 200, corpo: envelope(dados) });
const servidor = await preview({
  configFile: false,
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0 },
});
const origem = servidor.resolvedUrls.local[0].replace(/\/$/, '');
const navegador = await chromium.launch();
const medidas = [];
const latencias = [];
const primeiraLinha = '#lista-view a[href^="#paciente/"]';

async function jornada(largura, nome, executar) {
  const isMobile = largura < 600;
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: isMobile ? 844 : 900 },
    isMobile,
    hasTouch: isMobile,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  try {
    const pagina = await contexto.newPage();
    const rede = [];
    const erros = [];
    const estado = { perfil: 'profissional', financeiro: false, falhaFinanceira: false };
    let liberarAgenda;
    const liberar = new Promise((resolver) => {
      liberarAgenda = resolver;
    });
    const dados = acessoFixture(estado.perfil);
    await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
    await pagina.addInitScript(
      ({ modo, chaveFluxo, sessao, fluxo }) => {
        sessionStorage.setItem('modo-acesso', modo);
        sessionStorage.setItem(chaveFluxo, fluxo);
        sessionStorage.setItem(`sessao-${modo}`, sessao);
        window.deslocamentoSemInteracao = 0;
        new PerformanceObserver((lista) => {
          for (const item of lista.getEntries())
            if (!item.hadRecentInput) window.deslocamentoSemInteracao += item.value;
        }).observe({ type: 'layout-shift', buffered: true });
      },
      { ...dados, fluxo: fluxoFixture },
    );
    pagina.on('pageerror', (erro) => erros.push(erro.name));
    await pagina.route('**/*', async (rota) => {
      const url = new URL(rota.request().url());
      if (url.origin !== origem) return rota.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return rota.continue();

      const metodo = rota.request().method();
      const caminho = url.pathname.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id');
      const pedido = { metodo, caminho, status: 0 };
      rede.push(pedido);
      if (estado.atraso) await esperar(estado.atraso);
      let resposta;
      if (caminho === caminhoAgenda && estado.segurarAgenda) await liberar;
      if (caminho === audiencia) resposta = sucesso({ permitida: estado.financeiro });
      else if (caminho === valores) {
        resposta = !estado.financeiro
          ? negada
          : estado.falhaFinanceira
            ? indisponivel
            : sucesso([
                {
                  valor_id: id(94, 1),
                  profissional_usuario_id: USUARIO_ID,
                  valor_turno_centavos: 12345,
                  vigencia: { inicio: '2026-12-01', fim: null },
                  motivo: 'Acordo fictício para a prova.',
                  autor_usuario_id: USUARIO_ID,
                  registrado_em: '2026-12-01T13:00:00.000Z',
                },
              ]);
      } else if (caminho === editar && !estado.agendaNegada) {
        const entrada = rota.request().postDataJSON();
        expect(entrada).toMatchObject({ acao: 'alterar', evento_id: 'evt-1', etag: 'etag-1' });
        resposta = { status: 200, corpo: { estado: 'confirmado' } };
      } else {
        resposta = obterRespostaConteudo(url, metodo, estado) ?? negada;
      }
      pedido.status = resposta.status;
      await rota.fulfill({ status: resposta.status, json: resposta.corpo });
    });
    const registrar = (etapa, desde = 0) => {
      medidas.push({ largura, jornada: nome, etapa, rede: rede.slice(desde) });
    };
    const capturar = async (nome) => {
      const medicao = await pagina.evaluate(async () => {
        await document.fonts.ready;
        return {
          fontes: Array.from(document.fonts)
            .filter((fonte) => fonte.status === 'loaded')
            .map((fonte) => fonte.family.replaceAll('"', '')),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      expect(medicao.fontes).toEqual(expect.arrayContaining(['Cormorant Garamond', 'DM Sans']));
      expect(medicao.overflow).toBeLessThanOrEqual(0);
      await pagina.evaluate(() => window.scrollTo(0, 0));
      await pagina.screenshot({ path: resolve(saida, `${nome}-${largura}.png`), fullPage: true });
    };
    await executar({ pagina, rede, estado, registrar, capturar, liberarAgenda });
    expect(erros).toEqual([]);
  } finally {
    await contexto.close();
  }
}

const leiturasAgenda = (rede) => rede.filter(({ caminho }) => caminho.startsWith('/api/agenda/'));
const estabilizar = (pagina) => pagina.waitForLoadState('networkidle');

async function medirRotaSemAgenda(largura, hash, consumidor) {
  await jornada(largura, hash.replace(caso.id, ':id'), async ({ pagina, rede, registrar }) => {
    await pagina.goto(`${origem}/${hash}`);
    await expect(consumidor(pagina)).toBeVisible();
    await estabilizar(pagina);
    expect(leiturasAgenda(rede)).toEqual([]);
    registrar('abertura fria');
  });
}

async function medirLatencia(largura, atraso) {
  await jornada(largura, 'Carteira · latência', async ({ pagina, rede, estado, registrar }) => {
    estado.atraso = atraso;
    const sessao = pagina.waitForResponse((r) => new URL(r.url()).pathname === '/api/sessao');
    await pagina.goto(`${origem}/#carteira`, { waitUntil: 'commit' });
    expect((await sessao).status()).toBe(200);
    const moldura = await pagina.waitForFunction(() => {
      const titulo = document.querySelector('#lista-view [data-titulo-carteira]');
      return titulo?.getClientRects().length ? performance.now() : false;
    });
    const primeiraAcao = await pagina.waitForFunction((seletor) => {
      const linha = document.querySelector(seletor);
      return linha?.getClientRects().length ? performance.now() : false;
    }, primeiraLinha);
    await expect(pagina.locator('.francescato-agenda').getByText(compromisso)).toBeVisible();
    await estabilizar(pagina);
    const marcos = await pagina.evaluate(() => {
      const recurso = (teste) =>
        performance.getEntriesByType('resource').find((item) => teste(new URL(item.name).pathname))
          ?.responseEnd;
      return {
        primeiraPinturaMs: performance.getEntriesByName('first-paint')[0]?.startTime,
        sessaoMs: recurso((caminho) => caminho === '/api/sessao'),
        respostaListaMs: recurso((caminho) => caminho === '/api/pacientes'),
        deslocamentoSemInteracao: window.deslocamentoSemInteracao,
      };
    });
    expect(marcos.sessaoMs).toBeGreaterThan(0);
    expect(marcos.respostaListaMs).toBeGreaterThan(0);
    latencias.push({
      largura,
      atraso,
      ...marcos,
      molduraObservadaMs: await moldura.jsonValue(),
      primeiraAcaoObservadaMs: await primeiraAcao.jsonValue(),
      totalPedidos: rede.length,
    });
    registrar(`abertura com atraso de ${atraso} ms por chamada`);
  });
}

try {
  for (const largura of [390, 1440]) {
    if (!recorte) {
      for (const atraso of [0, 300, 1200]) await medirLatencia(largura, atraso);
      await medirRotaSemAgenda(largura, '#regras', (p) =>
        p.getByRole('heading', { name: 'Como funciona', exact: true, level: 1 }),
      );
      await medirRotaSemAgenda(largura, `#paciente/${caso.id}/pendencias`, (p) =>
        p.locator('#ficha-view').getByText(caso.nome, { exact: true }).first(),
      );
      await jornada(
        largura,
        'Agenda',
        async ({ pagina, rede, estado, registrar, capturar, liberarAgenda }) => {
          estado.segurarAgenda = true;
          await pagina.goto(`${origem}/#home`);
          await expect(
            pagina.locator('.francescato-home-fila a[href^="#paciente/"]').first(),
          ).toBeVisible();
          await expect
            .poll(() =>
              rede.some(({ caminho, status }) => caminho === caminhoAgenda && status === 0),
            )
            .toBe(true);
          liberarAgenda();
          await expect(pagina.locator('.francescato-agenda').getByText(compromisso)).toBeVisible();
          await estabilizar(pagina);
          expect(leiturasAgenda(rede).map(({ caminho }) => caminho)).toEqual([
            conexao,
            caminhoAgenda,
          ]);
          registrar('abertura fria de Seu dia');
          await capturar('agenda-home');

          const antesRegras = rede.length;
          await pagina.evaluate(() => {
            location.hash = '#regras';
          });
          await expect(
            pagina.getByRole('heading', { name: 'Como funciona', exact: true, level: 1 }),
          ).toBeVisible();
          const mais = pagina
            .getByRole('navigation', { name: 'Área de trabalho' })
            .getByRole('button', { name: 'Mais' });
          const gaveta = pagina.getByRole('dialog', { name: 'Mais' });
          if (largura === 390) {
            await mais.click();
            await expect(gaveta.getByRole('button', { name: 'Abrir agenda' })).toHaveCount(0);
            await gaveta.getByRole('button', { name: 'Fechar menu' }).click();
          }
          await estabilizar(pagina);
          expect(leiturasAgenda(rede.slice(antesRegras))).toEqual([]);
          registrar('saída para Como funciona', antesRegras);

          const antesRetorno = rede.length;
          estado.extra = 'agenda-falha';
          await pagina.evaluate(() => {
            location.hash = '#carteira';
          });
          const previa = pagina.locator('.francescato-agenda');
          await expect(previa.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();
          await expect(pagina.locator(primeiraLinha).first()).toBeVisible();
          estado.extra = undefined;
          await previa.getByRole('button', { name: 'Tentar novamente' }).click();
          await expect(previa.getByText(compromisso)).toBeVisible();
          await estabilizar(pagina);
          expect(
            leiturasAgenda(rede.slice(antesRetorno)).map(({ caminho, status }) => [
              caminho,
              status,
            ]),
          ).toEqual([
            [conexao, 200],
            [caminhoAgenda, 503],
            [conexao, 200],
            [caminhoAgenda, 200],
          ]);
          registrar('entrada na Carteira com falha e recuperação', antesRetorno);
          await capturar('agenda-carteira');

          const antesDetalhe = rede.length;
          if (largura === 390) {
            await mais.click();
            await gaveta.getByRole('button', { name: 'Abrir agenda' }).click();
            await expect(gaveta).toBeHidden();
          } else {
            await previa.getByRole('button', { name: 'Ver agenda' }).click();
          }
          const detalhe = pagina.getByRole('region', { name: 'Minha agenda' });
          await expect(detalhe.getByText(compromisso)).toBeVisible();
          await expect(detalhe.getByRole('button', { name: 'Salvar compromisso' })).toBeHidden();
          await detalhe.getByRole('button', { name: 'Alterar' }).click();
          await detalhe.getByRole('button', { name: 'Salvar compromisso' }).click();
          await expect(detalhe.getByText('Operação confirmada no Google Calendar.')).toBeVisible();
          await expect(detalhe.getByText('Vínculo não disponível')).toBeVisible();
          await estabilizar(pagina);
          expect(rede.slice(antesDetalhe).filter(({ caminho }) => caminho === editar)).toHaveLength(
            1,
          );
          registrar('consulta e edição confirmada pelo dublê', antesDetalhe);

          const antesRevogacao = rede.length;
          estado.agendaNegada = true;
          await pagina.reload();
          await expect(previa.getByText(compromisso)).toBeVisible();
          await previa.getByRole('button', { name: 'Ver agenda' }).click();
          await expect(
            detalhe.getByText('O acesso para alterar a agenda não está disponível.'),
          ).toBeVisible();
          await expect(detalhe.getByText(compromisso)).toBeVisible();
          await expect(detalhe.getByRole('button', { name: 'Alterar' })).toHaveCount(0);
          await estabilizar(pagina);
          expect(rede.slice(antesRevogacao).filter(({ caminho }) => caminho === editar)).toEqual(
            [],
          );
          registrar('edição revogada, consulta preservada ao reabrir', antesRevogacao);
          await capturar('agenda-consulta');
        },
      );
    }

    await jornada(largura, 'Financeiro', async ({ pagina, rede, estado, registrar, capturar }) => {
      estado.financeiro = true;
      await pagina.goto(`${origem}/#administracao/financeiro`);
      const painel = pagina.getByRole('heading', { name: 'Financeiro do cuidado' });
      const quantia = pagina.getByText(/123,45 por turno/);
      const consultar = pagina.getByRole('button', { name: 'Consultar valores' });
      await expect(painel).toBeVisible();
      expect(leiturasAgenda(rede)).toEqual([]);
      expect(rede.filter(({ caminho }) => caminho === valores)).toEqual([]);
      await pagina
        .getByRole('combobox', { name: 'Profissional', exact: true })
        .first()
        .selectOption(USUARIO_ID);
      estado.falhaFinanceira = true;
      await consultar.click();
      await expect(pagina.getByText('Não foi possível consultar os valores.')).toBeVisible();
      estado.falhaFinanceira = false;
      await consultar.click();
      await expect(quantia).toBeVisible();
      await expect(pagina.getByText(/Vigente desde 01\/12\/2026/)).toBeVisible();
      await estabilizar(pagina);
      registrar('audiência, consulta explícita e recuperação');
      await capturar('financeiro');

      const antesRevogacao = rede.length;
      estado.financeiro = false;
      await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(painel).toBeHidden();
      await expect(pagina).toHaveURL(/#carteira$/);
      await expect(pagina.locator('.francescato-agenda').getByText(compromisso)).toBeVisible();
      await expect(quantia).toHaveCount(0);
      await pagina.evaluate(() => {
        location.hash = '#administracao/financeiro';
      });
      await expect(pagina).not.toHaveURL(/#administracao\/financeiro$/);
      await estabilizar(pagina);
      const revogacao = rede.slice(antesRevogacao);
      expect(revogacao.some(({ caminho }) => caminho === audiencia)).toBe(true);
      expect(revogacao.filter(({ caminho }) => caminho === valores)).toEqual([]);
      expect(leiturasAgenda(revogacao).map(({ caminho }) => caminho)).toEqual([
        conexao,
        caminhoAgenda,
      ]);
      registrar('revogação financeira com retorno à Carteira', antesRevogacao);

      const antesFicha = rede.length;
      await pagina.goto(`${origem}/#paciente/${caso.id}/pendencias`);
      await expect(
        pagina.locator('#ficha-view').getByText(caso.nome, { exact: true }).first(),
      ).toBeVisible();
      await estabilizar(pagina);
      expect(leiturasAgenda(rede.slice(antesFicha))).toEqual([]);
      registrar('Ficha ainda disponível após revogação financeira', antesFicha);
    });
  }
  await writeFile(resolve(saida, 'rede.json'), `${JSON.stringify(medidas, null, 2)}\n`);
  if (!recorte)
    await writeFile(resolve(saida, 'latencia.json'), `${JSON.stringify(latencias, null, 2)}\n`);
} finally {
  await navegador.close();
  await servidor.close();
}
