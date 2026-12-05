/** Capturas e prova de navegador da J12a (FR-110): Cobranças do mês e Extrato da família na
 * conta do Financeiro, no build real com a API toda em dublê (dados fictícios, nenhum serviço
 * remoto).
 *
 * Uso: node scripts/prova-celular/financeiro-receita-capturas.mjs BUILD SAIDA [antes]
 *
 * Com `antes`, captura só a entrada do Financeiro (para comparar com um build anterior).
 * Confere, a 390 e 1440 px: famílias pelo nome, totais do mês, avulsos sugeridos pelos turnos
 * encerrados, extrato mês a mês; nenhuma leitura clínica; fontes carregadas; sem rolagem
 * horizontal; nenhum erro de página. */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { criarErroPublicoSemCampos } from '../../packages/contracts/src/erros.ts';
import { envelope, id } from '../../web/fixtures/comum.ts';
import { cookieFixture, fluxoFixture } from './francescato-fixture.mjs';
import { obterRespostaConteudo } from './home-conteudo-fixture.mjs';

const [build, saida, modo] = process.argv.slice(2);
if (!build || !saida) throw new Error('Uso: financeiro-receita-capturas.mjs BUILD SAIDA [antes]');
await mkdir(saida, { recursive: true });

const ana = id(61, 1);
const bia = id(61, 3);
const casoA = id(62, 1);
const casoB = id(62, 2);
const casoC = id(62, 3);
const contratoA = id(68, 1);
const sessaoFinanceiro = {
  session_id: id(63, 1),
  usuario: { id: bia, perfil: 'financeiro', ativo: true, versao: 1 },
  capacidades: ['consultar_pacientes_vinculados'],
};
const catalogo = {
  equipe: [
    { usuario_id: ana, nome: 'Ana Ficticia', perfil: 'profissional', ativo: true },
    { usuario_id: bia, nome: 'Bia Ficticia', perfil: 'financeiro', ativo: true },
  ],
  casos: [
    { paciente_id: casoA, nome: 'Gabriel Ficticio' },
    { paciente_id: casoB, nome: 'Marina Ficticia' },
    { paciente_id: casoC, nome: 'Helena Ficticia' },
  ],
};
let competenciaPedida = '2026-12-01';
const extrato = (competencia) => ({
  competencia,
  casos: [
    {
      paciente_id: casoA,
      contrato: {
        contrato_id: contratoA,
        valor_mensal_centavos: 300000,
        valor_turno_avulso_centavos: 25000,
        dia_vencimento: 10,
      },
      mensalidade_lancada: true,
      cobrado_centavos: 325000,
      recebido_centavos: 200000,
      turnos_sem_cobranca: 1,
    },
    {
      paciente_id: casoB,
      contrato: {
        contrato_id: id(68, 2),
        valor_mensal_centavos: 420000,
        valor_turno_avulso_centavos: null,
        dia_vencimento: 5,
      },
      mensalidade_lancada: true,
      cobrado_centavos: 420000,
      recebido_centavos: 420000,
      turnos_sem_cobranca: 0,
    },
    {
      paciente_id: casoC,
      contrato: {
        contrato_id: id(68, 3),
        valor_mensal_centavos: 280000,
        valor_turno_avulso_centavos: 22000,
        dia_vencimento: 15,
      },
      mensalidade_lancada: false,
      cobrado_centavos: 0,
      recebido_centavos: 0,
      turnos_sem_cobranca: 0,
    },
  ],
});
const autoria = (n, quando) => ({
  versao: n,
  motivo_retificacao: null,
  autor_usuario_id: bia,
  registrado_em: quando,
});
const receitaCaso = {
  contratos: [
    {
      contrato_id: contratoA,
      paciente_id: casoA,
      valor_mensal_centavos: 300000,
      valor_turno_avulso_centavos: 25000,
      vigencia_inicio: '2026-10-01',
      vigencia_fim: null,
      dia_vencimento: 10,
      ...autoria(1, '2026-10-01T13:00:00.000Z'),
    },
  ],
  cobrancas: [
    ...['2026-10-01', '2026-11-01', '2026-12-01'].map((competencia, i) => ({
      cobranca_id: id(69, i + 1),
      paciente_id: casoA,
      competencia,
      tipo: 'mensalidade',
      contrato_id: contratoA,
      origem: null,
      descricao: null,
      valor_centavos: 300000,
      vencimento: `${competencia.slice(0, 8)}10`,
      cancelada: false,
      ...autoria(1, `${competencia}T12:00:00.000Z`),
    })),
    {
      cobranca_id: id(69, 9),
      paciente_id: casoA,
      competencia: '2026-11-01',
      tipo: 'avulso',
      contrato_id: null,
      origem: { tipo: 'turno', id: id(66, 1) },
      descricao: null,
      valor_centavos: 25000,
      vencimento: '2026-11-20',
      cancelada: false,
      ...autoria(1, '2026-11-21T12:00:00.000Z'),
    },
  ],
  recebimentos: [
    {
      recebimento_id: id(70, 1),
      paciente_id: casoA,
      cobranca_id: id(69, 1),
      valor_centavos: 300000,
      data: '2026-10-09',
      forma: 'pix',
      referencia: 'Pix da filha (fictício)',
      cancelado: false,
      ...autoria(1, '2026-10-09T15:00:00.000Z'),
    },
    {
      recebimento_id: id(70, 2),
      paciente_id: casoA,
      cobranca_id: id(69, 2),
      valor_centavos: 300000,
      data: '2026-11-10',
      forma: 'boleto',
      referencia: null,
      cancelado: false,
      ...autoria(1, '2026-11-10T15:00:00.000Z'),
    },
    {
      recebimento_id: id(70, 2),
      paciente_id: casoA,
      cobranca_id: id(69, 2),
      valor_centavos: 325000,
      data: '2026-11-10',
      forma: 'boleto',
      referencia: null,
      cancelado: false,
      ...autoria(2, '2026-11-12T15:00:00.000Z'),
      motivo_retificacao: 'Boleto incluiu o avulso de novembro (fictício).',
    },
    {
      recebimento_id: id(70, 3),
      paciente_id: casoA,
      cobranca_id: id(69, 3),
      valor_centavos: 200000,
      data: '2026-12-03',
      forma: 'transferencia',
      referencia: 'Parcial (fictício)',
      cancelado: false,
      ...autoria(1, '2026-12-03T15:00:00.000Z'),
    },
  ],
};
const sugestoes = [
  {
    turno_id: id(66, 2),
    aberto_em: '2026-12-02T10:00:00.000Z',
    encerrado_em: '2026-12-02T22:00:00.000Z',
    periodo: 'Diurno',
    cobranca_id: null,
  },
];

const negada = { status: 403, corpo: criarErroPublicoSemCampos('sem_permissao', id(99, 1)) };
const ok = (dados) => ({ status: 200, corpo: envelope(dados) });
const servidor = await preview({
  configFile: false,
  build: { outDir: resolve(build) },
  preview: { host: '127.0.0.1', port: 0 },
});
const origem = servidor.resolvedUrls.local[0].replace(/\/$/, '');
const navegador = await chromium.launch();
const relatorio = [];

function respostaFinanceira(caminho, metodo, perfil) {
  if (caminho === '/api/financeiro/disponibilidade') return ok({ disponivel: true });
  if (caminho === '/api/financeiro/extrato') return ok(extrato(competenciaPedida));
  if (caminho === '/api/financeiro/casos/:id/receita') return ok(receitaCaso);
  if (caminho === '/api/financeiro/casos/:id/avulsos-sugeridos') return ok(sugestoes);
  if (caminho === '/api/financeiro/cobrancas' && metodo === 'POST')
    return ok(receitaCaso.cobrancas[0]);
  if (caminho === '/api/financeiro/audiencia') return ok({ permitida: true });
  if (caminho === '/api/financeiro/catalogo') return ok(catalogo);
  if (caminho === '/api/financeiro/profissionais/:id/valores-acordados') return ok(valores);
  if (caminho === '/api/financeiro/casos/:id/despesas') return ok(despesas);
  if (caminho === '/api/financeiro/apuracoes') return ok(apuracao);
  if (caminho === '/api/financeiro/concessoes' && metodo === 'GET')
    return perfil === 'administrador' ? ok(concessoes) : negada;
  return null;
}

async function jornada(perfil, largura, executar) {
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
  const pagina = await contexto.newPage();
  const rede = [];
  const erros = [];
  const modo = perfil === 'administrador' ? 'tecnica' : 'google';
  await contexto.addCookies([{ ...cookieFixture, url: origem, httpOnly: true }]);
  await pagina.addInitScript(
    ({ modo, chave, sessao, fluxo }) => {
      sessionStorage.setItem('modo-acesso', modo);
      sessionStorage.setItem(chave, fluxo);
      sessionStorage.setItem(`sessao-${modo}`, sessao);
    },
    {
      modo,
      chave: modo === 'tecnica' ? 'fluxo-tecnico' : 'fluxo-google',
      sessao: perfil === 'administrador' ? id(20, 1) : sessaoFinanceiro.session_id,
      fluxo: fluxoFixture,
    },
  );
  pagina.on('pageerror', (erro) => erros.push(String(erro)));
  await pagina.route('**/*', async (rota) => {
    const url = new URL(rota.request().url());
    if (url.origin !== origem) return rota.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return rota.continue();
    const metodo = rota.request().method();
    competenciaPedida = url.searchParams.get('competencia') ?? competenciaPedida;
    const caminho = url.pathname.replace(/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}/gi, ':id');
    rede.push(`${metodo} ${caminho}`);
    let resposta = respostaFinanceira(caminho, metodo, perfil);
    if (!resposta && perfil === 'financeiro')
      resposta = caminho === '/api/sessao' ? ok(sessaoFinanceiro) : negada;
    resposta ??= obterRespostaConteudo(url, metodo, { perfil }) ?? negada;
    await rota.fulfill({ status: resposta.status, json: resposta.corpo });
  });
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
  try {
    await executar({ pagina, rede, capturar, isMobile });
    expect(erros).toEqual([]);
    relatorio.push({ perfil, largura, pedidos: rede });
  } finally {
    await contexto.close();
  }
}

const clinico =
  /^(GET|POST) \/api\/(pacientes|diario|agenda|documentos|anamnese|saude|turnos|tarefas|avisos|plano)/;

try {
  for (const largura of [390, 1440]) {
    await jornada('financeiro', largura, async ({ pagina, rede, capturar }) => {
      if (modo === 'antes') {
        await pagina.goto(`${origem}/#administracao/financeiro`);
        await expect(pagina.getByRole('heading', { name: 'Financeiro do cuidado' })).toBeVisible();
        await pagina.waitForLoadState('networkidle');
        await capturar('antes-financeiro');
        return;
      }
      await pagina.goto(`${origem}/#administracao/financeiro/mensal`);
      await expect(pagina.getByRole('heading', { name: 'Cobranças do mês' })).toBeVisible();
      await expect(pagina.getByText('Gabriel Ficticio')).toBeVisible();
      await expect(pagina.getByText('1 turno encerrado sem decisão de cobrança.')).toBeVisible();
      await expect(pagina.getByRole('button', { name: 'Lançar mensalidade' })).toHaveCount(1);
      await pagina.waitForLoadState('networkidle');
      await capturar('receita-mensal');

      await pagina.getByRole('button', { name: 'Ver avulsos e extrato' }).click();
      await expect(pagina).toHaveURL(/#administracao\/financeiro\/familias$/);
      await expect(pagina.getByRole('table')).toBeVisible();
      await expect(pagina.getByText('Avulsos sugeridos pelos turnos encerrados')).toBeVisible();
      await expect(pagina.getByRole('button', { name: 'Lançar avulso' }).first()).toBeVisible();
      await expect(pagina.getByText('Histórico (2 versões)')).toBeVisible();
      await pagina.waitForLoadState('networkidle');
      await capturar('receita-familia');

      // Lançar o avulso sugerido (valor vindo do contrato) chega ao servidor como avulso do turno.
      const pedido = pagina.waitForRequest(
        (r) => r.method() === 'POST' && r.url().endsWith('/api/financeiro/cobrancas'),
      );
      await pagina.getByRole('button', { name: 'Lançar avulso' }).first().click();
      const corpo = (await pedido).postDataJSON();
      expect(corpo).toMatchObject({
        tipo: 'avulso',
        valor_centavos: 25000,
        origem: { tipo: 'turno' },
      });
      await expect(pagina.getByText('Avulso lançado.')).toBeVisible();

      expect(rede.filter((p) => clinico.test(p))).toEqual([]);
    });
  }
  await writeFile(
    resolve(saida, `pedidos${modo === 'antes' ? '-antes' : ''}.json`),
    `${JSON.stringify(relatorio, null, 2)}\n`,
  );
  console.log(`CAPTURAS_FINANCEIRO_RECEITA_OK ${saida}`);
} finally {
  await navegador.close();
  await servidor.close();
}
